import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../common/decorators/current-context.decorator';
import {
  AppPlatformAdminRepository,
  type PlatformAppListingRow,
} from './app-platform-admin.repository';
import { AppPartnerNotificationsService } from './app-partners/app-partner-notifications.service';

@Injectable()
export class AppPlatformAdminService {
  constructor(
    private readonly repository: AppPlatformAdminRepository,
    private readonly notifications: AppPartnerNotificationsService,
  ) {}

  listListings(ctx: RequestContext, limit = 100) {
    return this.repository.listListings(ctx, limit);
  }

  async getListing(ctx: RequestContext, id: string) {
    const app = await this.repository.findListing(ctx, id);
    if (!app) throw new NotFoundException();
    const [versions, credentials] = await Promise.all([
      this.repository.listListingVersions(ctx, app.id),
      this.repository.listListingCredentials(ctx, app.id),
    ]);
    return { ...app, versions, credentials };
  }

  listVersions(ctx: RequestContext, limit = 200) {
    return this.repository.listVersions(ctx, limit);
  }

  async getVersion(ctx: RequestContext, id: string) {
    const version = await this.repository.findVersion(ctx, id);
    if (!version) throw new NotFoundException();
    return version;
  }

  listCredentials(ctx: RequestContext, limit = 100) {
    return this.repository.listCredentials(ctx, limit).then((credentials) =>
      credentials.map((credential) => ({
        ...credential,
        status: credential.revoked_at
          ? ('revoked' as const)
          : ('active' as const),
      })),
    );
  }

  async getCredential(ctx: RequestContext, id: string) {
    const credential = await this.repository.findCredential(ctx, id);
    if (!credential) throw new NotFoundException();
    return {
      ...credential,
      status: credential.revoked_at
        ? ('revoked' as const)
        : ('active' as const),
      secret_available: false as const,
    };
  }

  async decide(
    ctx: RequestContext,
    id: string,
    decision: 'approve' | 'return_to_draft',
  ) {
    const app = await this.requireListing(ctx, id);
    if (app.visibility !== 'public' || app.status !== 'in_review') {
      throw new ConflictException(
        'Seule une fiche publique en revue peut recevoir cette décision.',
      );
    }
    if (decision === 'approve') {
      if (!app.privacy_policy_url) {
        throw new ConflictException(
          'Une politique de confidentialité HTTPS est requise avant la publication.',
        );
      }
      const versions = await this.repository.listListingVersions(ctx, app.id);
      const hasPublishableVersion = versions.some(
        (version) =>
          version.status === 'published' ||
          (app.partner_id !== null && version.status === 'draft'),
      );
      if (!hasPublishableVersion) {
        throw new ConflictException(
          'Au moins une version de l’application est requise avant la publication de la fiche.',
        );
      }
    }
    const reviewed = await this.transition(
      ctx,
      app,
      decision === 'approve' ? 'published' : 'draft',
      'platform.app_listing.reviewed',
    );
    const notification = app.partner_id
      ? await this.notifications.sendStatus(
          ctx,
          app.partner_id,
          decision === 'approve' ? 'app_approved' : 'app_returned',
          app.name,
        )
      : { status: 'skipped' as const };
    return { ...reviewed, emailDelivery: notification };
  }

  async suspend(ctx: RequestContext, id: string) {
    const app = await this.requireListing(ctx, id);
    if (app.visibility !== 'public' || app.status !== 'published') {
      throw new ConflictException(
        'Seule une fiche publique publiée peut être suspendue.',
      );
    }
    const suspended = await this.transition(
      ctx,
      app,
      'suspended',
      'platform.app_listing.suspended',
    );
    const notification = app.partner_id
      ? await this.notifications.sendStatus(
          ctx,
          app.partner_id,
          'app_suspended',
          app.name,
        )
      : { status: 'skipped' as const };
    return { ...suspended, emailDelivery: notification };
  }

  private async requireListing(
    ctx: RequestContext,
    id: string,
  ): Promise<PlatformAppListingRow> {
    const app = await this.repository.findListing(ctx, id);
    if (!app) throw new NotFoundException();
    return app;
  }

  private async transition(
    ctx: RequestContext,
    app: PlatformAppListingRow,
    to: PlatformAppListingRow['status'],
    action: string,
  ) {
    const result = await this.repository.transitionListing(ctx, {
      id: app.id,
      from: app.status,
      to,
      reviewerId: ctx.userId!,
      correlationId: ctx.correlationId,
      action,
    });
    if (!result)
      throw new ConflictException(
        'La fiche a changé depuis son chargement. Actualisez-la avant de réessayer.',
      );
    return result;
  }
}

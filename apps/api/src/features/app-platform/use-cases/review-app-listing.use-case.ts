import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { AppPartnersRepository } from '../app-partners/app-partners.repository';
import { AppPartnerNotificationsService } from '../app-partners/app-partner-notifications.service';

export type AppListingReviewDecision = 'approve' | 'return_to_draft';

@Injectable()
export class ReviewAppListingUseCase {
  constructor(
    private readonly partners: AppPartnersRepository,
    private readonly notifications: AppPartnerNotificationsService,
  ) {}

  async execute(
    ctx: RequestContext,
    input: {
      partnerId: string;
      appId: string;
      decision: AppListingReviewDecision;
    },
  ) {
    const partner = await this.partners.findById(ctx, input.partnerId);
    if (!partner) throw new NotFoundException();
    if (partner.status !== 'active') {
      throw new ConflictException(
        'Le partenaire doit être actif pour qu’une fiche puisse être examinée.',
      );
    }

    const app = await this.partners.findPartnerApp(
      ctx,
      input.partnerId,
      input.appId,
    );
    if (!app) throw new NotFoundException();
    if (app.status !== 'in_review') {
      throw new ConflictException(
        `La fiche doit être en revue pour cette action (état actuel : ${app.status}).`,
      );
    }

    if (input.decision === 'approve') {
      if (!app.privacy_policy_url) {
        throw new ConflictException(
          'Une politique de confidentialité HTTPS est requise avant la publication.',
        );
      }
      const versions = await this.partners.listPartnerAppVersions(
        ctx,
        input.partnerId,
        app.id,
      );
      if (
        !versions.some(
          (version) =>
            version.status === 'published' || version.status === 'draft',
        )
      ) {
        throw new ConflictException(
          'Au moins une version de l’application est requise avant la publication de la fiche.',
        );
      }
    }

    const reviewed = await this.partners.reviewPartnerApp(ctx, {
      ...input,
      reviewerId: ctx.userId!,
      correlationId: ctx.correlationId,
    });
    if (reviewed) {
      const notification = await this.notifications.sendStatus(
        ctx,
        input.partnerId,
        input.decision === 'approve' ? 'app_approved' : 'app_returned',
        reviewed.name,
      );
      return { ...reviewed, emailDelivery: notification };
    }
    throw new ConflictException(
      'La fiche a changé depuis son chargement. Actualisez-la avant de réessayer.',
    );
  }
}

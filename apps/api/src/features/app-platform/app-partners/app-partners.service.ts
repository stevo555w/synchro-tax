import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  AppPartnersRepository,
  type PartnerAppListingInput,
  type PartnerAppListingPatch,
} from './app-partners.repository';
import { UsersRepository } from '../../auth/users/users.repository.js';
import { PasswordResetUseCase } from '../../auth/use-cases/password-reset.use-case.js';
import { ReviewAppListingUseCase } from '../use-cases/review-app-listing.use-case';
import { SubmitAppForReviewUseCase } from '../use-cases/submit-app-for-review.use-case';
import { AppPartnerNotificationsService } from './app-partner-notifications.service';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';

@Injectable()
export class AppPartnersService {
  constructor(
    private readonly repository: AppPartnersRepository,
    private readonly users: UsersRepository,
    private readonly passwordReset: PasswordResetUseCase,
    private readonly reviewAppListing: ReviewAppListingUseCase,
    private readonly submitAppForReview: SubmitAppForReviewUseCase,
    private readonly notifications: AppPartnerNotificationsService,
  ) {}

  list(ctx: TenantContext, limit = 100) {
    return this.repository.list(ctx, limit);
  }

  listPublicMarketplaceApps(ctx: TenantContext, limit = 12) {
    return this.repository.listPublicMarketplaceApps(ctx, limit);
  }

  async get(ctx: TenantContext, id: string) {
    const partner = await this.repository.findById(ctx, id);
    if (!partner) throw new NotFoundException();
    return partner;
  }

  async listPartnerApps(ctx: TenantContext, partnerId: string) {
    await this.get(ctx, partnerId);
    const apps = await this.repository.listPartnerApps(ctx, partnerId);
    return Promise.all(
      apps.map(async (app) => ({
        ...app,
        versions: await this.repository.listPartnerAppVersions(
          ctx,
          partnerId,
          app.id,
        ),
      })),
    );
  }

  async reviewPartnerApp(
    ctx: RequestContext,
    input: {
      partnerId: string;
      appId: string;
      decision: 'approve' | 'return_to_draft';
    },
  ) {
    return this.reviewAppListing.execute(ctx, input);
  }

  async currentProfile(ctx: TenantContext) {
    const profile = await this.repository.findCurrentProfile(ctx);
    if (!profile)
      throw new NotFoundException(
        'Aucun profil partenaire actif n’est lié à ce compte.',
      );
    return profile;
  }

  async updateCurrentProfile(
    ctx: TenantContext,
    input: {
      companyName?: string;
      contactName?: string;
      websiteUrl?: string | null;
    },
  ) {
    const profile = await this.repository.updateCurrentProfile(ctx, input);
    if (!profile)
      throw new NotFoundException(
        'Aucun profil partenaire actif n’est lié à ce compte.',
      );
    return profile;
  }

  async listCurrentApps(ctx: TenantContext, limit = 50) {
    await this.currentProfile(ctx);
    return this.repository.listCurrentApps(ctx, limit);
  }

  async getCurrentApp(ctx: TenantContext, id: string) {
    await this.currentProfile(ctx);
    const app = await this.repository.findCurrentApp(ctx, id);
    if (!app) throw new NotFoundException();
    const versions = await this.repository.listCurrentAppVersions(ctx, app.id);
    return { ...app, versions };
  }

  async createCurrentApp(ctx: RequestContext, input: PartnerAppListingInput) {
    await this.currentProfile(ctx);
    try {
      return await this.repository.createCurrentApp(ctx, input);
    } catch (error) {
      // Keep the database's unique-code and version constraint details private.
      if (
        error instanceof Error &&
        /23505|duplicate key/i.test(error.message)
      ) {
        throw new ConflictException(
          'Ce code d’application ou cette version existe déjà.',
        );
      }
      throw error;
    }
  }

  async updateCurrentApp(
    ctx: RequestContext,
    id: string,
    input: PartnerAppListingPatch,
  ) {
    await this.currentProfile(ctx);
    const app = await this.repository.updateCurrentApp(ctx, id, input);
    if (app) return app;
    const existing = await this.repository.findCurrentApp(ctx, id);
    if (!existing) throw new NotFoundException();
    throw new ConflictException(
      'Seules les fiches brouillon peuvent être modifiées.',
    );
  }

  async submitCurrentAppForReview(ctx: RequestContext, id: string) {
    await this.currentProfile(ctx);
    return this.submitAppForReview.execute(ctx, id);
  }

  async currentIntegrations(ctx: TenantContext) {
    await this.currentProfile(ctx);
    const [apps, credentials, extensions, scopes, webhookTopics] =
      await Promise.all([
        this.repository.listCurrentApps(ctx, 100),
        this.repository.listCurrentCredentials(ctx),
        this.repository.listCurrentExtensions(ctx),
        this.repository.listCurrentScopeCatalog(ctx),
        this.repository.listCurrentWebhookTopicCatalog(ctx),
      ]);
    const versions = (
      await Promise.all(
        apps.map((app) => this.repository.listCurrentAppVersions(ctx, app.id)),
      )
    ).flat();

    return {
      applications: apps.map((app) => ({
        ...app,
        versions: versions.filter((version) => version.app_id === app.id),
        credentials: credentials
          .filter((credential) => credential.app_id === app.id)
          .map((credential) => ({
            id: credential.id,
            client_id: credential.client_id,
            created_at: credential.created_at,
            rotated_at: credential.rotated_at,
            revoked_at: credential.revoked_at,
            status: credential.revoked_at ? 'revoked' : 'active',
            secret_available: false as const,
          })),
        extensions: extensions.filter(
          (extension) => extension.app_id === app.id,
        ),
      })),
      scope_catalog: scopes,
      webhook_topic_catalog: webhookTopics,
    };
  }

  async currentActivity(ctx: TenantContext) {
    await this.currentProfile(ctx);
    return this.repository.currentActivity(ctx);
  }

  async create(
    ctx: TenantContext,
    input: {
      companyName: string;
      contactName: string;
      contactEmail: string;
      websiteUrl: string | null;
    },
  ) {
    const existing = await this.repository.findByEmail(ctx, input.contactEmail);
    if (existing)
      throw new ConflictException(
        'Un profil partenaire utilise déjà cette adresse e-mail.',
      );
    const row = await this.repository.create(ctx, input);
    if (!row) throw new ConflictException();
    return row;
  }

  async invite(ctx: TenantContext, id: string) {
    const partner = await this.repository.findById(ctx, id);
    if (!partner) throw new NotFoundException();
    if (partner.status === 'active') {
      throw new ConflictException('Le partenaire est déjà actif.');
    }

    let user = await this.users.findByEmail(ctx, partner.contact_email);
    let accountCreatedByInvitation = false;
    if (user && (user.status === 'disabled' || user.status === 'anonymized')) {
      throw new ConflictException(
        'Le compte lié à cette adresse est désactivé ou anonymisé.',
      );
    }
    if (partner.account_user_id && user?.id !== partner.account_user_id) {
      throw new ConflictException('Le profil est déjà lié à un autre compte.');
    }
    if (!user) {
      user = await this.users.createSystem(ctx, {
        fullName: partner.contact_name,
        email: partner.contact_email,
        phoneE164: null,
        passwordHash: null,
        locale: 'fr',
        status: 'pending_verification',
        emailVerifiedAt: null,
        identityProvider: null,
        identitySubject: null,
      });
      accountCreatedByInvitation = true;
    }

    const linked = await this.repository.linkAccount(
      ctx,
      id,
      user.id,
      accountCreatedByInvitation,
    );
    if (!linked)
      throw new ConflictException(
        'Impossible d’associer le compte au profil partenaire.',
      );

    // Le flux Auth existant envoie une vérification d’adresse, puis reprend
    // le parcours pour envoyer un lien signé de définition/réinitialisation.
    await this.passwordReset.executeResend(ctx, {
      email: partner.contact_email,
    });
    const purpose =
      user.status === 'pending_verification' || !user.emailVerifiedAt
        ? 'signup'
        : 'password_reset';
    const deliveryStatus =
      await this.passwordReset.getVerificationDeliveryStatus(
        ctx,
        user.id,
        purpose,
      );
    return {
      partner: linked,
      invitationDelivery: {
        status: deliveryStatus,
        message:
          deliveryStatus === 'failed'
            ? 'Le fournisseur a refusé ou échoué à livrer le message. Vérifiez la configuration email et relancez l’invitation.'
            : undefined,
      },
    };
  }

  async invitationDeliveryStatus(ctx: TenantContext, id: string) {
    const partner = await this.repository.findById(ctx, id);
    if (!partner) throw new NotFoundException();
    if (!partner.account_user_id) return { status: 'not_started' as const };
    const user = await this.users.findById(ctx, partner.account_user_id);
    if (!user) return { status: 'not_started' as const };
    if (user.emailVerifiedAt && user.passwordHash)
      return { status: 'verified' as const };
    const purpose =
      user.status === 'pending_verification' || !user.emailVerifiedAt
        ? 'signup'
        : 'password_reset';
    const status = await this.passwordReset.getVerificationDeliveryStatus(
      ctx,
      user.id,
      purpose,
    );
    return {
      status,
      ...(status === 'failed'
        ? {
            message:
              'La dernière tentative de livraison a échoué. Vérifiez la configuration email puis relancez l’invitation.',
          }
        : {}),
    };
  }

  async activate(ctx: TenantContext, id: string) {
    const partner = await this.repository.activate(ctx, id);
    if (partner) {
      const notification = await this.notifications.sendStatus(
        ctx,
        partner.id,
        'activated',
      );
      return { partner, notification };
    }
    const existing = await this.repository.findById(ctx, id);
    if (!existing) throw new NotFoundException();
    if (existing.status === 'active') {
      return {
        partner: existing,
        notification: { status: 'skipped' as const },
      };
    }
    throw new ConflictException(
      'Le partenaire doit avoir un compte actif, une adresse e-mail confirmée correspondant au contact et un mot de passe défini.',
    );
  }

  async suspend(ctx: TenantContext, id: string) {
    const partner = await this.repository.suspend(ctx, id);
    if (partner) return partner;
    const existing = await this.repository.findById(ctx, id);
    if (!existing) throw new NotFoundException();
    if (existing.status === 'suspended') return existing;
    throw new ConflictException('Seul un partenaire actif peut être suspendu.');
  }

  async deletePending(ctx: TenantContext, id: string) {
    let result: Awaited<ReturnType<AppPartnersRepository['deletePending']>>;
    try {
      result = await this.repository.deletePending(ctx, id);
    } catch (error) {
      if (isPartnerDeletionMigrationError(error)) {
        throw new ServiceUnavailableException({
          type: 'https://guc.cm/errors/database-migration-required',
          title: 'Mise à jour de la base requise',
          status: 503,
          detail:
            'Appliquez la migration 0050_app_partner_safe_deletion avant de supprimer ce partenaire.',
          code: 'platform.app_partner_schema_missing',
        });
      }
      throw error;
    }

    if (!result || result.outcome === 'not_found')
      throw new NotFoundException();
    if (result.outcome === 'not_pending') {
      throw new ConflictException(
        'Seuls les profils partenaires en attente peuvent être supprimés.',
      );
    }
    if (result.outcome === 'has_apps') {
      throw new ConflictException(
        'Ce profil possède déjà une fiche application et ne peut pas être supprimé.',
      );
    }
    return { deleted: true as const, accountDeleted: result.account_deleted };
  }
}

function isPartnerDeletionMigrationError(
  error: unknown,
): error is { code: '42703' | '42883' } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === '42703' || error.code === '42883')
  );
}

/**
 * Rôle : Module NestJS de la feature app-platform. Importe DatabaseModule, CommonModule et expose les providers/controllers de toutes les tables de la feature. N'exporte que ce qui est réellement consommé par un autre module.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-platform.permissions.ts
 *   - apps/api/src/database/database.module.ts
 *   - apps/api/src/common/common.module.ts
 *
 * Ressources DB touchées : api_scopes, api_rate_limit_policies, app_listings, app_versions, app_credentials, app_installations, app_installation_events, app_access_tokens, oauth_authorization_codes, webhook_topics, webhook_subscriptions, webhook_deliveries, metafield_definitions, metafield_values, extension_points, app_extensions, app_plans, app_subscriptions
 *
 * À implémenter :
 *   - @Module({...}) export class App-platformModule
 *
 * À respecter :
 *   - N'exporter que ce qui est consommé par un autre module.
 *   - Feature module importé par AppModule (via AppModule.imports).
 *
 * Migrations d'origine : 0020_app_platform
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';
import { AuthModule } from '../auth/auth.module.js';
import { AppPartnersController } from './app-partners/app-partners.controller';
import { AppPartnerProfileController } from './app-partners/app-partner-profile.controller';
import { AppPartnerAppsController } from './app-partners/app-partner-apps.controller';
import { AppPartnerIntegrationsController } from './app-partners/app-partner-integrations.controller';
import { AppPartnerActivityController } from './app-partners/app-partner-activity.controller';
import { PublicAppMarketplaceController } from './app-partners/public-app-marketplace.controller';
import { AppPartnersRepository } from './app-partners/app-partners.repository';
import { AppPartnersService } from './app-partners/app-partners.service';
import { AppPartnerNotificationsService } from './app-partners/app-partner-notifications.service';
import { ReviewAppListingUseCase } from './use-cases/review-app-listing.use-case';
import { SubmitAppForReviewUseCase } from './use-cases/submit-app-for-review.use-case';
import { AppPlatformAdminController } from './app-platform-admin.controller';
import { AppPlatformAdminRepository } from './app-platform-admin.repository';
import { AppPlatformAdminService } from './app-platform-admin.service';

/** Module AppPlatform — providers/controllers à déclarer. */
@Module({
  imports: [DatabaseModule, CommonModule, AuthModule],
  providers: [
    AppPartnersRepository,
    AppPartnersService,
    AppPartnerNotificationsService,
    ReviewAppListingUseCase,
    SubmitAppForReviewUseCase,
    AppPlatformAdminRepository,
    AppPlatformAdminService,
  ],
  controllers: [
    AppPartnersController,
    AppPartnerProfileController,
    AppPartnerAppsController,
    AppPartnerIntegrationsController,
    AppPartnerActivityController,
    PublicAppMarketplaceController,
    AppPlatformAdminController,
  ],
  exports: [],
})
export class AppPlatformModule {}

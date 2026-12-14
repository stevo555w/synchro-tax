/**
 * Rôle : Module NestJS de la feature notifications. Importe DatabaseModule, CommonModule et expose les providers/controllers de toutes les tables de la feature. N'exporte que ce qui est réellement consommé par un autre module.
 *
 * Dépend de :
 *   - apps/api/src/features/notifications/notifications.permissions.ts
 *   - apps/api/src/database/database.module.ts
 *   - apps/api/src/common/common.module.ts
 *
 * Ressources DB touchées : notifications, notification_deliveries, notification_preferences, message_templates
 *
 * À implémenter :
 *   - @Module({...}) export class NotificationsModule
 *
 * À respecter :
 *   - N'exporter que ce qui est consommé par un autre module.
 *   - Feature module importé par AppModule (via AppModule.imports).
 *
 * Migrations d'origine : 0009_platform, 0019_channels_security
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';
import { NotificationsController } from './notifications/notifications.controller';
import { NotificationsRepository } from './notifications/notifications.repository';
import { NotificationsService } from './notifications/notifications.service';
import { NotificationPreferencesController } from './notification-preferences/notification-preferences.controller';
import { NotificationPreferencesRepository } from './notification-preferences/notification-preferences.repository';
import { NotificationPreferencesService } from './notification-preferences/notification-preferences.service';

/** Module Notifications — providers/controllers à déclarer. */
@Module({
  imports: [DatabaseModule, CommonModule],
  providers: [
    NotificationsRepository,
    NotificationsService,
    NotificationPreferencesRepository,
    NotificationPreferencesService,
  ],
  controllers: [NotificationsController, NotificationPreferencesController],
  exports: [],
})
export class NotificationsModule {}

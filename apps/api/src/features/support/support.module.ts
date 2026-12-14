/**
 * Rôle : Module NestJS de la feature support. Importe DatabaseModule, CommonModule et expose les providers/controllers de toutes les tables de la feature. N'exporte que ce qui est réellement consommé par un autre module.
 *
 * Dépend de :
 *   - apps/api/src/features/support/support.permissions.ts
 *   - apps/api/src/database/database.module.ts
 *   - apps/api/src/common/common.module.ts
 *
 * Ressources DB touchées : support_tickets, support_ticket_messages
 *
 * À implémenter :
 *   - @Module({...}) export class SupportModule
 *
 * À respecter :
 *   - N'exporter que ce qui est consommé par un autre module.
 *   - Feature module importé par AppModule (via AppModule.imports).
 *
 * Migrations d'origine : 0009_platform
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';
import { SupportTicketsController } from './support-tickets/support-tickets.controller';
import { SupportTicketsRepository } from './support-tickets/support-tickets.repository';
import { SupportTicketsService } from './support-tickets/support-tickets.service';
import { SupportTicketMessagesRepository } from './support-ticket-messages/support-ticket-messages.repository';
import { SupportTicketMessagesService } from './support-ticket-messages/support-ticket-messages.service';

/** Module Support — providers/controllers à déclarer. */
@Module({
  imports: [DatabaseModule, CommonModule],
  providers: [
    SupportTicketsRepository,
    SupportTicketsService,
    SupportTicketMessagesRepository,
    SupportTicketMessagesService,
  ],
  controllers: [SupportTicketsController],
  exports: [],
})
export class SupportModule {}

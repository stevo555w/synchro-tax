/**
 * Rôle : Module NestJS de la feature payments. Importe DatabaseModule, CommonModule et expose les providers/controllers de toutes les tables de la feature. N'exporte que ce qui est réellement consommé par un autre module.
 *
 * Dépend de :
 *   - apps/api/src/features/payments/payments.permissions.ts
 *   - apps/api/src/database/database.module.ts
 *   - apps/api/src/common/common.module.ts
 *
 * Ressources DB touchées : payment_providers, payment_attempts, payment_events, payment_receipts
 *
 * À implémenter :
 *   - @Module({...}) export class PaymentsModule
 *
 * À respecter :
 *   - N'exporter que ce qui est consommé par un autre module.
 *   - Feature module importé par AppModule (via AppModule.imports).
 *
 * Migrations d'origine : 0008_payments_links
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';
import { PaymentAttemptsController } from './payment-attempts/payment-attempts.controller';
import { PaymentAttemptsRepository } from './payment-attempts/payment-attempts.repository';
import { PaymentAttemptsService } from './payment-attempts/payment-attempts.service';
import { PaymentEventsController } from './payment-events/payment-events.controller';
import { PaymentEventsRepository } from './payment-events/payment-events.repository';
import { PaymentEventsService } from './payment-events/payment-events.service';
import { PaymentReceiptsController } from './payment-receipts/payment-receipts.controller';
import { PaymentReceiptsRepository } from './payment-receipts/payment-receipts.repository';
import { PaymentReceiptsService } from './payment-receipts/payment-receipts.service';
import { PaymentProvidersController } from './payment-providers/payment-providers.controller';
import { PaymentProvidersRepository } from './payment-providers/payment-providers.repository';
import { PaymentProvidersService } from './payment-providers/payment-providers.service';

/** Module Payments — providers/controllers à déclarer. */
@Module({
  imports: [DatabaseModule, CommonModule],
  providers: [
    PaymentAttemptsRepository,
    PaymentAttemptsService,
    PaymentEventsRepository,
    PaymentEventsService,
    PaymentReceiptsRepository,
    PaymentReceiptsService,
    PaymentProvidersRepository,
    PaymentProvidersService,
  ],
  controllers: [
    PaymentAttemptsController,
    PaymentEventsController,
    PaymentReceiptsController,
    PaymentProvidersController,
  ],
  exports: [],
})
export class PaymentsModule {}

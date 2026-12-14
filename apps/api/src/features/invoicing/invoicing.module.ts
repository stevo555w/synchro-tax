import { Module } from '@nestjs/common';
import { CommonModule } from '../../common/common.module';
import { DatabaseModule } from '../../database/database.module';
import { AdvanceApplicationsController } from './advance-applications/advance-applications.controller';
import { AdvanceApplicationsRepository } from './advance-applications/advance-applications.repository';
import { AdvanceApplicationsService } from './advance-applications/advance-applications.service';
import { CreditNoteApplicationsController } from './credit-note-applications/credit-note-applications.controller';
import { CreditNoteApplicationsRepository } from './credit-note-applications/credit-note-applications.repository';
import { CreditNoteApplicationsService } from './credit-note-applications/credit-note-applications.service';
import { CustomerAdvancesController } from './customer-advances/customer-advances.controller';
import { CustomerAdvancesRepository } from './customer-advances/customer-advances.repository';
import { CustomerAdvancesService } from './customer-advances/customer-advances.service';
import { InvoiceDeliveriesController } from './invoice-deliveries/invoice-deliveries.controller';
import { InvoiceDeliveriesRepository } from './invoice-deliveries/invoice-deliveries.repository';
import { InvoiceDeliveriesService } from './invoice-deliveries/invoice-deliveries.service';
import { InvoiceLinesController } from './invoice-lines/invoice-lines.controller';
import { InvoiceLinesRepository } from './invoice-lines/invoice-lines.repository';
import { InvoiceLinesService } from './invoice-lines/invoice-lines.service';
import { InvoicePaymentsController } from './invoice-payments/invoice-payments.controller';
import { InvoicePaymentsRepository } from './invoice-payments/invoice-payments.repository';
import { InvoicePaymentsService } from './invoice-payments/invoice-payments.service';
import { InvoicesController } from './invoices/invoices.controller';
import { InvoicesRepository } from './invoices/invoices.repository';
import { InvoicesService } from './invoices/invoices.service';

/** Expose uniquement les lectures protégées des ressources de facturation. */
@Module({
  imports: [DatabaseModule, CommonModule],
  controllers: [
    AdvanceApplicationsController,
    CreditNoteApplicationsController,
    CustomerAdvancesController,
    InvoiceDeliveriesController,
    InvoiceLinesController,
    InvoicePaymentsController,
    InvoicesController,
  ],
  providers: [
    AdvanceApplicationsRepository,
    AdvanceApplicationsService,
    CreditNoteApplicationsRepository,
    CreditNoteApplicationsService,
    CustomerAdvancesRepository,
    CustomerAdvancesService,
    InvoiceDeliveriesRepository,
    InvoiceDeliveriesService,
    InvoiceLinesRepository,
    InvoiceLinesService,
    InvoicePaymentsRepository,
    InvoicePaymentsService,
    InvoicesRepository,
    InvoicesService,
  ],
})
export class InvoicingModule {}

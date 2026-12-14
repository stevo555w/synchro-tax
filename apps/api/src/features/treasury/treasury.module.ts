import { Module } from '@nestjs/common';

import { CommonModule } from '../../common/common.module';
import { DatabaseModule } from '../../database/database.module';
import { DocumentsModule } from '../documents/documents.module';
import { AccountTransactionsController } from './account-transactions/account-transactions.controller';
import { AccountTransactionsRepository } from './account-transactions/account-transactions.repository';
import { AccountTransactionsService } from './account-transactions/account-transactions.service';
import { FinancialAccountsController } from './financial-accounts/financial-accounts.controller';
import { FinancialAccountsRepository } from './financial-accounts/financial-accounts.repository';
import { FinancialAccountsService } from './financial-accounts/financial-accounts.service';
import { ImportBatchesController } from './import-batches/import-batches.controller';
import { ImportBatchesRepository } from './import-batches/import-batches.repository';
import { ImportBatchesService } from './import-batches/import-batches.service';
import { ImportRowsController } from './import-rows/import-rows.controller';
import { ImportRowsRepository } from './import-rows/import-rows.repository';
import { ImportRowsService } from './import-rows/import-rows.service';
import { ReconciliationClient } from './reconciliation.client';
import { StatementImportController } from './statement-import.controller';
import { TreasuryBalanceController } from './treasury-balance.controller';
import { ImportStatementUseCase } from './use-cases/import-statement.use-case';
import { MatchTransactionsUseCase } from './use-cases/match-transactions.use-case';

/**
 * Module NestJS qui assemble les ressources organisationnelles Treasury.
 *
 * Responsabilités assemblées :
 * - les contrôleurs exposent les routes des comptes, soldes, mouvements et
 *   imports, protégées par les guards et permissions communs;
 * - les repositories exécutent les opérations SQL avec le contexte tenant;
 * - les services portent les opérations de ressources à une frontière;
 * - les use-cases coordonnent les workflows qui croisent plusieurs
 *   dépendances ou un client externe;
 * - `DocumentsModule` fournit le parseur de relevés;
 * - `ReconciliationClient` est appelé par `MatchTransactionsUseCase` pour
 *   obtenir un classement consultatif, sans écrire de rapprochement.
 *
 * Les use-cases de lecture des soldes et d'application d'import qui ne
 * faisaient que déléguer ont été supprimés; les responsabilités correspondantes
 * résident dans les services et repositories de ressource.
 *
 * Seuls `DatabaseModule`, `CommonModule` et `DocumentsModule` sont importés.
 * Aucun provider Treasury n'est exporté : les autres features consomment les
 * routes ou contrats applicatifs plutôt que les repositories internes.
 *
 * Ressources DB touchées indirectement : `financial_accounts`,
 * `account_transactions`, `import_batches`, `import_rows` et les tables
 * Accounting lues lors du rapprochement.
 * Module d'entrée : `AppModule`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
@Module({
  imports: [DatabaseModule, CommonModule, DocumentsModule],
  controllers: [
    FinancialAccountsController,
    AccountTransactionsController,
    ImportBatchesController,
    ImportRowsController,
    StatementImportController,
    TreasuryBalanceController,
  ],
  providers: [
    FinancialAccountsRepository,
    AccountTransactionsRepository,
    ImportBatchesRepository,
    ImportRowsRepository,
    FinancialAccountsService,
    AccountTransactionsService,
    ImportBatchesService,
    ImportRowsService,
    ReconciliationClient,
    ImportStatementUseCase,
    MatchTransactionsUseCase,
  ],
})
export class TreasuryModule {}

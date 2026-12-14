/**
 * Module NestJS qui assemble les capacités de comptabilité générale Ledger.
 *
 * Cette feature regroupe les référentiels (plans comptables et comptes), les
 * associations organisationnelles de catégories, les journaux et leurs
 * écritures/lignes, ainsi que les cas d'usage de posting et d'extourne.
 * `DatabaseModule` fournit les runners tenant-scoped et `CommonModule`
 * fournit les guards, pipes et intercepteurs partagés utilisés par les routes.
 *
 * Composition :
 *   - les repositories dépendent des runners fournis par DatabaseModule;
 *   - les services orchestrent les repositories et les règles HTTP métier;
 *   - les controllers exposent les routes d'organisation et de plateforme;
 *   - les cas d'usage isolent les transitions de publication, génération,
 *     comptabilisation et extourne;
 *   - `GenerateFromEntryUseCase` est exporté pour la feature Accounting,
 *     seule frontière externe actuellement consommée.
 *
 * Les contrôleurs restent internes à ce module; ne pas exporter les
 * repositories ou services simplement pour permettre un accès transversal.
 * Une intégration entre features passe par un cas d'usage ou un contrat
 * applicatif explicite, et non par l'accès direct au SQL d'une autre feature.
 *
 * Dépendances entrantes :
 *   - `DatabaseModule` : `TenantContextRunner` et primitives de base;
 *   - `CommonModule` : composants HTTP globaux et décorateurs partagés.
 *
 * Ressources DB indirectes : `account_plans`, `ledger_accounts`,
 * `accounting_category_accounts`, `journals`, `journal_entries`,
 * `journal_lines`, `accounting_periods`, `fiscal_years`, `organizations`,
 * `audit_events`.
 *
 * Enregistré dans `AppModule`; la configuration des permissions demeure
 * dans `ledger.permissions.ts` et les seeds de référence, non dans ce module.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import { Module } from '@nestjs/common';

import { CommonModule } from '../../common/common.module';
import { DatabaseModule } from '../../database/database.module';

import { AccountPlansController } from './account-plans/account-plans.controller';
import { PlatformAccountPlansController } from './account-plans/platform.controller';
import { AccountPlansRepository } from './account-plans/account-plans.repository';
import { AccountPlansService } from './account-plans/account-plans.service';
import { AccountingCategoryAccountsController } from './accounting-category-accounts/accounting-category-accounts.controller';
import { AccountingCategoryAccountsRepository } from './accounting-category-accounts/accounting-category-accounts.repository';
import { AccountingCategoryAccountsService } from './accounting-category-accounts/accounting-category-accounts.service';
import { JournalEntriesController } from './journal-entries/journal-entries.controller';
import { JournalEntriesRepository } from './journal-entries/journal-entries.repository';
import { JournalEntriesService } from './journal-entries/journal-entries.service';
import { JournalLinesController } from './journal-lines/journal-lines.controller';
import { JournalLinesRepository } from './journal-lines/journal-lines.repository';
import { JournalLinesService } from './journal-lines/journal-lines.service';
import { LedgerAccountsController } from './accounts/accounts.controller';
import { PlatformLedgerAccountsController } from './accounts/platform.controller';
import { LedgerAccountsRepository } from './accounts/accounts.repository';
import { LedgerAccountsService } from './accounts/accounts.service';
import { JournalsController } from './journals/journals.controller';
import { JournalsRepository } from './journals/journals.repository';
import { JournalsService } from './journals/journals.service';
import { GenerateFromEntryUseCase } from './use-cases/generate-from-entry.use-case';
import { PostJournalEntryUseCase } from './use-cases/post-journal-entry.use-case';
import { PublishAccountPlanUseCase } from './use-cases/publish-account-plan.use-case';
import { ReverseJournalEntryUseCase } from './use-cases/reverse-journal-entry.use-case';

/**
 * Registre NestJS privé de la feature Ledger.
 */
@Module({
  imports: [DatabaseModule, CommonModule],
  providers: [
    AccountPlansRepository,
    AccountPlansService,
    LedgerAccountsRepository,
    LedgerAccountsService,
    AccountingCategoryAccountsRepository,
    AccountingCategoryAccountsService,
    JournalsRepository,
    JournalsService,
    JournalEntriesRepository,
    JournalEntriesService,
    JournalLinesRepository,
    JournalLinesService,
    PublishAccountPlanUseCase,
    GenerateFromEntryUseCase,
    PostJournalEntryUseCase,
    ReverseJournalEntryUseCase,
  ],
  controllers: [
    PlatformAccountPlansController,
    AccountPlansController,
    PlatformLedgerAccountsController,
    LedgerAccountsController,
    AccountingCategoryAccountsController,
    JournalEntriesController,
    JournalLinesController,
    JournalsController,
  ],
  exports: [GenerateFromEntryUseCase],
})
export class LedgerModule {}

/**
 * Rôle : Module NestJS de la feature **accounting** — point
 * d'agrégation de la comptabilité de trésorerie (UC-03), des exercices
 * comptables, des tiers, du catalogue et de la numérotation
 * documentaire.
 *
 * ⚠️ **6 contrôleurs, 6 repositories, 6 services, 7 use-cases** —
 *    chaque classe est fournie **ici** (feature-scoped). Seuls 3
 *    repositories sont exportés pour les autres features (voir
 *    `exports`).
 *
 * ⚠️ **Import de `OrganizationsModule`** — sûr, car
 *    `OrganizationsModule` n'importe PAS `AccountingModule` (il duplique
 *    `BusinessPartiesRepository` via un import direct de classe pour
 *    éviter le cycle avec `AuthModule`). L'import donne accès aux
 *    `exports` de `OrganizationsModule` :
 *      - `OrganizationsRepository` (base_currency, existence org)
 *      - `OrganizationMembershipsRepository` (garde-fou staff)
 *      - `OrganizationsService` (résolution haut niveau)
 *
 *    Consommés par les use-cases d'écriture (`RecordEntryUseCase`,
 *    `ClosePeriodUseCase`) pour valider la devise de référence et
 *    l'appartenance avant INSERT.
 *
 * ⚠️ **Duplication cross-feature (temporaire)** :
 *    - `UsersRepository` (features/auth) — injecté par tous les
 *      use-cases qui résolvent `created_by` / `validated_by` /
 *      `cancelled_by` (traçabilité).
 *    - `FiscalYearsRepository` (features/organizations) — injecté par
 *      `ClosePeriodUseCase` et `RecordEntryUseCase` (validation que la
 *      date de l'écriture tombe dans un exercice fiscal ouvert).
 *
 *    **Pourquoi dupliquer ?** — Ces 2 classes ne sont pas exportées par
 *    `OrganizationsModule` (seuls `OrganizationsRepository`,
 *    `OrganizationMembershipsRepository`, `OrganizationsService` le
 *    sont). Les importer via un provider direct (class import +
 *    `providers`) est sûr : ce sont des `SqlRepository` **sans état**
 *    qui ne font que wrapper le `TenantContextRunner` `@Global()`
 *    (fourni par `DatabaseModule`). Deux instances en mémoire = deux
 *    pointeurs vers le même pool pg.
 *
 *    **Dette technique** : quand un `IdentityCoreModule` (`@Global`)
 *    exportera `UsersRepository`, et quand `OrganizationsModule`
 *    exportera `FiscalYearsRepository`, retirer ces 2 providers et les
 *    remplacer par des `imports`.
 *
 * ⚠️ **`BusinessPartiesRepository`** est défini **ici** (feature
 *    accounting) — c'est le propriétaire canonique. Actuellement
 *    dupliqué dans `OrganizationsModule` (pour éviter le cycle avec
 *    `AuthModule`). Une fois que `OrganizationsModule` pourra importer
 *    `AccountingModule`, cette duplication disparaîtra. En attendant,
 *    on l'exporte ici pour préparer la refonte.
 *
 * Dépend de :
 *   - `apps/api/src/database/database.module.ts` (`@Global()` — Pool,
 *     `TenantContextRunner`)
 *   - `apps/api/src/common/common.module.ts` (`@Global()` — filtre,
 *     guards, i18n)
 *   - `apps/api/src/features/organizations/organizations.module.ts`
 *     (via `imports` — fournit `OrganizationsRepository` +
 *     `OrganizationsService`)
 *   - `apps/api/src/features/auth/users/users.repository.ts` (class
 *     import — duplication locale, voir JSDoc du fichier)
 *   - `apps/api/src/features/organizations/fiscal-years/fiscal-years.repository.ts`
 *     (class import — duplication locale, voir JSDoc du fichier)
 *
 * Ressources DB touchées : `accounting_categories`,
 *   `accounting_periods`, `accounting_entries`, `business_parties`,
 *   `catalog_items`, `document_sequences`, `users` (lecture via
 *   `UsersRepository`), `fiscal_years` (lecture via
 *   `FiscalYearsRepository`), `organizations` (lecture via
 *   `OrganizationsRepository` importé).
 *
 * Migrations d'origine :
 *   - `0001_foundation`
 *   - `0004_accounting`
 *   - `0018_commerce_payroll`
 */

import { Module } from '@nestjs/common';

// ── Modules transverses (@Global) ──────────────────────────────────────
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';

// ── Import cross-feature (via exports de OrganizationsModule) ──────────
import { OrganizationsModule } from '../organizations/organizations.module';
import { ReferenceModule } from '../reference/reference.module';
import { LedgerModule } from '../ledger/ledger.module';

// ── Cross-feature repositories (dupliqués — voir JSDoc du fichier) ─────
import { UsersRepository } from '../auth/users/users.repository';

// ── Controllers ────────────────────────────────────────────────────────
import { AccountingCategoriesController } from './categories/accounting-categories.controller';
import { PlatformAccountingCategoriesController } from './categories/platform.controller';
import { AccountingEntriesController } from './entries/accounting-entries.controller';
import { AccountingPeriodsController } from './periods/accounting-periods.controller';
import { BusinessPartiesController } from './business-parties/business-parties.controller';
import { DocumentSequencesController } from './document-sequences/document-sequences.controller';

// ── Repositories ───────────────────────────────────────────────────────
import { AccountingCategoriesRepository } from './categories/accounting-categories.repository';
import { AccountingEntriesRepository } from './entries/accounting-entries.repository';
import { AccountingPeriodsRepository } from './periods/accounting-periods.repository';
import { BusinessPartiesRepository } from './business-parties/business-parties.repository';
import { DocumentSequencesRepository } from './document-sequences/document-sequences.repository';

// ── Services ───────────────────────────────────────────────────────────
import { AccountingCategoriesService } from './categories/accounting-categories.service';
import { AccountingEntriesService } from './entries/accounting-entries.service';
import { AccountingPeriodsService } from './periods/accounting-periods.service';
import { BusinessPartiesService } from './business-parties/business-parties.service';
import { DocumentSequencesService } from './document-sequences/document-sequences.service';

// ── Use-cases ──────────────────────────────────────────────────────────
import { CancelEntryUseCase } from './use-cases/cancel-entry.use-case';
import { ClosePeriodUseCase } from './use-cases/close-period.use-case';
import { CorrectEntryUseCase } from './use-cases/correct-entry.use-case';
import { DashboardSummaryUseCase } from './use-cases/dashboard-summary.use-case';
import { DetectDuplicatesUseCase } from './use-cases/detect-duplicates.use-case';
import { RecordEntryUseCase } from './use-cases/record-entry.use-case';
import { ValidateEntryUseCase } from './use-cases/validate-entry.use-case';

/**
 * Module NestJS de la feature `accounting`.
 *
 * Déclare **6 contrôleurs** (CRUD accounting + tiers + catalogue +
 * séquences documentaires), **6 repositories**, **6 services**,
 * **7 use-cases**, et **2 repositories cross-feature** (dupliqués pour
 * éviter d'importer `AuthModule` — voir JSDoc du fichier).
 *
 * **Sous-contrainte importante** : n'exporter QUE
 * `BusinessPartiesRepository`, `AccountingEntriesRepository` et
 * `AccountingPeriodsRepository` — les autres (`accounting-categories`,
 * `catalog-items`, `document-sequences`) sont strictement internes à
 * la feature et ne doivent JAMAIS être injectés depuis un autre module
 * (frontière métier nette).
 */
@Module({
  imports: [
    // `@Global()` déjà, mais réimport explicite → garantit l'ordre de
    // chargement NestJS au boot.
    DatabaseModule,
    CommonModule,
    ReferenceModule,
    // Import cross-feature — safe car `OrganizationsModule`
    // n'importe PAS `AccountingModule` (voir JSDoc du fichier).
    // Fournit `OrganizationsRepository` + `OrganizationsService` via
    // les exports de ce module.
    OrganizationsModule,
    LedgerModule,
  ],

  controllers: [
    // ── CRUD accounting (org-scoped, 3 guards) ────────────────────────
    AccountingCategoriesController,
    PlatformAccountingCategoriesController,
    AccountingEntriesController,
    AccountingPeriodsController,

    // ── Tiers (org-scoped) ────────────────────────────────
    BusinessPartiesController,

    // ── Numérotation documentaire (org-scoped) ────────────────────────
    DocumentSequencesController,
  ],

  providers: [
    // ══════════════════════════════════════════════════════════════════
    // REPOSITORIES (6)
    // ══════════════════════════════════════════════════════════════════
    AccountingCategoriesRepository,
    AccountingEntriesRepository,
    AccountingPeriodsRepository,
    BusinessPartiesRepository,
    DocumentSequencesRepository,

    // ══════════════════════════════════════════════════════════════════
    // SERVICES (6)
    // ══════════════════════════════════════════════════════════════════
    AccountingCategoriesService,
    AccountingEntriesService,
    AccountingPeriodsService,
    BusinessPartiesService,
    DocumentSequencesService,

    // ══════════════════════════════════════════════════════════════════
    // USE-CASES (7)
    // ══════════════════════════════════════════════════════════════════
    CancelEntryUseCase,
    ClosePeriodUseCase,
    CorrectEntryUseCase,
    DashboardSummaryUseCase,
    DetectDuplicatesUseCase,
    RecordEntryUseCase,
    ValidateEntryUseCase,

    // ══════════════════════════════════════════════════════════════════
    // CROSS-FEATURE REPOSITORIES (dupliqués — voir JSDoc du fichier)
    // ══════════════════════════════════════════════════════════════════
    //
    // Requis par :
    //   - RecordEntryUseCase  → UsersRepository.findByIdSystem
    //                            (created_by = ctx.userId vérification)
    //   - ValidateEntryUseCase → UsersRepository.findByIdSystem
    //                            (validated_by ≠ created_by —
    //                             principe des quatre yeux)
    //   - CancelEntryUseCase   → UsersRepository.findByIdSystem
    //   - CorrectEntryUseCase  → UsersRepository.findByIdSystem
    //   - ClosePeriodUseCase   → FiscalYearsRepository.findById
    //                            (période ⊂ exercice ouvert, puis
    //                             cascade clôture)
    //
    // Sans état (wrap TenantContextRunner @Global) → duplication sûre.
    UsersRepository,
  ],

  exports: [
    // ══════════════════════════════════════════════════════════════════
    // EXPORTS (uniquement ce qui est consommé cross-feature)
    // ══════════════════════════════════════════════════════════════════
    //
    // Consommé par OrganizationsModule (actuellement dupliqué, à
    // remplacer par un import dans une vague ultérieure) :
    //   - BusinessPartiesRepository → AcceptInvitationUseCase
    //                                  (findByOrgAndUser + createForUser)
    //
    // Consommé par les futurs modules tax-calculations / declarations :
    //   - AccountingEntriesRepository → agrégation d'écritures validées
    //                                   pour les déclarations fiscales
    //   - AccountingPeriodsRepository → vérification qu'une période est
    //                                   ouverte avant d'enregistrer une
    //                                   écriture
    BusinessPartiesRepository,
    AccountingEntriesRepository,
    AccountingPeriodsRepository,

    DocumentSequencesRepository, // ← invoicing (numérotation factures)
  ],
})
export class AccountingModule {}

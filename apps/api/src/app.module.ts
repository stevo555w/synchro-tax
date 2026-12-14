/**
 * Rôle : Module racine de l'application GUC. Assemble tous les modules
 * (transverses + métier) dans l'ordre de dépendance correct et enregistre
 * `ObserveModule` pour le monitoring `@nestjs/observe`.
 *
 * Dépend de :
 *   - `apps/api/src/config/configuration.ts` (config typée via ConfigModule)
 *   - `apps/api/src/database/database.module.ts` (Pool + TenantContextRunner)
 *   - `apps/api/src/common/common.module.ts` (filters, guards, interceptors, i18n)
 *   - `apps/api/src/supabase/supabase.module.ts` (client service_role + Storage)
 *   - `apps/api/src/observe.ts` (ObserveModule + ObserveInstrument)
 *
 * À respecter :
 *   - Ordre d'import strict : Config → Observe → Database → Common →
 *     Supabase → Auth → Features.
 *   - `ConfigModule.forRoot({ isGlobal: true, cache: true })` : injectable
 *     partout sans réimport ; `cache: true` évite de re-parser
 *     `process.env` à chaque `get()`.
 *   - `ObserveModule.forRootAsync()` : injecte `ConfigService` pour lire
 *     `observe.appKey` / `observe.appSecret` / `observe.serviceId`
 *     (validés par Zod)[reference:6].
 *   - Chaque feature module DOIT être ajouté à `imports` — sinon 404
 *     silencieux sur ses routes.
 *   - `AuthModule` est transverse (sessions, guards) : importé avant
 *     les features qui en dépendent.
 *   - ⚠️ NodeNext : tous les imports relatifs portent l'extension `.js`.
 */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import { configuration } from './config/configuration.js';
import { DatabaseModule } from './database/database.module.js';
import { CommonModule } from './common/common.module.js';
import { SupabaseModule } from './supabase/supabase.module.js';
//import { ObserveModule } from './observe.js';

// ── Modules transverses (activent au fur et à mesure) ─────────────────────
import { AuthModule } from './auth/auth.module.js';

// ── Modules de features (ordre = ordre de dépendance §3.6) ────────────────
import { AuthModule as AuthFeatureModule } from './features/auth/auth.module.js';
import { OrganizationsModule } from './features/organizations/organizations.module.js';
import { ReferenceModule } from './features/reference/reference.module.js';
import { AccessControlModule } from './features/access/access-control.module.js';
import { AccountingModule } from './features/accounting/accounting.module.js';
import { DocumentsModule } from './features/documents/documents.module.js';
import { InvoicingModule } from './features/invoicing/invoicing.module.js';
import { TaxModule } from './features/tax/tax.module.js';
import { DeclarationsModule } from './features/declarations/declarations.module.js';
import { PaymentsModule } from './features/payments/payments.module.js';
import { LedgerModule } from './features/ledger/ledger.module.js';
import { TreasuryModule } from './features/treasury/treasury.module.js';
import { PayrollModule } from './features/payroll/payroll.module.js';
import { IntegrationsModule } from './features/integrations/integrations.module.js';
import { MarketplaceModule } from './features/marketplace/marketplace.module.js';
import { NotificationsModule } from './features/notifications/notifications.module.js';
import { SupportModule } from './features/support/support.module.js';
import { CronModule } from './cron/cron.module.js';
import { AppPlatformModule } from './features/app-platform/app-platform.module.js';
// import { ComplianceModule } from './features/compliance/compliance.module.js';

/**
 * Module racine de l'application GUC.
 *
 * **Ordre d'import imposé** (chaque module dépend du précédent) :
 *   1. `ConfigModule` — charge `configuration()` (validé Zod, fail-fast)
 *   2. `ObserveModule` — monitoring `@nestjs/observe` (utilise ConfigService)
 *   3. `DatabaseModule` — `Pool` + `TenantContextRunner` (`@Global()`)
 *   4. `CommonModule` — filtre RFC 9457, i18n, guards, interceptors (`@Global()`)
 *   5. `SupabaseModule` — client `service_role` + `StorageService`
 *   6. `AuthModule` — sessions et guards transverses
 *   7. Features — dans l'ordre de dépendance métier
 */
@Module({
  imports: [
    // ══════════════════════════════════════════════════════════════════════
    // 1. CONFIGURATION (global, validée Zod, cache activé)
    // ══════════════════════════════════════════════════════════════════════
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      cache: true,
      expandVariables: true,
    }),

    // ══════════════════════════════════════════════════════════════════════
    // 2. OBSERVABILITÉ @nestjs/observe
    // ══════════════════════════════════════════════════════════════════════
    /**
     * Monitoring applicatif — traces distribuées, métriques requêtes/jobs,
     * logs corrélés, télémétrie d'erreurs.
     *
     * `forRootAsync` permet d'injecter `ConfigService` pour lire les
     * credentials (`observe.appKey` / `observe.appSecret` / `observe.serviceId`)
     * validés par Zod dans `env.ts`[reference:7].
     *
     * `serviceId` est OBLIGATOIRE — il identifie l'application dans le
     * dashboard Observe.
     *
     * ⚠️ `appSecret` reste confiné au module Observe — jamais injecté
     * dans un service métier.
     */
    //ObserveModule.forRootAsync({
    //imports: [ConfigModule],
    //inject: [ConfigService],
    //useFactory: (config: ConfigService<AppConfiguration, true>) => ({
    // appKey: config.get('observe.appKey', { infer: true }),
    // appSecret: config.get('observe.appSecret', { infer: true }),
    // serviceId: config.get('observe.serviceId', { infer: true }),
    //}),
    //}),

    // ══════════════════════════════════════════════════════════════════════
    // 3. BASE DE DONNÉES (@Global — Pool + TenantContextRunner)
    // ══════════════════════════════════════════════════════════════════════
    DatabaseModule,

    // ══════════════════════════════════════════════════════════════════════
    // 4. COMMON (@Global — filtre RFC 9457, i18n, guards, interceptors)
    // ══════════════════════════════════════════════════════════════════════
    CommonModule,

    // ══════════════════════════════════════════════════════════════════════
    // 4.5 SCHEDULER (@Cron global)
    // ══════════════════════════════════════════════════════════════════════
    /**
     * Active les décorateurs `@Cron` de `@nestjs/schedule` pour TOUTE
     * l'application. Sans ce `forRoot()`, les `@Cron` sont enregistrés
     * mais jamais déclenchés (silencieux — aucun warning au bootstrap).
     *
     * ⚠️ `forRoot()` est appelé UNE SEULE FOIS ici. `CronModule` importe
     *    `ScheduleModule` (sans `forRoot`) pour obtenir le contexte DI.
     */
    ScheduleModule.forRoot(),

    // ══════════════════════════════════════════════════════════════════════
    // 5. SUPABASE (client service_role + StorageService)
    // ══════════════════════════════════════════════════════════════════════
    SupabaseModule,

    // ══════════════════════════════════════════════════════════════════════
    // 6. AUTH TRANSVERSE (sessions, guards — à générer)
    // ══════════════════════════════════════════════════════════════════════
    AuthModule,

    // ══════════════════════════════════════════════════════════════════════
    // 7. FEATURES (un par feature — ordre = ordre de dépendance)
    // ══════════════════════════════════════════════════════════════════════
    AuthFeatureModule,
    OrganizationsModule,
    ReferenceModule,
    AccessControlModule,
    AccountingModule,
    DocumentsModule,
    InvoicingModule,
    TaxModule,
    DeclarationsModule,
    PaymentsModule,
    LedgerModule,
    TreasuryModule,
    PayrollModule,

    IntegrationsModule,
    MarketplaceModule,
    NotificationsModule,
    SupportModule,

    AppPlatformModule,
    // ComplianceModule,

    // ══════════════════════════════════════════════════════════════════════
    // 8. CRONS (tâches planifiées)
    // ══════════════════════════════════════════════════════════════════════
    /**
     * Agrégateur des crons (`SyncExchangeRatesCron`, `ExpiryPurgerCron`,
     * `AuditChainVerifierCron`, `OutboxPublisherCron`, `WebhookDeliveryCron`
     * et `ObligationGeneratorCron` actifs; réconciliation des paiements et
     * dispatch des notifications en attente).
     *
     * ⚠️ Placé APRÈS les features car les crons injectent leurs use-cases
     *    (`SyncExchangeRatesUseCase` ← `ReferenceModule`, `RouteExecutor`
     *    ← `IntegrationsModule`).
     */
    CronModule, // ← AJOUT
  ],
})
export class AppModule {}

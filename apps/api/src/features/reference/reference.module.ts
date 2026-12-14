/**
 * Rôle : Module NestJS de la feature **reference** — point d'agrégation
 * de tous les référentiels globaux (pays, devises, locales,
 * administrations fiscales, centres fiscaux, schémas d'identifiant,
 * taux de change). Aucun endpoint org-scoped : ces tables sont
 * plateforme-globales (RLS `USING TRUE` en lecture, `PlatformRoleGuard`
 * en écriture).
 *
 * ⚠️ **7 contrôleurs, 7 repositories, 7 services, 2 use-cases** —
 *    chaque classe est fournie **ici** (feature-scoped).
 *
 * ⚠️ **`RouteExecutor` — provision locale temporaire** :
 *    `SyncExchangeRatesUseCase` injecte `RouteExecutor`
 *    (`apps/api/src/integrations/route-executor.ts`). Cette classe
 *    n'est **encore dans aucun module** (Phase 3.5 — standalone,
 *    câblage prévu en Phase 3.8 avec `IntegrationsModule`).
 *    Pour que la DI fonctionne dès maintenant, on la fournit
 *    localement. Le `@Optional()` sur `INTEGRATION_ADAPTERS` garantit
 *    qu'elle fonctionne sans adapter enregistré (retourne `failed` en
 *    cas d'appel — `outcome='failed'` → `SyncExchangeRatesUseCase`
 *    enregistre les erreurs sans crasher).
 *
 *    **Dette technique** : quand `IntegrationsModule` (Phase 3.8)
 *    exportera `RouteExecutor`, retirer le provider local et ajouter
 *    `imports: [IntegrationsModule]`.
 *
 * ⚠️ **Exports strictement minimaux** — seule la surface
 *    cross-feature est exportée :
 *      - `ConvertAmountUseCase` — consommé par `invoicing`,
 *        `accounting`, `payments` (Vagues ultérieures). Aucun
 *        consommateur actuel.
 *      - `SyncExchangeRatesUseCase` est **privé** (worker-only, à
 *        injecter dans le module worker — Vague 7).
 *      - Aucun service n'est exporté aujourd'hui — si un futur
 *        feature a besoin de `CountriesService.findByCode` ou
 *        `CurrenciesService.findByCode`, ajouter l'export ici.
 *
 * Dépend de :
 *   - `apps/api/src/database/database.module.ts` (`@Global()` — Pool,
 *     `TenantContextRunner`)
 *   - `apps/api/src/common/common.module.ts` (`@Global()` — filtre,
 *     guards, i18n)
 *   - `apps/api/src/integrations/route-executor.ts` (Phase 3.5 —
 *     fourni localement, voir note ci-dessus)
 *
 * Ressources DB touchées : `countries`, `currencies`, `locales`,
 *   `tax_authorities`, `tax_centres`, `identifier_schemes`,
 *   `exchange_rates`.
 *
 * Migrations d'origine :
 *   - `0004_reference_data`
 *   - `0011_row_level_security`
 *   - `0015_integration_routing`
 */

import { Module } from '@nestjs/common';

// ── Modules transverses (@Global) ──────────────────────────────────────
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';

// ── Controllers (7) ────────────────────────────────────────────────────
import { CountriesController } from './countries/countries.controller';
import { CurrenciesController } from './currencies/currencies.controller';
import { LocalesController } from './locales/locales.controller';
import { TaxAuthoritiesController } from './tax-authorities/tax-authorities.controller';
import { TaxCentresController } from './tax-centres/tax-centres.controller';
import { IdentifierSchemesController } from './identifier-schemes/identifier-schemes.controller';
import { ExchangeRatesController } from './exchange-rates/exchange-rates.controller';
import { ReferenceAssetsController } from './assets/reference-assets.controller';

// ── Repositories (7) ───────────────────────────────────────────────────
import { CountriesRepository } from './countries/countries.repository';
import { CurrenciesRepository } from './currencies/currencies.repository';
import { LocalesRepository } from './locales/locales.repository';
import { TaxAuthoritiesRepository } from './tax-authorities/tax-authorities.repository';
import { TaxCentresRepository } from './tax-centres/tax-centres.repository';
import { IdentifierSchemesRepository } from './identifier-schemes/identifier-schemes.repository';
import { ExchangeRatesRepository } from './exchange-rates/exchange-rates.repository';

// ── Services (7) ───────────────────────────────────────────────────────
import { CountriesService } from './countries/countries.service';
import { CurrenciesService } from './currencies/currencies.service';
import { LocalesService } from './locales/locales.service';
import { TaxAuthoritiesService } from './tax-authorities/tax-authorities.service';
import { TaxCentresService } from './tax-centres/tax-centres.service';
import { IdentifierSchemesService } from './identifier-schemes/identifier-schemes.service';
import { ExchangeRatesService } from './exchange-rates/exchange-rates.service';
import { ReferenceAssetsService } from './assets/reference-assets.service';

// ── Use-cases (2) ──────────────────────────────────────────────────────
import { ConvertAmountUseCase } from './use-cases/convert-amount.use-case';
import { SyncExchangeRatesUseCase } from './use-cases/sync-exchange-rates.use-case';
import { IntegrationsModule } from '../integrations/integrations.module';
import { SupabaseModule } from '../../supabase/supabase.module';

/**
 * Module NestJS de la feature `reference`.
 *
 * Déclare **7 contrôleurs** (sous `/v1/reference/*`), **7 repositories**,
 * **7 services**, **2 use-cases**, et **`RouteExecutor`** (provision
 * locale temporaire — voir JSDoc du fichier).
 */
@Module({
  imports: [
    // `@Global()` déjà, mais réimport explicite → garantit que
    // `TenantContextRunner` et `CommonModule` sont chargés AVANT ce
    // module (résolution d'ordre NestJS au boot).
    DatabaseModule,
    CommonModule,
    IntegrationsModule,
    SupabaseModule,
  ],

  controllers: [
    CountriesController,
    CurrenciesController,
    LocalesController,
    TaxAuthoritiesController,
    TaxCentresController,
    IdentifierSchemesController,
    ExchangeRatesController,
    ReferenceAssetsController,
  ],

  providers: [
    // ══════════════════════════════════════════════════════════════════
    // REPOSITORIES (7)
    // ══════════════════════════════════════════════════════════════════
    CountriesRepository,
    CurrenciesRepository,
    LocalesRepository,
    TaxAuthoritiesRepository,
    TaxCentresRepository,
    IdentifierSchemesRepository,
    ExchangeRatesRepository,

    // ══════════════════════════════════════════════════════════════════
    // SERVICES (7)
    // ══════════════════════════════════════════════════════════════════
    CountriesService,
    CurrenciesService,
    LocalesService,
    TaxAuthoritiesService,
    TaxCentresService,
    IdentifierSchemesService,
    ExchangeRatesService,
    ReferenceAssetsService,

    // ══════════════════════════════════════════════════════════════════
    // USE-CASES (2)
    // ══════════════════════════════════════════════════════════════════
    //
    // `ConvertAmountUseCase` — consommé par invoicing, accounting,
    //   payments (future features). Exporté ci-dessous.
    // `SyncExchangeRatesUseCase` — worker-only (Vague 7). Non exporté.
    ConvertAmountUseCase,
    SyncExchangeRatesUseCase,
  ],

  exports: [
    CountriesRepository,
    CurrenciesRepository,
    ExchangeRatesRepository,
    IdentifierSchemesRepository,
    LocalesRepository,
    TaxAuthoritiesRepository,
    TaxCentresRepository,
    CurrenciesService,
    ExchangeRatesService,
    CountriesService,

    // Consommé par invoicing, accounting, payments (Vagues ultérieures)
    // pour les conversions FX. Aucun consommateur actuel — exporté pour
    // préparer l'implémentation de ces features.
    //
    // Pour ajouter un nouveau consommateur (ex. `CreateOrganizationUseCase`
    // qui voudrait `CurrenciesService.findByCode`), ajouter l'export ici.
    ConvertAmountUseCase,
    SyncExchangeRatesUseCase,
  ],
})
export class ReferenceModule {}

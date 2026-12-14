/**
 * Rôle : Service générique de fetch des taux FX — wrapper complet
 * autour de `RouteExecutor.execute({ capability: 'fx.rates.fetch' })`.
 * Sélectionne automatiquement le provider (ECB / OpenExchange / BEAC)
 * selon `integration_routes.priority`, exécute via `collect()`,
 * parse le `providerReference` (JSON `FetchedRate[]`), et retourne une
 * forme normalisée stable.
 *
 * **Contrairement à `EmailGatewayService` / `SmsGatewayService`** :
 *   - **Pas de template** — le payload est `{ date?, providers? }`,
 *     pas de contenu utilisateur à interpoler ;
 *   - **Pas de cache** — les taux changent quotidiennement, chaque
 *     appel veut la donnée fraîche ;
 *   - **`pending` n'existe pas** — FX est **synchrone** (GET HTTP
 *     retourne `200` avec la donnée ou échoue). Un `outcome='pending'`
 *     est traité comme `failed` (bug défensif) ;
 *   - **`status='fetched'`** au lieu de `'sent'` — sémantique métier
 *     (`send` ne s'applique pas à une lecture).
 *
 * ⚠️ **Parsing du `providerReference`** — les 3 adaptateurs FX
 *    (`EcbAdapter`, `OpenExchangeAdapter`, `BeacAdapter`) retournent
 *    `{ status: 'confirmed', providerReference: JSON.stringify(
 *    FetchedRate[]) }`. Le service parse ce JSON et valide la
 *    structure (6 champs obligatoires par élément). Format invalide
 *    → `status: 'failed', error.code: 'invalid_provider_payload'`
 *    (le provider a menti sur son contrat — bug à investiguer côté
 *    adapter).
 *
 * ⚠️ **Mode org vs mode système** :
 *      - **`organizationId: null` / absent** (défaut) → mode
 *        **système** : `SYSTEM_ORGANIZATION_ID` utilisé +
 *        `skipSubscriptionCheck` forcé à `true`. Utilisé par
 *        `SyncExchangeRatesUseCase` (le sync alimente toutes les
 *        orgs, ce n'est PAS une opération payante).
 *      - **`organizationId: '<uuid>'`** → mode **org-scoped** :
 *        check subscription (défaut `false`). Pour les futures
 *        features où une org demande ses propres taux (rare — la
 *        sync est globale par design).
 *
 * ⚠️ **`providers` — advisory uniquement en V1** — le payload est
 *    transmis à l'adaptateur mais `RouteExecutor.loadRoutes()` ne
 *    filtre PAS par ce champ. V1 = « hint » pour futures features
 *    (V2 : RouteExecutor filtrera `provider_code IN (...)`
 *    strictement).
 *
 * ⚠️ **`date` — format strict `YYYY-MM-DD`** — validé en early
 *    validation (regex). Défaut = aujourd'hui UTC (voir
 *    `todayIso()`). Un format invalide →
 *    `status: 'rejected', error.code: 'invalid_date'` sans appel
 *    réseau.
 *
 * ⚠️ **Aucune exception levée** — le service retourne TOUJOURS un
 *    `FetchFxRatesResult` structuré, jamais de throw (sauf bug
 *    interne). Le caller (use-case, worker) décide comment réagir
 *    (log, retry, alerte ops).
 *
 * ⚠️ **RSC-safe** — service serveur uniquement (NestJS). Aucun
 *    import client, aucun état React.
 *
 * Dépend de :
 *   - `@nestjs/common` (`Injectable`, `Logger`)
 *   - `../route-executor.js` (`RouteExecutor`, `SYSTEM_ORGANIZATION_ID`,
 *     `mapExecuteResult`, `ExecuteOutcome`)
 *   - `./fx-rates-provider.mapper.js` (`FetchedRate`)
 *
 * Utilisé par :
 *   - `features/reference/use-cases/sync-exchange-rates.use-case.ts`
 *   - (futur) `features/reference/use-cases/fetch-rate-for-conversion.use-case.ts`
 *     — pour les conversions qui veulent un taux frais ponctuel
 *
 * Migrations d'origine : aucune (service pur, pas de DB directe).
 *
 * @example Mode système (recommandé — sync globale)
 *   ```typescript
 *   const result = await this.fxRatesProviderService.fetch({
 *     date: '2026-06-01',
 *   });
 *   if (result.status !== 'fetched') {
 *     this.logger.warn(`FX fetch failed: ${result.error?.code}`);
 *     return;
 *   }
 *   for (const rate of result.rates ?? []) {
 *     await this.rates.insert({ baseCurrency: rate.base, ... });
 *   }
 *   ```
 *
 * @example Mode org-scoped (rare — nécessite souscription)
 *   ```typescript
 *   const result = await this.fxRatesProviderService.fetch({
 *     organizationId: ctx.organizationIds[0],
 *     date: '2026-06-01',
 *   });
 *   ```
 *
 * @example Filtre par provider (advisory V1 — ne filtre pas encore)
 *   ```typescript
 *   const result = await this.fxRatesProviderService.fetch({
 *     providers: ['ecb'],  // hint — ignoré en V1
 *   });
 *   ```
 */

import { Injectable, Logger } from '@nestjs/common';

import {
  RouteExecutor,
  SYSTEM_ORGANIZATION_ID,
  mapExecuteResult,
  type ExecuteOutcome,
} from '../route-executor.js';

import type { FetchedRate } from './fx-rates-provider.mapper.js';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Capability exécutée via `RouteExecutor`. Définie dans
 * `integration_capability_types` (migration `0015_integration_routing`).
 */
const FX_RATES_FETCH_CAPABILITY = 'fx.rates.fetch';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES PUBLICS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Input du `FxRatesProviderService.fetch()`.
 */
export interface FetchFxRatesInput {
  /**
   * Date cible au format `YYYY-MM-DD`. Défaut = aujourd'hui UTC
   * (résolu par `todayIso()`).
   *
   * ⚠️ **Validation early** — un format invalide (pas `YYYY-MM-DD`)
   *    retourne `status: 'rejected', error.code: 'invalid_date'`
   *    SANS appel réseau.
   */
  date?: string;

  /**
   * Filtre par providers (ex. `['ecb']`, `['ecb', 'openexchange']`).
   *
   * ⚠️ **V1 — advisory uniquement** — transmis à l'adaptateur dans
   *    `payload.providers` mais `RouteExecutor.loadRoutes()` ne
   *    filtre PAS par ce champ. V2 : RouteExecutor filtrera
   *    `provider_code IN (...)` strictement.
   */
  providers?: string[] | null;

  /**
   * Org cible. `null` / absent → mode système (skip subscription,
   * `SYSTEM_ORGANIZATION_ID`). UUID → mode org-scoped (check
   * subscription, défaut `false`).
   */
  organizationId?: string | null;

  /**
   * Force ou désactive le check de souscription. Défaut :
   *   - `organizationId: null` → forcé à `true` ;
   *   - `organizationId: '<uuid>'` → `false`.
   */
  skipSubscriptionCheck?: boolean;
}

/**
 * Résultat normalisé du `FxRatesProviderService.fetch()`.
 *
 * ⚠️ **Jamais d'exception** — le caller doit TOUJOURS traiter le
 *    résultat (vérifier `status !== 'fetched'`).
 */
export interface FetchFxRatesResult {
  /**
   * Statut normalisé :
   *   - `'fetched'` — provider a répondu, `rates` est rempli ;
   *   - `'rejected'` — provider a refusé (4xx, `missing_api_key`,
   *     `invalid_payload`) OU validation early échouée ;
   *   - `'failed'` — network / 5xx / timeout / pas de route /
   *     `RouteExecutor` a throw.
   */
  status: 'fetched' | 'rejected' | 'failed';

  /**
   * Taux parsés et validés (`FetchedRate[]`). Présent UNIQUEMENT si
   * `status === 'fetched'`.
   *
   * ⚠️ **Peut être vide** — un provider peut retourner `200` avec
   *    zéro taux (rare mais possible — ex. jour férié ECB sans
   *    publication). Le caller DOIT gérer `rates.length === 0`.
   */
  rates?: FetchedRate[];

  /**
   * Code du provider qui a effectivement répondu (dernier de la
   * chaîne de fallback). `undefined` si aucune route n'a matché.
   */
  providerCode?: string;

  /**
   * Erreur détaillée si `status !== 'fetched'`. `code` est un code
   * stable pour le caller :
   *   - `'invalid_date'` — format `date` invalide (validation early) ;
   *   - `'invalid_provider_payload'` — provider a menti sur son
   *     contrat (JSON malformé, champs manquants) ;
   *   - `'provider_rejected'` — provider a refusé (4xx, `missing_
   *     api_key`, etc.) ;
   *   - `'provider_error'` — network / 5xx / timeout ;
   *   - `'all_providers_failed'` — fallback appliqué ;
   *   - `'executor_threw'` — bug interne dans `RouteExecutor`.
   */
  error?: {
    code: string;
    message: string;
  };

  /**
   * Correlation ID pour le tracing (logs, audit). Généré par
   * `RouteExecutor` sur succès, ou localement (`crypto.randomUUID()`)
   * sur validation early.
   */
  correlationId: string;

  /**
   * Outcome brut du `RouteExecutor` (`'confirmed' | 'pending' |
   * 'failed' | 'fallback'`). Exposé pour debug — les callers
   * devraient utiliser `status` plutôt.
   *
   * ⚠️ **`'pending'` est traité comme `'failed'`** — FX est
   *    synchrone, `'pending'` ne devrait pas arriver. Défense en
   *    profondeur contre un bug d'adaptateur.
   */
  outcome: ExecuteOutcome;
}

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class FxRatesProviderService {
  /**
   * Logger NestJS scopé — préfixe automatique dans les logs
   * (`[FxRatesProviderService]`).
   */
  private readonly logger = new Logger(FxRatesProviderService.name);

  constructor(private readonly routeExecutor: RouteExecutor) {}

  // ══════════════════════════════════════════════════════════════════════════
  // API PUBLIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fetch les taux FX via le provider configuré. Voir
   * `FetchFxRatesInput` et `FetchFxRatesResult` pour les contrats.
   *
   * @param input - Date cible, providers (advisory V1), contexte org.
   * @returns `FetchFxRatesResult` — ne throw jamais.
   */
  async fetch(input: FetchFxRatesInput = {}): Promise<FetchFxRatesResult> {
    // ── 1. Validation early du format de date ────────────────────────
    const targetDate = input.date ?? todayIso();
    if (!isValidIsoDate(targetDate)) {
      this.logger.warn(
        `Format de date invalide (attendu YYYY-MM-DD, reçu "${targetDate}")`,
      );
      return {
        status: 'rejected',
        error: {
          code: 'invalid_date',
          message: `Format de date invalide "${targetDate}" — attendu YYYY-MM-DD`,
        },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }

    // ── 2. Résolution du contexte org ────────────────────────────────
    const isSystemMode = input.organizationId == null;
    const organizationId = isSystemMode
      ? SYSTEM_ORGANIZATION_ID
      : input.organizationId!;
    const skipSubscriptionCheck = isSystemMode
      ? true
      : (input.skipSubscriptionCheck ?? false);

    // ── 3. Construction du payload ───────────────────────────────────
    //
    // ⚠️ `providers` est advisory V1 — passé à l'adaptateur mais
    //    RouteExecutor ne filtre PAS par ce champ.
    const payload: Record<string, unknown> = {
      date: targetDate,
      providers: input.providers ?? null,
    };

    // ── 4. Exécution via RouteExecutor ───────────────────────────────
    try {
      const execResult = await this.routeExecutor.execute({
        capability: FX_RATES_FETCH_CAPABILITY,
        organizationId,
        skipSubscriptionCheck,
        payload,
      });

      // ⚠️ `mapExecuteResult` normalise le résultat (extrait
      //    providerReference, providerCode, error, etc.) SANS
      //    transformer l'`outcome` brut.
      const normalized = mapExecuteResult(execResult);

      // ── 5. Mapping outcome → status métier FX ─────────────────────
      //
      // ⚠️ **`'pending'` → `'failed'`** — FX est SYNCHRONE (GET
      //    HTTP). Un `'pending'` est un bug d'adaptateur (un
      //    provider FX ne devrait jamais retourner `'pending'` —
      //    pas de notion de "confirmation différée").
      let status: 'fetched' | 'rejected' | 'failed';
      if (normalized.outcome === 'confirmed') {
        status = 'fetched';
      } else if (normalized.outcome === 'pending') {
        this.logger.error(
          `Outcome 'pending' inattendu pour FX (provider=${normalized.providerCode}) ` +
            `— traité comme 'failed' (FX est synchrone)`,
        );
        status = 'failed';
      } else if (normalized.error?.code === 'provider_rejected') {
        status = 'rejected';
      } else {
        status = 'failed';
      }

      // ── 6. Parsing du providerReference si fetched ────────────────
      let rates: FetchedRate[] | undefined;

      if (status === 'fetched') {
        const parsed = parseFxPayload(normalized.providerReference);
        if (parsed === null) {
          // ⚠️ Provider a dit 'confirmed' mais son payload est
          //    malformé — bug d'adaptateur, pas un succès.
          this.logger.error(
            `Provider ${normalized.providerCode} a retourné 'confirmed' ` +
              `mais providerReference invalide ` +
              `(correlation=${normalized.correlationId})`,
          );
          return {
            status: 'failed',
            providerCode: normalized.providerCode,
            error: {
              code: 'invalid_provider_payload',
              message:
                'Le provider a retourné un providerReference malformé ' +
                '(JSON array de FetchedRate attendu)',
            },
            correlationId: normalized.correlationId,
            outcome: normalized.outcome,
          };
        }
        rates = parsed;
      }

      // ── 7. Logs ──────────────────────────────────────────────────
      if (status === 'fetched') {
        this.logger.log(
          `FX fetch OK (date=${targetDate}, provider=${normalized.providerCode}, ` +
            `count=${rates?.length ?? 0}, ` +
            `correlation=${normalized.correlationId})`,
        );
      } else {
        this.logger.warn(
          `FX fetch échoué (date=${targetDate}, status=${status}, ` +
            `code=${normalized.error?.code}, ` +
            `correlation=${normalized.correlationId})`,
        );
      }

      return {
        status,
        rates,
        providerCode: normalized.providerCode,
        error: normalized.error,
        correlationId: normalized.correlationId,
        outcome: normalized.outcome,
      };
    } catch (err) {
      // Bug interne (RouteExecutor ne devrait pas throw, mais on est
      // défensif). Ne PAS laisser remonter — le caller doit avoir un
      // résultat structuré pour décider.
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `FxRatesProviderService: RouteExecutor a throw — ${message}`,
        err instanceof Error ? err.stack : undefined,
      );
      return {
        status: 'failed',
        error: { code: 'executor_threw', message },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Retourne la date du jour au format ISO `YYYY-MM-DD` (UTC).
 *
 * ⚠️ **UTC volontaire** — le worker tourne à 6h UTC, la date cible
 *    est la date UTC du jour. Un run à 6h UTC = date du jour UTC.
 *    Un rejeu manuel à 23h UTC = même date UTC que le run du matin
 *    (ce qui est correct : on ne crée pas de taux "demain" avant
 *    l'heure).
 *
 * @internal
 */
function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Valide le format `YYYY-MM-DD` ET la validité calendaire (pas
 * `2026-02-30`).
 *
 * @internal
 */
function isValidIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime());
}

/**
 * Parse le `providerReference` retourné par `RouteExecutor.execute()`
 * comme un tableau de taux FX. Retourne `null` si :
 *   - la chaîne est vide / absente ;
 *   - le JSON est invalide (pas un tableau) ;
 *   - un élément ne respecte pas le contrat (6 champs string requis).
 *
 * ⚠️ **Aucune validation sémantique** (rate > 0, rateDate valide,
 *    source enum) — c'est le rôle de l'adaptateur (`EcbAdapter`) qui
 *    garantit le contrat. Le repo et la DB ont leurs propres CHECK
 *    en défense en profondeur (SQLSTATE 23514 → 409).
 *
 * @internal
 */
function parseFxPayload(
  providerReference: string | undefined,
): FetchedRate[] | null {
  if (!providerReference) return null;
  try {
    const parsed = JSON.parse(providerReference);
    if (!Array.isArray(parsed)) return null;
    for (const item of parsed) {
      if (
        typeof item !== 'object' ||
        item === null ||
        typeof item.base !== 'string' ||
        typeof item.quote !== 'string' ||
        typeof item.rate !== 'string' ||
        typeof item.rateDate !== 'string' ||
        typeof item.source !== 'string' ||
        typeof item.sourceReference !== 'string'
      ) {
        return null;
      }
    }
    return parsed as FetchedRate[];
  } catch {
    return null;
  }
}

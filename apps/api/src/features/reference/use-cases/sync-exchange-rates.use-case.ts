/**
 * Rôle : Cas d'usage **worker** de synchronisation des taux de change.
 *
 * Récupère les taux via `FxRatesProviderService.fetch()` (system mode,
 * sans gate de souscription) puis les insère en append-only dans
 * `exchange_rates`. Crée automatiquement les devises manquantes (via
 * la fonction SQL `sync_ensure_currency`, `SECURITY DEFINER`, migration
 * `0016`).
 *
 * ⚠️ **Trigger** — `SyncExchangeRatesWorker` (`@Cron 0 6 * * *`).
 *    Aucune exposition HTTP dans ce use-case.
 *
 * ⚠️ **System mode** — l'appel `FxRatesProviderService.fetch()` (qui
 *    délègue à `RouteExecutor.execute()` avec
 *    `skipSubscriptionCheck: true` et `SYSTEM_ORGANIZATION_ID`)
 *    charge TOUTES les routes plateforme
 *    (`integration_routes.organization_id IS NULL`). Le sync alimente
 *    la base POUR TOUTES LES ORGS — ce n'est PAS une opération
 *    payante. L'accès payant se fait à la CONVERSION (voir
 *    `ConvertAmountWithSubscriptionUseCase`).
 *
 * ⚠️ **Service unique `FxRatesProviderService`** — ce use-case ne
 *    touche JAMAIS `RouteExecutor` directement. Le service est la
 *    façade réutilisable (comme `EmailGatewayService` /
 *    `SmsGatewayService`), il encapsule :
 *      - l'appel `RouteExecutor.execute()`,
 *      - la normalisation du résultat (`mapExecuteResult()`),
 *      - le parsing du `providerReference` JSON (`FetchedRate[]`),
 *      - la résolution du mode (system vs org) et du payload.
 *    Le use-case reçoit directement `result.rates: FetchedRate[]` ou
 *    une erreur structurée — plus de `parseFxPayload()`, plus de
 *    `lastProviderCode()`, plus de `SYSTEM_ORGANIZATION_ID` local.
 *
 * ⚠️ **Append-only strict** — `updated` toujours 0 (trigger DB
 *    `exchange_rates_append_only` rejette UPDATE/DELETE).
 *
 * ⚠️ **Idempotence** — `rates.insert()` fait
 *    `INSERT ... ON CONFLICT DO NOTHING RETURNING ...`. Si `null` →
 *    `skipped++`, sinon `inserted++`. Pas de try/catch sur 23505.
 *
 * ⚠️ **0 taux (jour férié ECB)** — un provider peut retourner
 *    `200 OK` avec zéro taux (rare — jours fériés ECB sans
 *    publication). Traité comme `success` (pas d'erreur) mais
 *    **audit avec zéro inséré**. Le worker ne plantera pas, la
 *    prochaine exécution (J+1) reprendra.
 *
 * ⚠️ **Auto-création des devises** — pour chaque paire retournée
 *    (~30 devises pour ECB), on appelle
 *    `sync_ensure_currency(code, name, minor_unit)` (fonction
 *    `SECURITY DEFINER`, migration `0016`). Cette fonction gère
 *    elle-même l'idempotence (`ON CONFLICT DO NOTHING`), insère avec
 *    `is_enabled = false` (l'admin active manuellement), et applique
 *    les gardes (code ISO, `minor_unit` 0–4, `name` non vide).
 *
 *    ⚠️ **Le nom est le NOM HUMAIN** (`'Dollar des États-Unis'`),
 *    **pas le code**. Le mapping `CURRENCY_NAMES` couvre ~70 devises
 *    principales. Pour les devises non mappées → fallback
 *    `'Devise ${code}'` + log WARN (l'admin corrige via UPDATE,
 *    feature V2).
 *
 * ⚠️ **`sync_ensure_currency` — pourquoi une fonction SECURITY
 *    DEFINER ?** — la migration `0011` a fait
 *    `REVOKE INSERT, UPDATE, DELETE ON currencies FROM guc_app`. Le
 *    rôle `guc_app` (utilisé par l'API + worker) n'a donc AUCUN
 *    droit d'écriture direct. La fonction s'exécute avec les
 *    privilèges de son propriétaire (migration user), contourne le
 *    REVOKE pour CETTE opération précise (INSERT only), et reste
 *    inaccessible directement par `guc_app` (GRANT EXECUTE ciblé).
 *
 * ⚠️ **Audit best-effort** — `reference.exchange_rates_synced`.
 *    Échec d'audit = WARN, n'affecte pas le sync.
 *
 * ⚠️ **Aucune exception levée pour les échecs provider** — le
 *    use-case retourne TOUJOURS `SyncExchangeRatesResponse`
 *    (avec `errors[]` peuplé). Seul `XAF` non-activée lève
 *    `InternalServerErrorException` (config error — le worker ne
 *    peut pas opérer sans devise pivot).
 *
 * Dépend de :
 *   - `../exchange-rates/exchange-rates.repository.ts` (`insert`)
 *   - `../currencies/currencies.repository.ts` (`listEnabled`)
 *   - `../exchange-rates/exchange-rates.dto.ts`
 *     (`SyncExchangeRatesDto`, `SyncExchangeRatesResponse`)
 *   - `../../../integrations/fx-rates-provider/fx-rates-provider.service.js`
 *     (`FxRatesProviderService`)
 *   - `../../../integrations/fx-rates-provider/fx-rates-provider.mapper.js`
 *     (`FetchedRate`)
 *   - `../../../database/tenant-context.js`
 *     (`TenantContext`, `TenantContextRunner`)
 *
 * Ressources DB touchées :
 *   - `currencies` (SELECT via `listEnabled` + INSERT via
 *     `sync_ensure_currency`)
 *   - `exchange_rates` (INSERT via `rates.insert`)
 *   - `integration_*` (via `FxRatesProviderService` →
 *     `RouteExecutor`)
 *   - `audit_events` (INSERT best-effort)
 *
 * Migrations d'origine :
 *   - `0004_reference_data` (seed XAF + EUR→XAF fixe)
 *   - `0011_row_level_security` (REVOKE sur currencies)
 *   - `0014_multicurrency` (ajout XOF, EUR, USD)
 *   - `0015_integration_routing`
 *   - `0016_sync_currency_ensure` (fonction SECURITY DEFINER)
 */

import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { TenantContextRunner } from '../../../database/tenant-context.js';
import type { FetchedRate } from '../../../integrations/fx-rates-provider/fx-rates-provider.mapper.js';
import { FxRatesProviderService } from '../../../integrations/fx-rates-provider/fx-rates-provider.service.js';
import { CurrenciesRepository } from '../currencies/currencies.repository.js';
import type {
  SyncExchangeRatesDto,
  SyncExchangeRatesResponse,
} from '../exchange-rates/exchange-rates.dto.js';
import { ExchangeRatesRepository } from '../exchange-rates/exchange-rates.repository.js';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Devise de référence du système — utilisée pour vérifier la
 * configuration (doit être active dans `currencies`) et comme pivot
 * implicite des conversions (voir `ConvertAmountUseCase`).
 *
 * ⚠️ **Non-négociable** — la parité `EUR → XAF = 655.957` est fixée
 *    par la BEAC (traité en `fixed_parity`, jamais écrasée par un
 *    sync). Sans XAF active, aucune conversion multi-devises n'est
 *    possible (le pivot tombe).
 */
const REFERENCE_CURRENCY = 'XAF';

/**
 * Mapping ISO 4217 → nom HUMAIN de la devise. Couvre ~70 devises
 * principales (Afrique, Amériques, Europe, Asie, Moyen-Orient).
 *
 * ⚠️ **Volontairement partiel** — pas les 180+ devises ISO 4217.
 *    Les devises non mappées reçoivent `'Devise ${code}'` + un WARN
 *    (l'admin corrige via UPDATE, feature V2).
 *
 * ⚠️ **Le nom est le NOM HUMAIN** (`'Dollar des États-Unis'`), PAS
 *    le code (`'USD'`). Le nom est affiché dans les dropdowns UI,
 *    les factures PDF, les emails de relance. Un nom en `'Devise
 *    XXX'` est laid mais fonctionnel — pas de crash.
 */
const CURRENCY_NAMES: Readonly<Record<string, string>> = {
  // Afrique de l'Ouest et Centrale
  XAF: 'Franc CFA (BEAC)',
  XOF: 'Franc CFA (BCEAO)',
  NGN: 'Naira nigérian',
  GHS: 'Cedi ghanéen',
  GMD: 'Dalasi gambien',
  GNF: 'Franc guinéen',
  LRD: 'Dollar libérien',
  SLL: 'Leone sierra-léonais',
  CVE: 'Escudo cap-verdien',
  STN: 'Dobra santoméen',
  // Afrique de l'Est
  KES: 'Shilling kényan',
  TZS: 'Shilling tanzanien',
  UGX: 'Shilling ougandais',
  RWF: 'Franc rwandais',
  BIF: 'Franc burundais',
  ETB: 'Birr éthiopien',
  SOS: 'Shilling somalien',
  DJF: 'Franc djiboutien',
  // Afrique australe
  ZAR: 'Rand sud-africain',
  ZMW: 'Kwacha zambien',
  MWK: 'Kwacha malawite',
  BWP: 'Pula botswanais',
  NAD: 'Dollar namibien',
  MZN: 'Metical mozambicain',
  MGA: 'Ariary malgache',
  MUR: 'Roupie mauricienne',
  // Afrique du Nord
  EGP: 'Livre égyptienne',
  LYD: 'Dinar libyen',
  TND: 'Dinar tunisien',
  DZD: 'Dinar algérien',
  MAD: 'Dirham marocain',
  MRU: 'Ouguiya mauritanien',
  // Amériques
  USD: 'Dollar des États-Unis',
  CAD: 'Dollar canadien',
  MXN: 'Peso mexicain',
  BRL: 'Réal brésilien',
  ARS: 'Peso argentin',
  CLP: 'Peso chilien',
  COP: 'Peso colombien',
  PEN: 'Sol péruvien',
  // Europe
  EUR: 'Euro',
  GBP: 'Livre sterling',
  CHF: 'Franc suisse',
  SEK: 'Couronne suédoise',
  NOK: 'Couronne norvégienne',
  DKK: 'Couronne danoise',
  PLN: 'Zloty polonais',
  CZK: 'Couronne tchèque',
  HUF: 'Forint hongrois',
  RON: 'Leu roumain',
  BGN: 'Lev bulgare',
  TRY: 'Livre turque',
  RUB: 'Rouble russe',
  // Asie / Pacifique
  JPY: 'Yen japonais',
  CNY: 'Yuan chinois',
  HKD: 'Dollar de Hong Kong',
  SGD: 'Dollar singapourien',
  KRW: 'Won sud-coréen',
  INR: 'Roupie indienne',
  PKR: 'Roupie pakistanaise',
  BDT: 'Taka bangladais',
  IDR: 'Roupie indonésienne',
  MYR: 'Ringgit malaisien',
  THB: 'Baht thaïlandais',
  VND: 'Dong vietnamien',
  PHP: 'Peso philippin',
  AUD: 'Dollar australien',
  NZD: 'Dollar néo-zélandais',
  // Moyen-Orient
  AED: 'Dirham des Émirats arabes unis',
  SAR: 'Riyal saoudien',
  QAR: 'Riyal qatari',
  KWD: 'Dinar koweïtien',
  BHD: 'Dinar bahreïni',
  OMR: 'Rial omanais',
  JOD: 'Dinar jordanien',
  ILS: 'Shekel israélien',
};

/**
 * Mapping ISO 4217 partiel — devises à décimales non-standard.
 * Pour toute devise absente → `DEFAULT_MINOR_UNIT` (2).
 *
 * ⚠️ **`minor_unit` = nombre de décimales** — utilisé pour stocker
 *    et afficher les montants en unité mineure (`cents` / `centimes`).
 *    Ex. `XAF` = 0 (pas de centimes), `USD` = 2 (cents), `KWD` = 3
 *    (fils). Un montant `123.45 USD` = `12345` en DB.
 */
const MINOR_UNITS_OVERRIDE: Readonly<Record<string, number>> = {
  // 0 décimales
  JPY: 0,
  KRW: 0,
  CLP: 0,
  VND: 0,
  ISK: 0,
  XOF: 0,
  XAF: 0,
  // 3 décimales
  BHD: 3,
  KWD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
  LYD: 3,
};

/**
 * Nombre de décimales par défaut pour les devises absentes de
 * `MINOR_UNITS_OVERRIDE`.
 *
 * ⚠️ **2 est le standard ISO 4217** — environ 150 des 180+ devises
 *    ont 2 décimales. Les exceptions sont documentées dans
 *    `MINOR_UNITS_OVERRIDE`.
 */
const DEFAULT_MINOR_UNIT = 2;

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Erreur de sync pour une paire `(base, quote)` ou pour le provider
 * entier (dans ce cas `pair = '*'`).
 *
 * ⚠️ **Format non-throw** — les erreurs sont accumulées dans
 *    `SyncExchangeRatesResponse.errors[]` et retournées au caller.
 *    Le worker (`SyncExchangeRatesWorker`) décide : log, retry,
 *    alerte ops, ou silence (dépend de la sévérité).
 */
interface SyncError {
  /** Code du provider qui a échoué (`'ecb'`, `'openexchange'`, `'unknown'`). */
  provider: string;
  /** Paire au format `'XXX→YYY'`, ou `'*'` pour un échec global. */
  pair: string;
  /** Message d'erreur (jamais de PII — voir `maskXxx` helpers). */
  message: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class SyncExchangeRatesUseCase {
  /**
   * Logger NestJS scopé — préfixe automatique dans les logs
   * (`[SyncExchangeRatesUseCase]`).
   */
  private readonly logger = new Logger(SyncExchangeRatesUseCase.name);

  constructor(
    /**
     * Repository `exchange_rates` — INSERT append-only idempotent.
     */
    private readonly rates: ExchangeRatesRepository,

    /**
     * Repository `currencies` — SELECT des devises actives (vérif
     * XAF + lecture de config).
     */
    private readonly currencies: CurrenciesRepository,

    /**
     * Façade `fx.rates.fetch` — encapsule `RouteExecutor`, le parsing
     * du `providerReference`, et la normalisation en
     * `FetchedRate[]`. Le use-case ne touche PAS `RouteExecutor`
     * directement.
     */
    private readonly fxService: FxRatesProviderService,

    /**
     * Runner SQL bas-niveau — utilisé UNIQUEMENT pour les opérations
     * qui n'ont pas de repository dédié :
     *   - `sync_ensure_currency(...)` (fonction SECURITY DEFINER) ;
     *   - `INSERT INTO audit_events` (best-effort).
     */
    private readonly runner: TenantContextRunner,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // POINT D'ENTRÉE PUBLIC
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Synchronise les taux de change pour la date `dto.date` (défaut
   * aujourd'hui UTC).
   *
   * **Séquence** :
   *   1. Vérifie XAF activée (throws si config cassée).
   *   2. Appelle `FxRatesProviderService.fetch({ date, providers })`
   *      (system mode).
   *   3. Si fetch échoue → retour `{ inserted: 0, errors: [...] }`
   *      (pas de throw — le worker décide).
   *   4. Si fetch retourne 0 taux (jour férié ECB) → retour
   *      `{ inserted: 0, errors: [...] }` avec warning.
   *   5. `ensureCurrencies()` — crée les devises manquantes via
   *      `sync_ensure_currency()`.
   *   6. INSERT de chaque taux (append-only idempotent).
   *   7. Audit best-effort → retour.
   *
   * @param dto - `{ providers?, date? }`. `providers` est advisory
   *        V1 (voir `FxRatesProviderService.fetch`), `date` défaut
   *        aujourd'hui UTC.
   *
   * @returns `SyncExchangeRatesResponse` — `{ inserted, updated: 0,
   *          skipped, errors }`. `updated` toujours 0 (append-only
   *          strict).
   *
   * @throws `InternalServerErrorException` (500) si XAF n'est pas
   *         activée dans `currencies` (config error — le worker ne
   *         peut pas opérer sans devise pivot).
   */
  async execute(dto: SyncExchangeRatesDto): Promise<SyncExchangeRatesResponse> {
    // ── 0. Résolution de la date cible (UTC, une seule fois) ────────
    //
    // ⚠️ On résout AVANT le fetch pour que l'audit log ait TOUJOURS
    //    une `targetDate` peuplée, même en cas d'échec précoce.
    const targetDate = dto.date ?? todayIso();

    // ── 1. Vérifie que XAF est activée ──────────────────────────────
    const enabledCurrencies = await this.currencies.listEnabled({
      userId: null,
      organizationIds: [],
    });

    if (!enabledCurrencies.some((c) => c.code === REFERENCE_CURRENCY)) {
      // ⚠️ Config error FATALE — le worker ne peut pas convertir
      //    sans devise pivot. On THROW (pas d'audit — la DB est
      //    cassée).
      throw new InternalServerErrorException({
        type: 'https://guc.cm/errors/internal',
        title: 'Configuration invalide',
        status: 500,
        detail:
          `La devise de référence "${REFERENCE_CURRENCY}" n'est pas ` +
          `activée dans currencies. Vérifier le seed 0004_reference_data.sql.`,
        code: 'reference.xaf_not_enabled',
      });
    }

    const errors: SyncError[] = [];

    // ── 2. Fetch via FxRatesProviderService (system mode) ───────────
    //
    // ⚠️ `organizationId` omis → mode système (skipSubscriptionCheck
    //    forcé à `true`, `SYSTEM_ORGANIZATION_ID` utilisé). Le sync
    //    alimente TOUTES les orgs — ce n'est PAS une opération
    //    payante.
    this.logger.log(
      `Sync FX ${targetDate} : appel FxRatesProviderService (providers=` +
        `${dto.providers?.join(',') ?? 'all'}, system mode)`,
    );

    const result = await this.fxService.fetch({
      date: targetDate,
      providers: dto.providers ?? null,
    });

    // ── 3. Échec global (fetch failed / rejected) ───────────────────
    if (result.status !== 'fetched' || !result.rates) {
      const provider = result.providerCode ?? 'unknown';
      const message =
        result.error?.message ?? 'FX fetch failed (unknown error)';

      this.logger.warn(
        `Sync FX ${targetDate} : échec global (status=${result.status}, ` +
          `code=${result.error?.code ?? 'n/a'}, provider=${provider})`,
      );

      await this.auditSync({
        targetDate,
        providers: dto.providers,
        inserted: 0,
        skipped: 0,
        errors: [{ provider, pair: '*', message }],
      });

      return {
        inserted: 0,
        updated: 0,
        skipped: 0,
        errors: [{ provider, pair: '*', message }],
      };
    }

    // ── 4. Cas particulier : 0 taux (jour férié ECB, etc.) ──────────
    //
    // ⚠️ Un provider peut retourner `200 OK` avec zéro taux (rare —
    //    jours fériés ECB sans publication). C'est un "succès vide",
    //    pas une erreur. On log un WARN et on audit `success` avec
    //    `inserted: 0` (le worker ne doit PAS alerter).
    if (result.rates.length === 0) {
      const provider = result.providerCode ?? 'unknown';
      const message = 'Provider returned 0 rates (holiday or empty response)';

      this.logger.warn(
        `Sync FX ${targetDate} : ${message} (provider=${provider})`,
      );

      await this.auditSync({
        targetDate,
        providers: dto.providers,
        inserted: 0,
        skipped: 0,
        errors: [],
      });

      return { inserted: 0, updated: 0, skipped: 0, errors: [] };
    }

    // ── 5. Création automatique des devises manquantes ──────────────
    //
    // ⚠️ SECURITY DEFINER — la fonction `sync_ensure_currency` a été
    //    créée en migration `0016` pour contourner le REVOKE de
    //    `0011` sur `currencies`. Idempotente (`ON CONFLICT DO
    //    NOTHING`).
    await this.ensureCurrencies(result.rates);

    // ── 6. INSERT de chaque taux (append-only idempotent) ───────────
    const provider = result.providerCode ?? 'unknown';
    let inserted = 0;
    let skipped = 0;

    for (const rate of result.rates) {
      try {
        const row = await this.rates.insert({
          baseCurrency: rate.base.toUpperCase(),
          quoteCurrency: rate.quote.toUpperCase(),
          rate: rate.rate,
          rateDate: rate.rateDate,
          source: rate.source,
          sourceReference: rate.sourceReference || `${provider}:auto-sync`,
          recordedBy: null,
        });

        if (row === null) {
          // Doublon idempotent (déjà présent pour cette date + paire +
          // source) → skipped.
          skipped++;
        } else {
          inserted++;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push({
          provider,
          pair: `${rate.base}→${rate.quote}`,
          message,
        });
        this.logger.error(
          `Sync FX ${rate.base}→${rate.quote} ${rate.rateDate} : ${message}`,
        );
      }
    }

    this.logger.log(
      `Sync FX ${targetDate} terminé : inserted=${inserted}, ` +
        `skipped=${skipped}, errors=${errors.length}, ` +
        `provider=${provider}, correlation=${result.correlationId}`,
    );

    // ── 7. Audit best-effort ────────────────────────────────────────
    await this.auditSync({
      targetDate,
      providers: dto.providers,
      inserted,
      skipped,
      errors,
    });

    return { inserted, updated: 0, skipped, errors };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — devises
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée les devises manquantes via la fonction SQL
   * `sync_ensure_currency(code, name, minor_unit)` (migration `0016`,
   * `SECURITY DEFINER`).
   *
   * ⚠️ **Nom HUMAIN, pas le code** — le `name` inséré est le mapping
   *    `CURRENCY_NAMES[code]` (ex. `'Dollar des États-Unis'`). Pour
   *    les codes non mappés, fallback `'Devise ${code}'` + WARN.
   *
   * ⚠️ **`is_enabled = false`** — la fonction SQL insère avec
   *    `is_enabled = false`. L'admin active explicitement avant
   *    usage dans les écritures (évite qu'une devise exotique
   *    apparaisse par erreur dans les dropdowns UI).
   *
   * ⚠️ **Idempotent** — la fonction fait `ON CONFLICT DO NOTHING`.
   *    Un second appel ne fait rien (pas d'erreur, pas de doublon).
   *
   * ⚠️ **Errors par devise** — un échec sur un code (race condition,
   *    contrainte CHECK, code ISO invalide) est loggué en WARN mais
   *    n'interrompt PAS les autres. Les taux seront insérés si la
   *    devise existait déjà (le repo a un FK vers `currencies.code`).
   *
   * ⚠️ **Dédup interne** — on déduplique les codes via un `Set` pour
   *    éviter N appels SQL quand plusieurs paires partagent une
   *    devise (`EUR→USD`, `EUR→GBP` → `EUR` comptée 1×).
   *
   * @param rates Taux parsés (codes ISO 4217 garantis par l'adapter).
   */
  private async ensureCurrencies(rates: readonly FetchedRate[]): Promise<void> {
    // Dédup des codes (base + quote de chaque paire)
    const codes = new Set<string>();
    for (const r of rates) {
      const base = r.base.trim().toUpperCase();
      const quote = r.quote.trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(base)) codes.add(base);
      if (/^[A-Z]{3}$/.test(quote)) codes.add(quote);
    }

    for (const code of codes) {
      try {
        const name = CURRENCY_NAMES[code];
        if (!name) {
          this.logger.warn(
            `Devise inconnue du mapping CURRENCY_NAMES : ${code} — ` +
              `fallback name="Devise ${code}"`,
          );
        }
        const effectiveName = name ?? `Devise ${code}`;
        const minorUnit = MINOR_UNITS_OVERRIDE[code] ?? DEFAULT_MINOR_UNIT;

        await this.runner.run(
          { userId: null, organizationIds: [] },
          async (q) => {
            // La fonction gère elle-même l'idempotence et les gardes.
            await q.query(`SELECT sync_ensure_currency($1, $2, $3)`, [
              code,
              effectiveName,
              minorUnit,
            ]);
          },
        );
      } catch (err) {
        this.logger.warn(
          `ensureCurrencies(${code}) échoué : ${(err as Error).message}`,
        );
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — audit
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Audit best-effort — action `reference.exchange_rates_synced`.
   *
   * ⚠️ **Best-effort strict** — un échec d'INSERT dans `audit_events`
   *    est loggué en WARN mais n'affecte PAS le résultat du sync
   *    (le worker continue, l'INSERT `exchange_rates` a déjà eu
   *    lieu). L'audit manquant est un trou dans la traçabilité, pas
   *    une corruption de données.
   *
   * ⚠️ **`outcome`** — `'success'` si zéro erreur, `'failure'`
   *    sinon. Un sync partiel (certaines paires insérées, d'autres
   *    en erreur) est classé `'failure'` — l'admin doit investiguer
   *    les `errors[]` dans `metadata`.
   *
   * ⚠️ **`actor_type = 'system'`** — pas de session user (worker
   *    cron). `actor_user_id = NULL`.
   *
   * @param input.targetDate Date cible du sync (`YYYY-MM-DD`).
   * @param input.providers  Providers demandés (advisory V1).
   * @param input.inserted   Nombre de taux insérés.
   * @param input.skipped    Nombre de taux déjà présents (doublons).
   * @param input.errors     Liste des erreurs (par paire ou globale).
   */
  private async auditSync(input: {
    targetDate: string;
    providers: string[] | undefined;
    inserted: number;
    skipped: number;
    errors: readonly SyncError[];
  }): Promise<void> {
    try {
      await this.runner.run(
        { userId: null, organizationIds: [] },
        async (q) => {
          await q.query(
            `INSERT INTO audit_events
               (actor_type, actor_user_id, organization_id, action,
                object_type, object_id, outcome, reason, correlation_id,
                ip_address, metadata)
             VALUES
               ('system', NULL, NULL, 'reference.exchange_rates_synced',
                NULL, NULL, $1::audit_outcome, $2, NULL, NULL, $3::jsonb)`,
            [
              input.errors.length === 0 ? 'success' : 'failure',
              `Synced ${input.inserted} rates for ${input.targetDate}`,
              JSON.stringify({
                targetDate: input.targetDate,
                providers: input.providers ?? null,
                inserted: input.inserted,
                skipped: input.skipped,
                errors: input.errors,
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit reference.exchange_rates_synced ignoré : ` +
          `${(err as Error).message}`,
      );
    }
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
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
 * ⚠️ **Pas d'import depuis `FxRatesProviderService`** — le service
 *    résout SA PROPRE date par défaut, mais le use-case a besoin de
 *    la connaître EXPLICITEMENT pour l'audit log (même en cas
 *    d'échec précoce). Garder le helper local évite un couplage.
 *
 * @internal
 */
function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

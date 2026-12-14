/**
 * Rôle : Cas d'usage unique de conversion de montant entre deux devises.
 * **Fusionne** l'ancien `ConvertAmountUseCase` (algorithme 3 niveaux) et
 * l'ancien `ConvertAmountWithSubscriptionUseCase` (gate de souscription).
 *
 * ⚠️ **Algorithme en 4 niveaux** :
 *   1. **Same-currency** — `from === to` → retourne `amount` inchangé
 *      (`rate='1'`, `rateSource=null`, `isFixed=true`). **Gratuit**
 *      (aucune valeur ajoutée, pas de gate).
 *   2. **Taux direct** — `findByCurrencyPairAndDate(from, to, date)`.
 *      Si trouvé, multiplication directe.
 *   3. **Pivot EUR** — si `(from, to)` absent ET ni `from` ni `to` n'est
 *      EUR, cherche `(from, EUR)` + `(EUR, to)`, multiplie les deux.
 *      `rateSource = 'provider'` (synthétique — deux taux combinés).
 *   4. **Échec** — **404** `exchange_rates.not_found`.
 *
 * ⚠️ **Politique de facturation** (appliquée **après** conversion, avant
 *    retour) :
 *    - `rateSource === 'fixed_parity'` (ex. EUR→XAF = 655.957) →
 *      **GRATUIT** — parité officielle publique.
 *    - `rateSource === null` (same-currency) → **GRATUIT**.
 *    - `rateSource ∈ {'central_bank', 'provider', 'manual'}` →
 *      **PAYANT** — nécessite une souscription active dont
 *      `included_capabilities` inclut `'fx.rates.fetch'`.
 *
 * ⚠️ **Fail-fast** — le gate est invoqué **avant** le calcul du montant
 *    converti (mais **après** la résolution du taux). Si rejet :
 *    - `ctx.organizationId === null` → 500
 *      `reference.organization_context_missing` (bug de câblage)
 *    - aucune souscription active ne couvre `fx.rates.fetch` → 403
 *      `reference.fx_subscription_required`
 *
 * ⚠️ **Appelants** : ce use case est utilisé **à la fois** par
 *    `ExchangeRatesController.convert()` (HTTP) **et** par les use-cases
 *    internes (`RecordEntryUseCase`, `CorrectEntryUseCase`, futurs
 *    `CreateInvoiceUseCase`). Le gate s'applique aux deux — un utilisateur
 *    sans souscription FX ne peut pas saisir d'écriture dans une devise
 *    non-fixe (USD, GBP, etc.) mais peut saisir en EUR (fixed_parity).
 *
 * ⚠️ **`getActiveSubscriptions` réutilisé** — pas de SELECT custom dans
 *    ce use case. On utilise la méthode publique de `RouteExecutor`
 *    (déjà testée, déjà mockable). Une seule requête SQL (JOIN
 *    `integration_subscriptions` + `integration_plans`).
 *
 * ⚠️ **`providerReference` / `rateSource` en mode pivot** — toujours
 *    `'provider'` (deux taux combinés, aucun ne décrit précisément le
 *    résultat). Même si les DEUX legs sont `fixed_parity`, le résultat
 *    composite reste `'provider'` (décision conservatrice — le pivot
 *    reste gated).
 *
 * ⚠️ **Précision numérique** — `Number()` (IEEE 754). Montants
 *    `NUMERIC(18,2)`, taux `NUMERIC(20,10)`. Perte au-delà de 2^53
 *    unités minimales (non critique pour XAF réaliste). Migrer vers
 *    `decimal.js` si besoin.
 *
 * ⚠️ **Arrondi `Math.round`** — biais positif sur les .5. Pour un usage
 *    strictement financier, migrer vers `ROUND_HALF_EVEN`.
 *
 * ⚠️ **Date par défaut** — `todayIso()` (UTC) si `dto.date` absent. Le
 *    repo cherche le taux le plus récent ≤ date (fallback « dernier taux
 *    connu »).
 *
 * Dépend de :
 *   - `../exchange-rates/exchange-rates.repository.ts` (`findByCurrencyPairAndDate`)
 *   - `../currencies/currencies.repository.ts` (`findByCode` — `minorUnit`)
 *   - `../../../integrations/route-executor.ts` (`getActiveSubscriptions`)
 *   - `../exchange-rates/exchange-rates.dto.ts` (`ConvertAmountDto`,
 *     `ConvertAmountResponse`, `ExchangeRateSource`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées :
 *   - `currencies` (SELECT — 1 ou 2 lookups)
 *   - `exchange_rates` (SELECT — 1 à 3 lookups)
 *   - `integration_subscriptions` + `integration_plans` (SELECT — 1
 *     lookup si gate)
 *
 * Migrations d'origine :
 *   - `0004_reference_data` (seed EUR→XAF)
 *   - `0011_row_level_security`
 *   - `0014_multicurrency` (XOF, EUR, USD)
 *   - `0023_integration_addons` (gate de souscription)
 */

import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RouteExecutor } from '../../../integrations/route-executor';
import { CurrenciesRepository } from '../currencies/currencies.repository';
import type {
  ConvertAmountDto,
  ConvertAmountResponse,
  ExchangeRateSource,
} from '../exchange-rates/exchange-rates.dto';
import { ExchangeRatesRepository } from '../exchange-rates/exchange-rates.repository';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Devise pivot pour le calcul en 2 sauts. L'EUR est la seule devise
 * internationalement liquide dans le contexte CEMAC (parité fixe
 * EUR↔XAF seedée). Le pivot ne sert JAMAIS si `from` ou `to` est déjà
 * EUR (le direct aurait forcément matché, donc l'absence signifie
 * qu'aucun taux EUR→X n'existe du tout).
 */
const PIVOT_CURRENCY = 'EUR';

/**
 * Capacité dont la présence dans `included_capabilities` d'au moins
 * une souscription active autorise l'accès aux taux non-fixes.
 */
const FX_RATES_FETCH_CAPABILITY = 'fx.rates.fetch';

// ══════════════════════════════════════════════════════════════════════════════
// FONCTION PURE — TESTABLE ISOLÉMENT
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Convertit un montant via un taux, avec arrondi selon `minorUnit`.
 *
 * **Fonction pure** — exportée séparément pour testabilité unitaire
 * (indépendante du use-case, du repo, du contexte Nest).
 *
 * ⚠️ **Précision** : `Number()` (IEEE 754 double). Perte au-delà de
 *    2^53 unités minimales (≈ 9e15 centimes). Migration `decimal.js`
 *    pour usage haute précision (hors périmètre Vague 4).
 *
 * ⚠️ **Arrondi** : `Math.round` (arrondi au plus proche). Migrer vers
 *    `ROUND_HALF_EVEN` (banker's rounding) pour un usage strictement
 *    financier.
 *
 * @param amount     Montant en `string` (NUMERIC(18,2) sérialisé)
 * @param rate       Taux en `string` (NUMERIC(20,10) sérialisé)
 * @param minorUnit  Nombre de décimales de la devise cible (0 pour XAF, 2 pour EUR)
 * @returns Montant converti, arrondi, sérialisé en `string` avec
 *          exactement `minorUnit` décimales
 *
 * @example
 * convertWithRate('100', '655.9570000000', 0) // → '65596'  (XAF, entier)
 * convertWithRate('100', '0.9200000000', 2)   // → '92.00'  (EUR, centimes)
 * convertWithRate('100', '1', 2)              // → '100.00' (same-currency)
 */
export function convertWithRate(
  amount: string,
  rate: string,
  minorUnit: number,
): string {
  const product = Number(amount) * Number(rate);
  const multiplier = Math.pow(10, minorUnit);
  const rounded = Math.round(product * multiplier) / multiplier;
  return rounded.toFixed(minorUnit);
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class ConvertAmountUseCase {
  private readonly logger = new Logger(ConvertAmountUseCase.name);

  constructor(
    private readonly rates: ExchangeRatesRepository,
    private readonly currencies: CurrenciesRepository,
    private readonly routeExecutor: RouteExecutor,
  ) {}

  /**
   * Convertit `dto.amount` de `dto.from` vers `dto.to` à la date
   * `dto.date` (défaut aujourd'hui), avec gate de souscription si le
   * taux n'est pas une parité fixe.
   *
   * @param ctx Contexte tenant (`organizationId` requis pour le gate
   *            sur taux non-fixes)
   * @param dto `{ from, to, amount, date? }` — validé par
   *            `ConvertAmountSchema` au controller
   * @returns `{ amount, from, to, rate, rateDate, converted, rateSource, isFixed }`
   *
   * @throws NotFoundException (404) `currencies.not_found` si l'une
   *         des deux devises n'existe pas
   * @throws NotFoundException (404) `exchange_rates.not_found` si aucun
   *         taux n'existe (ni direct, ni via pivot)
   * @throws InternalServerErrorException (500)
   *         `reference.organization_context_missing` si `ctx.organizationId`
   *         absent ET que le taux n'est pas `fixed_parity` (bug de câblage)
   * @throws ForbiddenException (403) `reference.fx_subscription_required`
   *         si le taux n'est pas `fixed_parity` et qu'aucune souscription
   *         active ne couvre `fx.rates.fetch`
   */
  async execute(
    ctx: RequestContext,
    dto: ConvertAmountDto,
  ): Promise<ConvertAmountResponse> {
    // ── 1. Same-currency short-circuit ────────────────────────────────
    //    Aucune DB lookup de taux nécessaire, aucune valeur ajoutée
    //    commerciale → jamais de gate.
    if (dto.from === dto.to) {
      const currency = await this.currencies.findByCode(ctx, dto.from);
      if (!currency) {
        throw new NotFoundException({
          type: 'https://guc.cm/errors/not-found',
          title: 'Devise introuvable',
          status: 404,
          detail: `La devise "${dto.from}" n'existe pas.`,
          code: 'currencies.not_found',
        });
      }
      return {
        amount: dto.amount,
        from: dto.from,
        to: dto.to,
        rate: '1',
        rateDate: dto.date ?? todayIso(),
        converted: convertWithRate(String(dto.amount), '1', currency.minorUnit),
        rateSource: null,
        isFixed: true,
      };
    }

    // ── 2. Validation des deux devises ────────────────────────────────
    const [fromCur, toCur] = await Promise.all([
      this.currencies.findByCode(ctx, dto.from),
      this.currencies.findByCode(ctx, dto.to),
    ]);
    if (!fromCur) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Devise source introuvable',
        status: 404,
        detail: `La devise source "${dto.from}" n'existe pas.`,
        code: 'currencies.not_found',
      });
    }
    if (!toCur) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Devise cible introuvable',
        status: 404,
        detail: `La devise cible "${dto.to}" n'existe pas.`,
        code: 'currencies.not_found',
      });
    }

    // ── 3. Date cible ─────────────────────────────────────────────────
    const targetDate = dto.date ?? todayIso();

    // ── 4. Tentative directe ──────────────────────────────────────────
    const direct = await this.rates.findByCurrencyPairAndDate(
      ctx,
      dto.from,
      dto.to,
      targetDate,
    );

    if (direct) {
      // Gate AVANT le calcul (fail-fast). Si le taux est fixed_parity ou
      // same-currency, `enforceSubscriptionGate` return early (gratuit).
      await this.enforceSubscriptionGate(ctx, direct.source);

      const converted = convertWithRate(
        String(dto.amount),
        direct.rate,
        toCur.minorUnit,
      );
      this.logger.log(
        `Conversion directe ${dto.from}→${dto.to} : ` +
          `${dto.amount} × ${direct.rate} = ${converted} ` +
          `(${targetDate}, source=${direct.source})`,
      );
      return {
        amount: dto.amount,
        from: dto.from,
        to: dto.to,
        rate: direct.rate,
        rateDate: direct.rateDate,
        converted,
        rateSource: direct.source,
        isFixed: direct.isFixed,
      };
    }

    // ── 5. Pivot EUR ──────────────────────────────────────────────────
    //    Refus si l'une des devises EST déjà EUR — le direct aurait
    //    forcément matché, donc l'absence signifie qu'aucun taux EUR→X
    //    n'existe du tout.
    if (dto.from === PIVOT_CURRENCY || dto.to === PIVOT_CURRENCY) {
      throw this.rateNotFound(dto.from, dto.to, targetDate);
    }

    const [fromToPivot, pivotToTo] = await Promise.all([
      this.rates.findByCurrencyPairAndDate(
        ctx,
        dto.from,
        PIVOT_CURRENCY,
        targetDate,
      ),
      this.rates.findByCurrencyPairAndDate(
        ctx,
        PIVOT_CURRENCY,
        dto.to,
        targetDate,
      ),
    ]);

    if (!fromToPivot || !pivotToTo) {
      const missing: string[] = [];
      if (!fromToPivot) missing.push(`${dto.from}→${PIVOT_CURRENCY}`);
      if (!pivotToTo) missing.push(`${PIVOT_CURRENCY}→${dto.to}`);
      this.logger.warn(
        `Conversion ${dto.from}→${dto.to} impossible : taux direct ` +
          `absent + pivot incomplet (manquant: ${missing.join(', ')})`,
      );
      throw this.rateNotFound(dto.from, dto.to, targetDate);
    }

    // Gate AVANT le calcul (fail-fast). Pivot → rateSource synthétique
    // 'provider' → toujours gated (deux taux combinés = valeur ajoutée).
    await this.enforceSubscriptionGate(ctx, 'provider');

    // Multiplication des deux taux. On conserve 10 décimales (même
    // précision que NUMERIC(20,10)).
    const compositeRate = (
      Number(fromToPivot.rate) * Number(pivotToTo.rate)
    ).toFixed(10);

    // Date effective = la plus restrictive (la plus ancienne). Un leg
    // peut être plus récent, mais la conversion composite n'est valide
    // qu'à la date du plus ancien.
    const effectiveDate =
      fromToPivot.rateDate < pivotToTo.rateDate
        ? fromToPivot.rateDate
        : pivotToTo.rateDate;

    const converted = convertWithRate(
      String(dto.amount),
      compositeRate,
      toCur.minorUnit,
    );

    this.logger.log(
      `Conversion pivot ${dto.from}→${PIVOT_CURRENCY}→${dto.to} : ` +
        `${dto.amount} × ${fromToPivot.rate} × ${pivotToTo.rate} = ` +
        `${converted} (${effectiveDate}, source=provider synthétique)`,
    );

    return {
      amount: dto.amount,
      from: dto.from,
      to: dto.to,
      rate: compositeRate,
      rateDate: effectiveDate,
      converted,
      // Source synthétique — deux taux combinés, aucun ne décrit
      // précisément le résultat. Conservateur : 'provider'.
      rateSource: 'provider' as ExchangeRateSource,
      // isFixed = true seulement si les DEUX jambes sont fixed_parity.
      // (Une seule ne suffit pas — le résultat composite reste gated.)
      isFixed: fromToPivot.isFixed && pivotToTo.isFixed,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — gate de souscription
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Applique le gate de souscription FX.
   *
   * **Cas gratuits** (retour immédiat, aucun appel DB) :
   *   - `rateSource === null` (same-currency — pas de taux utilisé)
   *   - `rateSource === 'fixed_parity'` (parité officielle publique)
   *
   * **Cas payants** (`central_bank`, `provider`, `manual`) :
   *   - `ctx.organizationId === null` → 500 (bug de câblage — `SessionGuard`
   *     manquant)
   *   - Aucune souscription active ne couvre `fx.rates.fetch` → 403
   *
   * @param ctx        Contexte requête
   * @param rateSource Source du taux utilisé (propagée du repo)
   *
   * @throws InternalServerErrorException (500)
   *         `reference.organization_context_missing` si `ctx.organizationId`
   *         absent ET que le taux est payant
   * @throws ForbiddenException (403) `reference.fx_subscription_required`
   *         si le taux est payant et qu'aucune souscription active ne
   *         couvre `fx.rates.fetch`
   */
  private async enforceSubscriptionGate(
    ctx: RequestContext,
    rateSource: ExchangeRateSource | null,
  ): Promise<void> {
    // ── Gratuit : same-currency ou fixed_parity ──────────────────────
    if (rateSource === null || rateSource === 'fixed_parity') {
      return;
    }

    // ── Payant : gate ─────────────────────────────────────────────────
    if (!ctx.organizationId) {
      throw new InternalServerErrorException({
        type: 'https://guc.cm/errors/internal',
        title: 'Contexte organisation manquant',
        status: 500,
        detail:
          'La conversion avec gate de souscription nécessite une session ' +
          'avec une organisation active (bug de câblage : SessionGuard ?).',
        code: 'reference.organization_context_missing',
      });
    }

    const subscriptions = await this.routeExecutor.getActiveSubscriptions(
      ctx.organizationId,
    );

    const hasCapability = subscriptions.some((s) =>
      s.included_capabilities.includes(FX_RATES_FETCH_CAPABILITY),
    );

    if (!hasCapability) {
      this.logger.warn(
        `Conversion refusée (gate FX) — org=${ctx.organizationId}, ` +
          `rateSource=${rateSource}`,
      );
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/forbidden',
        title: 'Souscription FX requise',
        status: 403,
        detail:
          `L’accès aux conversions de taux de change non-fixes ` +
          `(rateSource = "${rateSource}") nécessite une ` +
          `souscription active à un plan dont les capacités incluent ` +
          `"${FX_RATES_FETCH_CAPABILITY}". ` +
          `Les conversions à parité fixe (ex. EUR→XAF) restent gratuites.`,
        code: 'reference.fx_subscription_required',
      });
    }

    this.logger.debug(
      `Conversion autorisée (souscription FX) — org=${ctx.organizationId}, ` +
        `rateSource=${rateSource}`,
    );
  }

  /**
   * Construit l'exception 404 standardisée pour un taux introuvable.
   * Centralisé pour ne pas dupliquer le format ProblemDetails.
   */
  private rateNotFound(
    from: string,
    to: string,
    date: string,
  ): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Taux de change introuvable',
      status: 404,
      detail:
        `Aucun taux de change trouvé pour ${from} → ${to} à la date ${date} ` +
        `(ni direct, ni via pivot EUR). Un administrateur plateforme doit ` +
        `insérer un taux via le worker de synchronisation ou manuellement.`,
      code: 'exchange_rates.not_found',
    });
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Retourne la date du jour au format ISO (YYYY-MM-DD, UTC). */
function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

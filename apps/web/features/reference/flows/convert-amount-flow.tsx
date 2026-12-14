'use client';

/**
 * @module reference/flows/convert-amount-flow
 *
 * @description **Flow de conversion monétaire** — composant
 * auto-suffisant qui encapsule un convertisseur de devises complet.
 *
 * **Structure visuelle** (toggle date + 2 cards top + 2 cards bottom) :
 *
 *   ```
 *   [🎚️ Date spécifique]  [date picker si activé]
 *   ┌──────────────────┬───┬─────────────────────┐
 *   │ SOURCE           │ ⇄ │ CIBLE               │
 *   │ [___1000___][XAF]    │ [___0.65___][EUR]   │
 *   └──────────────────┴───┴─────────────────────┘
 *   ┌───────────────────┬────────────────────────┐
 *   │ Taux · source     │ Date du taux           │
 *   │ 0.00152425 · BEAC │ 15 jan 2025            │
 *   └───────────────────┴────────────────────────┘
 *   [Convertir] [Effacer]
 *   ```
 *
 * **Paires disponibles — prop `availablePairs`** — L'API `/convert`
 * renvoie 404 si aucun taux n'existe pour la paire. Pour éviter ce
 * cas d'erreur et offrir une UX propre, le flow accepte une prop
 * **optionnelle** `availablePairs` :
 *
 *   - **`undefined`** — comportement legacy : TOUTES les devises sont
 *     proposées dans les deux selects. Si l'utilisateur choisit une
 *     paire sans taux, le backend renvoie 404 → message d'erreur.
 *
 *   - **`[]` (vide)** — aucune conversion n'est configurée dans le
 *     système. La bannière "Aucune conversion configurée" s'affiche,
 *     les selects et le bouton submit sont désactivés.
 *
 *   - **Tableau non-vide** — le flow filtre intelligemment :
 *     - le select **source** ne montre QUE les devises avec au moins
 *       une paire vers la cible courante ;
 *     - le select **cible** ne montre QUE les devises avec au moins
 *       une paire depuis la source courante ;
 *     - si l'utilisateur change la source et que la cible n'a plus
 *       de paire valide, la cible est **auto-corrigée** vers la
 *       première paire disponible ;
 *     - idem dans l'autre sens ;
 *     - si aucune paire n'existe pour la sélection courante, un
 *       message clair s'affiche et le submit est désactivé.
 *
 * **Auto-correction initiale** — au premier rendu avec
 * `availablePairs`, si la paire `defaultFrom` / `defaultTo` n'existe
 * pas, le flow sélectionne automatiquement la première paire valide
 * `(base, quote)` trouvée dans `availablePairs`. Aucune interaction
 * utilisateur requise.
 *
 * **Date — toggle obligatoire, jamais par défaut** — l'utilisateur
 * peut activer une date spécifique via le composant partagé
 * `<BooleanSetting>`.
 * Si désactivé : **aucune date n'est envoyée** → le backend prend le
 * taux le plus récent disponible. Si activé : un `<Input type="date" />`
 * apparaît avec `AnimatePresence` pour un effet fluide.
 *
 * **Selects shadcn** — `<Select>` / `<SelectTrigger>` /
 * `<SelectContent>` / `<SelectItem>` avec style compact + underline
 * (`border-0 border-b-2`, transparent). Le trigger affiche le **code
 * de devise** (compact), le dropdown affiche **code + nom** de chaque
 * devise.
 *
 * **Inputs underline** — tous les champs numériques/textes utilisent
 * un `<Input>` avec :
 *   - `border-0 border-b-2 border-border` ;
 *   - `rounded-none bg-transparent` ;
 *   - `font-mono tabular-nums` pour l'alignement décimal ;
 *   - `focus-visible:ring-0 focus-visible:border-primary`.
 *
 * **Validation locale** (avant l'appel API) :
 *   1. `availablePairs` défini ET paire courante absente → bloqué ;
 *   2. `from === to` → bloqué ;
 *   3. `amount` numérique décimal positif → bloqué sinon ;
 *   4. `currencies.length >= 2` → bloqué sinon.
 *
 * **États** :
 *   - `idle` — formulaire affiché, pas de résultat.
 *   - `pending` — bouton `Convertir` avec `Loading03Icon` animé.
 *   - `success` — cards `Taux` et `Date` apparaissent.
 *   - `error` — bannière rouge (API ou locale).
 *   - `noPair` — bannière ambre "Aucune conversion disponible pour
 *     cette paire" + submit désactivé.
 *   - `noPairsConfigured` — bannière ambre "Aucune conversion
 *     configurée" + tous contrôles désactivés.
 *
 * ⚠️ **`formatConvertedAmount`** (helper de `@/lib/format/money`) —
 *    gère les décimales par devise (XAF → 0, EUR → 2) et la locale
 *    courante.
 *
 * ⚠️ **Swap** — bouton `size-8` entre les deux cards top. Échange
 *    `from` ↔ `to`. Si la paire inversée n'existe pas, `noPair` est
 *    activé et le message s'affiche — l'utilisateur peut alors choisir
 *    une autre paire. **Pas d'auto-correction sur swap** (action
 *    explicite de l'utilisateur, ne pas le surprendre).
 *
 * ⚠️ **Reset** — bouton `ghost` visible dès qu'un résultat OU une
 *    erreur locale existe. Vide le résultat + l'erreur locale et
 *    `convert.reset()`.
 *
 * ⚠️ **i18n — `admin.reference.exchangeRates.convert.*`** — clés
 *    utilisées :
 *      - `from`, `to`, `amount`, `swap`, `submit`, `converting`, `reset`
 *      - `useSpecificDate`, `date` (aria-label)
 *      - `result.{rate,rateDate,converted,source,fixedParity,automated}`
 *      - `errors.{sameCurrency,invalidAmount,noCurrencies,fxRequired,noRate}`
 *      - `apiErrors.{serviceUnavailable,unexpectedError}`
 *      - **`errors.noPairAvailable`** (**nouvelle**)
 *      - **`errors.noPairsConfigured`** (**nouvelle**)
 *
 * Dépend de :
 *   - **react** : `useCallback`, `useEffect`, `useMemo`, `useState`
 *   - **framer-motion** : `AnimatePresence`, `motion`
 *   - **next-intl** : `useLocale`, `useTranslations`
 *   - **@hugeicons/core-free-icons** : `ArrowLeftRightIcon`,
 *     `InformationCircleIcon`, `Loading03Icon`
 *   - **@hugeicons/react** : `HugeiconsIcon`
 *   - **@workspace/contracts** : `ConvertAmountResponse`,
 *     `CurrencyResponse`
 *   - **@workspace/ui/components/button** : `Button`
 *   - **@workspace/ui/components/input** : `Input`
 *   - **@workspace/ui/components/select** : `Select`, `SelectContent`,
 *     `SelectItem`, `SelectTrigger`, `SelectValue`
 *   - **@workspace/ui/lib/utils** : `cn`
 *   - **@/components/common/date-display** : `DateDisplay`
 *   - **@/features/reference/hooks** : `useConvertAmount`
 *   - **@/lib/api/errors** : `getErrorMessage`, `toApiError`
 *   - **@/lib/format/money** : `formatConvertedAmount`
 *   - **@/lib/constants/config** : `CurrencyCode` (type)
 *   - **@/i18n/routing** : `Locale` (type)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/reference/exchange-rates/page.tsx`
 *   - Tout dialog/sheet/page nécessitant une conversion rapide.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';

import {
  ArrowLeftRightIcon,
  InformationCircleIcon,
  Loading03Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { ConvertAmountResponse, CurrencyResponse } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { cn } from '@workspace/ui/lib/utils';

import { BooleanSetting } from '@/components/form/boolean-setting';
import { DateDisplay } from '@/components/common/date-display';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { useConvertAmount, useExchangeRatePairs } from '@/features/reference/hooks';
import { getErrorMessage, getHttpErrorMessageKey, toApiError } from '@/lib/api/errors';
import type { CurrencyCode } from '@/lib/constants/config';
import { formatConvertedAmount } from '@/lib/format/money';
import type { Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Paire de devises disposant d'un taux dans le référentiel.
 * `base` = devise source, `quote` = devise cible.
 */
export interface AvailableCurrencyPair {
  /** Code ISO 4217 de la devise source. */
  base: string;
  /** Code ISO 4217 de la devise cible. */
  quote: string;
}

/**
 * Props du flow `<ConvertAmountFlow>`.
 */
export interface ConvertAmountFlowProps {
  /**
   * Devises activées (`useEnabledCurrencies()` côté parent).
   * Sert de pool pour les selects, AVANT filtrage par paires
   * disponibles.
   */
  currencies: CurrencyResponse[];

  /**
   * Paires de devises disposant d'un taux dans le référentiel.
   *
   * ⚠️ **Trois comportements** :
   *    - `undefined` — fallback legacy : toutes les `currencies` sont
   *      proposées dans les deux selects. Le backend valide la paire
   *      (404 si absente).
   *    - `[]` — aucune conversion configurée. Bannière explicite +
   *      contrôles désactivés.
   *    - Tableau non-vide — filtrage intelligent des deux selects +
   *      auto-correction à chaque changement.
   *
   * Typiquement dérivé des `exchange_rates` par le parent :
   *   ```ts
   *   const pairs = rates
   *     .filter(r => r.source !== 'manual') // ignorer les overrides manuels
   *     .map(r => ({ base: r.baseCurrency, quote: r.quoteCurrency }));
   *   ```
   */
  availablePairs?: ReadonlyArray<AvailableCurrencyPair>;

  /** Devise source initiale. Défaut : `XAF`. */
  defaultFrom?: CurrencyCode;

  /** Devise cible initiale. Défaut : `EUR`. */
  defaultTo?: CurrencyCode;

  /** Montant initial. Défaut : `'1'`. */
  defaultAmount?: string;

  /** Callback succès — reçoit la réponse complète. */
  onSuccess?: (result: ConvertAmountResponse) => void;

  /** Callback erreur API. */
  onError?: (error: ReturnType<typeof toApiError>) => void;

  /** Classes additionnelles sur le formulaire racine. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

export function ConvertAmountFlow({
  currencies,
  availablePairs: suppliedPairs,
  defaultFrom = 'XAF',
  defaultTo = 'EUR',
  defaultAmount = '1',
  onSuccess,
  onError,
  className,
}: ConvertAmountFlowProps) {
  const t = useTranslations('admin.reference.exchangeRates.convert');
  const tSources = useTranslations('admin.reference.exchangeRates.sources');
  const apiErrorsT = useTranslations('apiErrors');
  const locale = useLocale() as Locale;

  // ── État formulaire ────────────────────────────────────────────────
  const [from, setFrom] = useState<string>(defaultFrom);
  const [to, setTo] = useState<string>(defaultTo);
  const [amount, setAmount] = useState(defaultAmount);
  const [useSpecificDate, setUseSpecificDate] = useState(false);
  const [specificDate, setSpecificDate] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [result, setResult] = useState<ConvertAmountResponse | null>(null);
  const pairsQuery = useExchangeRatePairs(
    useSpecificDate && specificDate ? { date: specificDate } : {},
    { enabled: suppliedPairs === undefined },
  );
  const pairsLoading = suppliedPairs === undefined && pairsQuery.isPending;
  const pairsError = suppliedPairs === undefined ? pairsQuery.error : null;
  const availablePairs = useMemo(
    () => suppliedPairs ?? pairsQuery.data ?? (pairsLoading || pairsError ? [] : undefined),
    [suppliedPairs, pairsQuery.data, pairsLoading, pairsError],
  );

  // ── Index des paires disponibles ──────────────────────────────────
  // Deux maps symétriques pour filtrer rapidement dans chaque sens.
  const pairsByBase = useMemo<Map<string, Set<string>> | null>(() => {
    if (availablePairs === undefined) return null;
    const map = new Map<string, Set<string>>();
    for (const { base, quote } of availablePairs) {
      if (!map.has(base)) map.set(base, new Set());
      map.get(base)!.add(quote);
    }
    return map;
  }, [availablePairs]);

  const pairsByQuote = useMemo<Map<string, Set<string>> | null>(() => {
    if (availablePairs === undefined) return null;
    const map = new Map<string, Set<string>>();
    for (const { base, quote } of availablePairs) {
      if (!map.has(quote)) map.set(quote, new Set());
      map.get(quote)!.add(base);
    }
    return map;
  }, [availablePairs]);

  // ── Listes filtrées pour chaque select ────────────────────────────
  /**
   * Cibles valides pour la source courante.
   * `undefined` → pas de filtrage (fallback legacy).
   * `[]`      → aucune paire disponible pour `from`.
   */
  const availableTargets = useMemo<CurrencyResponse[]>(() => {
    if (!pairsByBase) return currencies;
    const validQuotes = pairsByBase.get(from);
    if (!validQuotes) return [];
    return currencies.filter((c) => validQuotes.has(c.code));
  }, [currencies, pairsByBase, from]);

  /**
   * Sources valides pour la cible courante.
   * (Sert à filtrer le select source quand l'utilisateur change la cible.)
   */
  const availableSources = useMemo<CurrencyResponse[]>(() => {
    if (!pairsByQuote) return currencies;
    const validBases = pairsByQuote.get(to);
    if (!validBases) return [];
    return currencies.filter((c) => validBases.has(c.code));
  }, [currencies, pairsByQuote, to]);

  // ── États dérivés pour l'UI ───────────────────────────────────────
  /**
   * `true` si `availablePairs` est explicitement un tableau vide
   * (aucune conversion configurée dans le système).
   */
  const noPairsConfigured =
    !pairsLoading && !pairsError && availablePairs !== undefined && availablePairs.length === 0;

  /**
   * `true` si `availablePairs` est défini ET que la paire courante
   * `(from, to)` n'y figure pas. Bloque le submit + affiche un message.
   */
  const pairNotAvailable =
    !noPairsConfigured &&
    !pairsLoading &&
    !pairsError &&
    availablePairs !== undefined &&
    !availablePairs.some((p) => p.base === from && p.quote === to);

  // ── Auto-correction initiale ──────────────────────────────────────
  /**
   * Au montage et à chaque changement de `availablePairs` / `currencies`,
   * corrige la paire courante si elle est invalide :
   *   1. Essaie de garder `from`, corrige `to`.
   *   2. Sinon, essaie de garder `to`, corrige `from`.
   *   3. Sinon, sélectionne la première paire valide.
   *
   * ⚠️ Deps limitées à `[availablePairs, currencies]` — l'effet ne
   *    réagit PAS aux changements de `from`/`to` (ceux-ci sont gérés
   *    par les handlers explicites). Évite les boucles infinies.
   */
  useEffect(() => {
    if (!availablePairs || availablePairs.length === 0) return;
    if (currencies.length === 0) return;

    // Paire courante valide → rien à faire.
    const currentValid = availablePairs.some((p) => p.base === from && p.quote === to);
    if (currentValid) return;

    // Stratégie 1 : garder `from`, corriger `to`.
    const firstTarget = availablePairs.find(
      (p) => p.base === from && currencies.some((c) => c.code === p.quote),
    );
    if (firstTarget) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTo(firstTarget.quote);
      return;
    }

    // Stratégie 2 : garder `to`, corriger `from`.
    const firstSource = availablePairs.find(
      (p) => p.quote === to && currencies.some((c) => c.code === p.base),
    );
    if (firstSource) {
      setFrom(firstSource.base);
      return;
    }

    // Stratégie 3 : toute paire valide.
    const anyPair = availablePairs.find(
      (p) =>
        currencies.some((c) => c.code === p.base) && currencies.some((c) => c.code === p.quote),
    );
    if (anyPair) {
      setFrom(anyPair.base);
      setTo(anyPair.quote);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availablePairs, currencies]);

  // ── Mutation ───────────────────────────────────────────────────────
  const convert = useConvertAmount({
    onSuccess: (data) => {
      setResult(data);
      setLocalError(null);
      onSuccess?.(data);
    },
    onError: (error) => {
      setResult(null);
      onError?.(toApiError(error));
    },
  });

  // ── Handlers ───────────────────────────────────────────────────────
  /**
   * Change la devise source. Si `availablePairs` est défini et que la
   * cible courante n'a plus de paire, auto-corrige `to` vers la
   * première cible valide.
   */
  const handleFromChange = useCallback(
    (newFrom: string) => {
      setFrom(newFrom);
      setResult(null);
      setLocalError(null);
      if (!availablePairs) return;
      const currentValid = availablePairs.some((p) => p.base === newFrom && p.quote === to);
      if (currentValid) return;
      const firstTarget = availablePairs.find(
        (p) => p.base === newFrom && currencies.some((c) => c.code === p.quote),
      );
      if (firstTarget) setTo(firstTarget.quote);
    },
    [availablePairs, currencies, to],
  );

  /**
   * Change la devise cible. Symétrique à `handleFromChange`.
   */
  const handleToChange = useCallback(
    (newTo: string) => {
      setTo(newTo);
      setResult(null);
      setLocalError(null);
      if (!availablePairs) return;
      const currentValid = availablePairs.some((p) => p.base === from && p.quote === newTo);
      if (currentValid) return;
      const firstSource = availablePairs.find(
        (p) => p.quote === newTo && currencies.some((c) => c.code === p.base),
      );
      if (firstSource) setFrom(firstSource.base);
    },
    [availablePairs, currencies, from],
  );

  /**
   * Swap from ↔ to. **Pas d'auto-correction** — si la paire inversée
   * n'existe pas, `pairNotAvailable` s'affiche et l'utilisateur choisit
   * une autre paire manuellement.
   */
  const handleSwap = useCallback(() => {
    setFrom(to);
    setTo(from);
    setResult(null);
    setLocalError(null);
  }, [from, to]);

  // ── Submit ─────────────────────────────────────────────────────────
  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setLocalError(null);

      // Paire invalide — bloqué côté client.
      if (noPairsConfigured) {
        setLocalError(t('errors.noPairsConfigured'));
        return;
      }
      if (pairNotAvailable) {
        setLocalError(t('errors.noPairAvailable'));
        return;
      }

      // Validation locale standard.
      if (from === to) {
        setLocalError(t('errors.sameCurrency'));
        return;
      }
      if (!from || !to) {
        setLocalError(t('errors.noCurrencies'));
        return;
      }
      const trimmed = amount.trim();
      if (!/^\d+(\.\d+)?$/.test(trimmed)) {
        setLocalError(t('errors.invalidAmount'));
        return;
      }
      const numericAmount = Number(trimmed);
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        setLocalError(t('errors.invalidAmount'));
        return;
      }

      setResult(null);

      // ⚠️ Date envoyée UNIQUEMENT si le toggle est ON et qu'une date
      //    est choisie. Sinon le backend prend la date la plus récente.
      convert.mutate({
        from,
        to,
        amount: numericAmount,
        ...(useSpecificDate && specificDate ? { date: specificDate } : {}),
      });
    },
    [
      amount,
      convert,
      from,
      noPairsConfigured,
      pairNotAvailable,
      specificDate,
      t,
      to,
      useSpecificDate,
    ],
  );

  // ── Reset ──────────────────────────────────────────────────────────
  const handleReset = useCallback(() => {
    setResult(null);
    setLocalError(null);
    convert.reset();
  }, [convert]);

  // ── Dérivés pour le rendu ─────────────────────────────────────────
  const apiError = convert.error ? toApiError(convert.error) : null;
  const apiErrorMessage = apiError ? mapApiError(apiError, t, apiErrorsT) : null;
  const errorMessage = localError ?? apiErrorMessage;
  const isPending = convert.isPending;
  const isSuccess = Boolean(result) && !errorMessage;

  /**
   * Le bouton submit est désactivé si :
   *   - mutation en cours ;
   *   - moins de 2 devises chargées ;
   *   - aucune paire configurée ;
   *   - paire courante indisponible.
   */
  const submitDisabled =
    isPending ||
    pairsLoading ||
    Boolean(pairsError) ||
    currencies.length < 2 ||
    noPairsConfigured ||
    pairNotAvailable;

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className={cn('space-y-4', className)}>
      {pairsLoading && (
        <div className="text-muted-foreground flex items-center gap-2 text-sm" role="status">
          <Spinner size="sm" ariaLabel={t('pairsLoading')} />
          <span>{t('pairsLoading')}</span>
        </div>
      )}

      {pairsError && (
        <ErrorState
          error={pairsError}
          retryable
          onRetry={() => void pairsQuery.refetch()}
          isPending={pairsQuery.isFetching}
          className="max-w-none"
        />
      )}

      {/* ── Bannière "aucune conversion configurée" ──────────────── */}
      {noPairsConfigured && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3"
        >
          <HugeiconsIcon
            icon={InformationCircleIcon}
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden
          />
          <p className="text-sm text-amber-900 dark:text-amber-100">
            {t('errors.noPairsConfigured')}
          </p>
        </div>
      )}

      {/* ── Toggle date spécifique ─────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3">
        <BooleanSetting
          id="convert-specific-date-toggle"
          label={t('useSpecificDate')}
          checked={useSpecificDate}
          onCheckedChange={(checked) => {
            setUseSpecificDate(checked);
            setResult(null);
            if (!checked) setSpecificDate('');
          }}
          disabled={isPending || pairsLoading || Boolean(pairsError) || noPairsConfigured}
          className="w-full sm:w-auto sm:min-w-64"
        />

        <AnimatePresence initial={false}>
          {useSpecificDate && (
            <motion.div
              key="date-picker"
              initial={{ opacity: 0, x: -8, width: 0 }}
              animate={{ opacity: 1, x: 0, width: 'auto' }}
              exit={{ opacity: 0, x: -8, width: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <Input
                type="date"
                value={specificDate}
                onChange={(event) => {
                  setSpecificDate(event.target.value);
                  setResult(null);
                }}
                disabled={isPending}
                className="h-9 w-40"
                aria-label={t('date')}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Rangée 1 : source + swap + cible (2 cards) ────────────── */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-2">
        {/* Card 1 — Montant source */}
        <div className="border-border/60 rounded-sm border p-3">
          <p className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
            {t('from')}
          </p>
          <div className="mt-1.5 flex items-end gap-2">
            <Input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setResult(null);
              }}
              disabled={
                isPending ||
                pairsLoading ||
                Boolean(pairsError) ||
                currencies.length < 2 ||
                noPairsConfigured
              }
              placeholder="0.00"
              className="border-border focus-visible:border-primary bg-transparent! h-10 min-w-0 flex-1 rounded-none border-0 border-b-2 px-0 font-mono text-base tabular-nums shadow-none focus-visible:ring-0"
              autoComplete="off"
            />
            <CurrencyPicker
              value={from}
              onChange={handleFromChange}
              options={availableSources}
              disabled={isPending || pairsLoading || Boolean(pairsError) || noPairsConfigured}
            />
          </div>
        </div>

        {/* Swap button */}
        <div className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleSwap}
            disabled={isPending || currencies.length < 2 || noPairsConfigured}
            aria-label={t('swap')}
            className="size-8 shrink-0"
          >
            <HugeiconsIcon icon={ArrowLeftRightIcon} className="size-4" aria-hidden />
          </Button>
        </div>

        {/* Card 2 — Montant converti */}
        <div className="border-border/60 rounded-sm border p-3">
          <p className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
            {t('to')}
          </p>
          <div className="mt-1.5 flex items-end gap-2">
            <div className="border-border h-10 min-w-0 flex-1 overflow-hidden border-b-2">
              <p className="text-foreground truncate font-mono text-base tabular-nums leading-10">
                {result ? formatConvertedAmount(result.converted, result.to, locale) : '—'}
              </p>
            </div>
            <CurrencyPicker
              value={to}
              onChange={handleToChange}
              options={availableTargets}
              disabled={isPending || pairsLoading || Boolean(pairsError) || noPairsConfigured}
            />
          </div>
        </div>
      </div>

      {/* ── Bannière "paire indisponible" ─────────────────────────── */}
      {pairNotAvailable && !noPairsConfigured && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3"
        >
          <HugeiconsIcon
            icon={InformationCircleIcon}
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden
          />
          <p className="text-sm text-amber-900 dark:text-amber-100">
            {t('errors.noPairAvailable')}
          </p>
        </div>
      )}

      {/* ── Rangée 2 : taux + date (apparaît après succès) ────────── */}
      <AnimatePresence initial={false}>
        {isSuccess && result && (
          <motion.div
            key="result-metadata"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="grid gap-2 sm:grid-cols-2"
          >
            <MetadataCard label={t('result.rate')}>
              <span className="font-mono text-sm tabular-nums">{result.rate}</span>
              <p className="text-muted-foreground mt-0.5 text-[10px]">
                {result.rateSource ? tSources(result.rateSource) : t('result.automated')}
                {result.isFixed && ` · ${t('result.fixedParity')}`}
              </p>
            </MetadataCard>
            <MetadataCard label={t('result.rateDate')}>
              <DateDisplay value={result.rateDate} locale={locale} />
            </MetadataCard>
          </motion.div>
        )}
      </AnimatePresence>

      {currencies.length === 0 && !noPairsConfigured && (
        <p role="status" className="text-muted-foreground text-sm">
          {t('errors.noCurrencies')}
        </p>
      )}

      {/* ── Actions ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={submitDisabled} className="h-10 px-5">
          {isPending ? (
            <>
              <HugeiconsIcon
                icon={Loading03Icon}
                className="mr-2 size-4 animate-spin"
                aria-hidden
              />
              {t('converting')}
            </>
          ) : (
            t('submit')
          )}
        </Button>
        {(result || localError) && (
          <Button
            type="button"
            variant="ghost"
            onClick={handleReset}
            disabled={isPending}
            className="h-10"
          >
            {t('reset')}
          </Button>
        )}
      </div>

      {/* ── Bannière d'erreur API ─────────────────────────────────── */}
      {errorMessage && (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-md border p-3"
        >
          <HugeiconsIcon
            icon={InformationCircleIcon}
            className="text-destructive mt-0.5 size-4 shrink-0"
            aria-hidden
          />
          <p className="text-destructive text-sm">{errorMessage}</p>
        </div>
      )}
    </form>
  );
}

ConvertAmountFlow.displayName = 'ConvertAmountFlow';

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANTS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sélecteur de devise — shadcn `Select` compact + underline.
 *
 * Reçoit `options` (liste déjà filtrée par le parent) et `value`
 * (devise courante). Le trigger affiche le **code** de la devise
 * sélectionnée, le dropdown affiche **code + nom** pour chaque option.
 *
 * Si `options` est vide (aucune paire disponible), le trigger affiche
 * un état vide et la liste est vide.
 */
function CurrencyPicker({
  value,
  onChange,
  options,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  options: CurrencyResponse[];
  disabled: boolean;
}) {
  const selectedCurrency = options.find((currency) => currency.code === value);

  return (
    <Select
      value={value}
      onValueChange={(nextValue) => {
        if (nextValue !== null) onChange(nextValue);
      }}
      disabled={disabled || options.length === 0}
    >
      <SelectTrigger
        className="border-border focus-visible:border-primary bg-transparent! h-10 w-auto min-w-20 rounded-none border-0 border-b-2 px-1 font-mono text-sm shadow-none focus-visible:ring-0"
        aria-label="Currency"
      >
        <SelectValue>
          {selectedCurrency ? (
            <span className="inline-flex min-w-0 items-center gap-2">
              <span className="shrink-0 font-mono">{selectedCurrency.code}</span>
              <span className="max-w-36 truncate text-xs">{selectedCurrency.name}</span>
            </span>
          ) : (
            value
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((c) => (
          <SelectItem key={c.code} value={c.code}>
            <span className="font-mono">{c.code}</span>
            <span className="text-muted-foreground ml-2 text-xs">{c.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Card compacte pour métadonnées (rate / date).
 */
function MetadataCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-border/60 bg-card/40 rounded-lg border p-3">
      <p className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
        {label}
      </p>
      <div className="text-foreground mt-1 text-sm">{children}</div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Traduit les `ApiError` de conversion en messages localisés.
 *
 * Cas gérés :
 *   - **403** — pas d'abonnement FX.
 *   - **404** — pas de taux pour la paire / date (cas normalement
 *     bloqué en amont par `availablePairs`, mais filet de sécurité).
 *   - **400** — corps invalide (validation Zod backend).
 *   - **502/503/504** — indisponibilité du service; les autres 5xx sont
 *     présentés comme une erreur inattendue.
 *   - **Autres** — message backend brut.
 */
function mapApiError(
  error: ReturnType<typeof toApiError>,
  t: (key: 'errors.fxRequired' | 'errors.noRate' | 'errors.invalidAmount') => string,
  apiErrorsT: (key: 'databaseUnavailable' | 'serviceUnavailable' | 'unexpectedError') => string,
): string {
  if (error.status === 403) return t('errors.fxRequired');
  if (error.status === 404) return t('errors.noRate');
  if (error.status === 400) return t('errors.invalidAmount');
  const httpErrorKey = getHttpErrorMessageKey(error);
  if (
    httpErrorKey === 'databaseUnavailable' ||
    httpErrorKey === 'serviceUnavailable' ||
    httpErrorKey === 'unexpectedError'
  ) {
    return apiErrorsT(httpErrorKey);
  }
  return getErrorMessage(error);
}

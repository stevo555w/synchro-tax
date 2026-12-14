/**
 * Rôle : Saisie monétaire avec **sélection de devise** (Popover +
 * recherche), **formatage localisé** (symbole, séparateurs de milliers,
 * décimales selon la devise) et **gestion multi-variantes** (présentation
 * inline vs stacked, symbole avant/après).
 *
 * ⚠️ **Source des devises** — `fetchCurrencies()` de
 *    `lib/data/reference-data.ts` (REST Countries, cache module-level).
 *    AUCUNE liste hardcodée. La devise sélectionnée expose son
 *    `symbol` (ex. `FCFA`, `€`, `$`) — utilisé pour le formatage.
 *
 * ⚠️ **Variantes de présentation** — `variant` prop :
 *      - `'inline'` (défaut) — sélecteur de devise à GAUCHE dans
 *        l'`InputGroupAddon`, input à droite. Compact, 1 ligne.
 *      - `'stacked'` — sélecteur AU-DESSUS de l'input (label « Devise »
 *        + bouton pleine largeur). Prend 2 lignes, meilleur pour les
 *        formulaires larges (mobile).
 *
 * ⚠️ **Décimales par devise** — `decimals` auto-détecté :
 *    `XAF` / `XOF` (FCFA) → 0, `EUR` / `USD` → 2, `JPY` → 0. Table
 *    locale `DECIMALS_BY_CURRENCY` (fallback 2). Ne PAS se baser sur
 *    `Intl.NumberFormat` (certaines devises n'ont pas de meta).
 *
 * ⚠️ **`onChange` retourne `{ amount, currency }`** — le caller reçoit
 *    les deux valeurs à chaque changement. Simplifie le state (un seul
 *    objet au lieu de deux).
 *
 * ⚠️ **Formatage** — au blur (pas pendant la frappe), la valeur est
 *    formatée avec `Intl.NumberFormat('fr-FR', { style: 'currency',
 *    currency })`. Au focus, retour à la valeur brute pour la saisie.
 *
 * Dépend de :
 *   - `@workspace/ui/components/input-group` (`InputGroup`, `InputGroupInput`,
 *     `InputGroupAddon`, `InputGroupButton`)
 *   - `@workspace/ui/components/popover` + `command` (sélecteur devise)
 *   - `@workspace/ui/components/scroll-area` (liste devises)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons`
 *   - `lib/data/reference-data.ts` (`fetchCurrencies`)
 *
 * Utilisé par :
 *   - `components/invoicing/invoice-form.tsx`
 *   - `components/payments/payment-form.tsx`
 *   - Tout form avec montant monétaire
 */

'use client';

import { useEffect, useMemo, useState } from 'react';

import { CheckmarkCircle02Icon, ChevronDownIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@workspace/ui/components/input-group';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@workspace/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover';
import { ScrollArea } from '@workspace/ui/components/scroll-area';
import { cn } from '@workspace/ui/lib/utils';

import { fetchCurrencies, type Currency } from '@/lib/data/reference';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

export interface MoneyValue {
  /** Montant (numérique, null si vide). */
  amount: number | null;
  /** Code ISO 4217 de la devise (ex. `XAF`). */
  currency: string;
}

export interface MoneyInputProps {
  id?: string;
  name?: string;
  value: MoneyValue;
  onChange: (value: MoneyValue) => void;
  /** Devise par défaut si `value.currency` est vide (ex. `XAF`). */
  defaultCurrency?: string;
  /** Variante de présentation. */
  variant?: 'inline' | 'stacked';
  placeholder?: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// DÉCIMALES PAR DEVISE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Nombre de décimales par code ISO 4217 — table locale (les meta
 * `Intl.NumberFormat` ne sont pas toujours fiables pour les devises
 * africaines).
 */
const DECIMALS_BY_CURRENCY: Record<string, number> = {
  XAF: 0,
  XOF: 0,
  JPY: 0,
  KRW: 0,
  CLP: 0,
  ISK: 0,
  VND: 0,
  EUR: 2,
  USD: 2,
  GBP: 2,
  CAD: 2,
  AUD: 2,
  CHF: 2,
  CNY: 2,
  INR: 2,
};

/** Décimales par défaut si la devise n'est pas dans la table. */
const DEFAULT_DECIMALS = 2;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Saisie monétaire avec sélection de devise (Popover + recherche).
 *
 * @example Variante inline (défaut)
 *   ```tsx
 *   <MoneyInput
 *     id="amount"
 *     value={{ amount: 15000, currency: 'XAF' }}
 *     onChange={setMoney}
 *   />
 *   ```
 *
 * @example Variante stacked (mobile)
 *   ```tsx
 *   <MoneyInput
 *     variant="stacked"
 *     value={money}
 *     onChange={setMoney}
 *     defaultCurrency="EUR"
 *   />
 *   ```
 */
export function MoneyInput({
  id,
  name,
  value,
  onChange,
  defaultCurrency = 'XAF',
  variant = 'inline',
  placeholder = '0',
  min,
  max,
  disabled = false,
  required = false,
  error,
  className,
}: MoneyInputProps) {
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);

  // Charge les devises (1 seule fois — cache module-level)
  useEffect(() => {
    let cancelled = false;
    fetchCurrencies()
      .then((list) => {
        if (!cancelled) setCurrencies(list);
      })
      .catch(() => {
        // Échec silencieux — fallback : devise seule sans liste
        if (!cancelled) setCurrencies([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Devise active (value.currency ou fallback)
  const activeCurrency = useMemo(() => {
    const code = value.currency || defaultCurrency;
    return (
      currencies.find((c) => c.code === code) ?? {
        code,
        name: code,
        symbol: code,
      }
    );
  }, [value.currency, defaultCurrency, currencies]);

  const decimals = DECIMALS_BY_CURRENCY[activeCurrency.code] ?? DEFAULT_DECIMALS;

  // Formatage au blur
  const formatted =
    value.amount === null || focused
      ? value.amount !== null
        ? String(value.amount)
        : ''
      : new Intl.NumberFormat('fr-FR', {
          style: 'currency',
          currency: activeCurrency.code,
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        }).format(value.amount);

  const handleAmountChange = (raw: string) => {
    if (raw.trim() === '') {
      onChange({ ...value, amount: null });
      return;
    }
    const normalized = raw.replace(/\s/g, '').replace(',', '.');
    const parsed = parseFloat(normalized);
    if (Number.isNaN(parsed)) return;
    let clamped = parsed;
    if (min !== undefined) clamped = Math.max(min, clamped);
    if (max !== undefined) clamped = Math.min(max, clamped);
    onChange({ ...value, amount: Number(clamped.toFixed(decimals)) });
  };

  const handleCurrencySelect = (code: string) => {
    onChange({ ...value, currency: code });
    setOpen(false);
  };

  const amountInput = (
    <InputGroupInput
      id={id}
      name={name}
      type="text"
      inputMode="decimal"
      value={formatted}
      onChange={(e) => handleAmountChange(e.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      placeholder={placeholder}
      disabled={disabled}
      required={required}
      aria-invalid={!!error}
    />
  );

  const currencyTrigger = (
    <InputGroupButton
      type="button"
      variant="ghost"
      size="sm"
      disabled={disabled}
      className="gap-1"
      aria-label={`Devise : ${activeCurrency.code}`}
    >
      <span className="font-mono text-xs font-medium">{activeCurrency.symbol}</span>
      <HugeiconsIcon icon={ChevronDownIcon} className="size-3" aria-hidden />
    </InputGroupButton>
  );

  const currencyPopover = (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={currencyTrigger} />
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Rechercher une devise…" />
          <CommandList>
            <CommandEmpty>Aucune devise trouvée.</CommandEmpty>
            <ScrollArea className="h-64">
              <CommandGroup>
                {currencies.map((c) => (
                  <CommandItem
                    key={c.code}
                    value={`${c.code} ${c.name}`}
                    onSelect={() => handleCurrencySelect(c.code)}
                  >
                    <HugeiconsIcon
                      icon={CheckmarkCircle02Icon}
                      className={cn(
                        'size-4',
                        c.code === activeCurrency.code ? 'opacity-100' : 'opacity-0',
                      )}
                      aria-hidden
                    />
                    <span className="font-mono text-xs">{c.code}</span>
                    <span className="text-muted-foreground text-xs">{c.symbol}</span>
                    <span className="ml-auto truncate text-xs">{c.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </ScrollArea>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );

  // ── Variante stacked ────────────────────────────────────────────────
  if (variant === 'stacked') {
    return (
      <div className={cn('space-y-1.5', className)}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs">Devise</span>
          {currencyPopover}
        </div>
        <InputGroup>
          <InputGroupAddon align="inline-start">
            <span className="text-muted-foreground text-sm font-medium">
              {activeCurrency.symbol}
            </span>
          </InputGroupAddon>
          {amountInput}
        </InputGroup>
        {error && (
          <p className="text-destructive text-xs" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  // ── Variante inline (défaut) ────────────────────────────────────────
  return (
    <div className={cn('space-y-1.5', className)}>
      <InputGroup>
        <InputGroupAddon align="inline-start">{currencyPopover}</InputGroupAddon>
        {amountInput}
      </InputGroup>
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

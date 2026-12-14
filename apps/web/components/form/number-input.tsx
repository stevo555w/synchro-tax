/**
 * Rôle : Input numérique contrôlé avec gestion des décimales, pas
 * (step), min/max et boutons +/- optionnels. Wrapper autour de
 * `InputGroup` shadcn.
 *
 * ⚠️ **`onChange` retourne `number | null`** — pas une string. Le
 *    caller reçoit directement la valeur numérique (ou `null` si vide).
 *    Évite les conversions `parseFloat` répétées au call site.
 *
 * ⚠️ **`decimals` (défaut `0`)** — nombre de décimales autorisées.
 *    `decimals: 2` autorise `12.34` mais rejette `12.345` (arrondi
 *    à 2 décimales au blur). `decimals: 0` = entier uniquement.
 *
 * ⚠️ **`showControls` (défaut `false`)** — affiche des boutons +/- à
 *    droite de l'input (`InputGroupAddon`). Utile pour les steppers
 *    (quantité, pagination) mais PAS pour les saisies libres (montant,
 *    âge). Désactivé par défaut.
 *
 * ⚠️ **`min` / `max`** — clamp au blur (pas pendant la frappe, pour
 *    permettre à l'utilisateur de taper `1` puis `12` puis `120` sans
 *    être bloqué). Au blur, si la valeur dépasse, on clampe et on
 *    déclenche `onChange` avec la valeur corrigée.
 *
 * ⚠️ **`format` (défaut `false`)** — formate la valeur avec des
 *    séparateurs de milliers (`1 234 567`) quand l'input n'a pas le
 *    focus. Au focus, le format brut réapparaît pour la saisie.
 *    Basé sur `Intl.NumberFormat('fr-FR')`.
 *
 * Dépend de :
 *   - `@workspace/ui/components/input-group` (`InputGroup`,
 *     `InputGroupInput`, `InputGroupAddon`, `InputGroupButton`)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons`
 *     (`PlusSignIcon`, `MinusSignIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/form/money-input.tsx` (composition)
 *   - Tout form avec saisie numérique (quantité, âge, nombre)
 */

'use client';

import { useState } from 'react';

import { MinusSignIcon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@workspace/ui/components/input-group';
import { cn } from '@workspace/ui/lib/utils';

export interface NumberInputProps {
  id?: string;
  name?: string;
  /** Valeur courante (numérique). */
  value: number | null;
  /** Callback de changement — `null` si vide. */
  onChange: (value: number | null) => void;
  placeholder?: string;
  /** Nombre de décimales autorisées (défaut `0`). */
  decimals?: number;
  /** Pas des boutons +/- (défaut `1`). */
  step?: number;
  min?: number;
  max?: number;
  /** `true` = affiche les boutons +/-. */
  showControls?: boolean;
  /** `true` = formatte avec séparateurs de milliers au blur. */
  format?: boolean;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
}

/**
 * Input numérique contrôlé avec décimales, min/max, step et format.
 *
 * @example Entier simple
 *   ```tsx
 *   <NumberInput
 *     id="quantity"
 *     value={quantity}
 *     onChange={setQuantity}
 *     min={0}
 *     max={99}
 *     showControls
 *   />
 *   ```
 *
 * @example Montant avec décimales et format
 *   ```tsx
 *   <NumberInput
 *     id="amount"
 *     value={amount}
 *     onChange={setAmount}
 *     decimals={2}
 *     format
 *     min={0}
 *   />
 *   ```
 */
export function NumberInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  decimals = 0,
  step = 1,
  min,
  max,
  showControls = false,
  format = false,
  disabled = false,
  required = false,
  error,
  className,
}: NumberInputProps) {
  const [focused, setFocused] = useState(false);

  const displayValue =
    value === null
      ? ''
      : format && !focused
        ? new Intl.NumberFormat('fr-FR', {
            minimumFractionDigits: 0,
            maximumFractionDigits: decimals,
          }).format(value)
        : String(value);

  const clamp = (n: number): number => {
    let result = n;
    if (min !== undefined) result = Math.max(min, result);
    if (max !== undefined) result = Math.min(max, result);
    return result;
  };

  const handleChange = (raw: string) => {
    // Autorise vide
    if (raw.trim() === '') {
      onChange(null);
      return;
    }
    // Remplace virgule par point (FR → en-US interne)
    const normalized = raw.replace(',', '.');
    // Autorise partiellement "12." pendant la frappe
    if (normalized.endsWith('.') && decimals > 0) {
      const parsed = parseFloat(normalized);
      if (!Number.isNaN(parsed)) onChange(parsed);
      return;
    }
    const parsed = parseFloat(normalized);
    if (Number.isNaN(parsed)) return;
    // Arrondi au nombre de décimales
    const rounded = Number(parsed.toFixed(decimals));
    onChange(rounded);
  };

  const handleBlur = () => {
    setFocused(false);
    if (value === null) return;
    const clamped = clamp(value);
    const rounded = Number(clamped.toFixed(decimals));
    if (rounded !== value) onChange(rounded);
  };

  const bump = (delta: number) => {
    const base = value ?? 0;
    const next = clamp(Number((base + delta).toFixed(decimals)));
    onChange(next);
  };

  return (
    <InputGroup className={cn(className)}>
      {showControls && (
        <InputGroupAddon align="inline-start">
          <InputGroupButton
            type="button"
            size="icon-xs"
            onClick={() => bump(-step)}
            disabled={disabled || (value !== null && min !== undefined && value <= min)}
            aria-label="Diminuer"
          >
            <HugeiconsIcon icon={MinusSignIcon} className="size-3.5" aria-hidden />
          </InputGroupButton>
        </InputGroupAddon>
      )}

      <InputGroupInput
        id={id}
        name={name}
        type="text"
        inputMode={decimals > 0 ? 'decimal' : 'numeric'}
        value={displayValue}
        onChange={(e) => handleChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-invalid={!!error}
      />

      {showControls && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="button"
            size="icon-xs"
            onClick={() => bump(step)}
            disabled={disabled || (value !== null && max !== undefined && value >= max)}
            aria-label="Augmenter"
          >
            <HugeiconsIcon icon={PlusSignIcon} className="size-3.5" aria-hidden />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

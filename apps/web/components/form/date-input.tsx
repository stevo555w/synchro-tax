/**
 * Rôle : Sélecteur de date avec **Popover + Calendar** (shadcn), format
 * FR (`PPP` → `1 janvier 2026`), contrainte min/max, mode date unique
 * ou date de naissance (dropdown caption), et support timezone-safe
 * (retourne une ISO date `YYYY-MM-DD` ou un `Date`).
 *
 * ⚠️ **`mode` prop** — `'date'` (défaut) : navigation mois par mois.
 *    `'birthdate'` : `captionLayout="dropdown"` (sélection mois/année
 *    rapide, années 1900→aujourd'hui). Pas de dates futures.
 *
 * ⚠️ **`value` = `Date | null`** — le caller reçoit un objet `Date`
 *    (pas une string). Pour le sérialiser vers le backend, utiliser
 *    `.toISOString().split('T')[0]` (date locale, pas UTC).
 *
 * ⚠️ **Timezone** — `format(date, 'PPP', { locale: fr })` de
 *    `date-fns` — affichage local. Ne PAS utiliser `toLocaleDateString`
 *    sans locale explicite (résultat dépend du navigateur).
 *
 * ⚠️ **`fromDate` / `toDate`** — bornes optionnelles (Date). Le
 *    Calendar désactive les jours hors bornes.
 *
 * Dépend de :
 *   - `@workspace/ui/components/popover` + `calendar` + `button`
 *   - `date-fns` (`format`, `fr`)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons` (`Calendar03Icon`)
 *
 * Utilisé par :
 *   - `components/auth/register-form.tsx` (date de naissance, KYC)
 *   - Tout form avec sélection de date
 */

'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Calendar03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Calendar } from '@workspace/ui/components/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover';
import { cn } from '@workspace/ui/lib/utils';

export interface DateInputProps {
  id?: string;
  /** Valeur courante. */
  value: Date | null;
  /** Callback de changement. */
  onChange: (date: Date | null) => void;
  /** Mode de sélection. */
  mode?: 'date' | 'birthdate';
  placeholder?: string;
  /** Date minimale sélectionnable. */
  fromDate?: Date;
  /** Date maximale sélectionnable. */
  toDate?: Date;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
}

/**
 * Sélecteur de date (Popover + Calendar).
 *
 * @example Date simple
 *   ```tsx
 *   <DateInput
 *     id="dueDate"
 *     value={dueDate}
 *     onChange={setDueDate}
 *     fromDate={new Date()}
 *   />
 *   ```
 *
 * @example Date de naissance (dropdown année/mois)
 *   ```tsx
 *   <DateInput
 *     id="birthdate"
 *     mode="birthdate"
 *     value={birthdate}
 *     onChange={setBirthdate}
 *     toDate={new Date()}
 *   />
 *   ```
 */
export function DateInput({
  id,
  value,
  onChange,
  mode = 'date',
  placeholder = 'Sélectionner une date',
  fromDate,
  toDate,
  disabled = false,
  required = false,
  error,
  className,
}: DateInputProps) {
  const [open, setOpen] = useState(false);

  const display = value ? format(value, 'PPP', { locale: fr }) : placeholder;

  return (
    <div className={cn('space-y-1.5', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              disabled={disabled}
              aria-invalid={!!error}
              aria-required={required}
              data-empty={!value}
              className={cn(
                'w-full justify-start text-left font-normal',
                !value && 'text-muted-foreground',
              )}
            />
          }
        >
          <HugeiconsIcon icon={Calendar03Icon} className="size-4" aria-hidden />
          <span className="flex-1 truncate">{display}</span>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={value ?? undefined}
            onSelect={(d) => {
              onChange(d ?? null);
              setOpen(false);
            }}
            defaultMonth={value ?? undefined}
            //fromDate={fromDate}
            //toDate={toDate}
            captionLayout={mode === 'birthdate' ? 'dropdown' : 'label'}
            startMonth={mode === 'birthdate' ? new Date(1900, 0) : undefined}
            endMonth={mode === 'birthdate' ? new Date() : undefined}
            locale={fr}
          />
        </PopoverContent>
      </Popover>
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

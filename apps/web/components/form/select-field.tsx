/**
 * Rôle : Sélecteur à choix multiple (ou unique) avec **Popover + Command
 * + Checkbox**, affichage des sélections en chips scrollables
 * horizontalement au-dessus du trigger, et recherche intégrée.
 *
 * ⚠️ **PAS utilisé pour les boutons OAuth** — les providers
 *    (`google`, `facebook`, `apple`) sont des BOUTONS D'ACTION
 *    (`OAuthButtons`), pas une liste sélectionnable. Ce composant
 *    sert aux choix fermés multi-valeurs : consentements, filtres,
 *    rôles, permissions et catégories personnalisables.
 *
 * ⚠️ **Mode multi (défaut `multiple: true`)** — les valeurs
 *    sélectionnées apparaissent en `Badge` dans un conteneur
 *    `overflow-x-auto` au-dessus du trigger. Chaque badge a un bouton
 *    `×` pour retirer. En mode `multiple: false`, le trigger affiche
 *    la valeur unique (comportement Select classique).
 *
 * ⚠️ **`maxSelected`** — limite optionnelle de sélections. Au-delà,
 *    les items non sélectionnés sont `disabled` dans la liste.
 *
 * ⚠️ **`scrollAreaClassName`** — hauteur de la liste scrollable
 *    (défaut `h-72`). Utile pour les listes longues (pays, rôles).
 *
 * ⚠️ **Recherche distante** — `onSearchChange` relaie les saisies à un
 *    endpoint; `loading` indique l'attente dans le déclencheur et avec
 *    `aria-busy`. Les options restent filtrées localement pendant la requête.
 *
 * ⚠️ **`allowCustomValues`** — autorise la saisie manuelle en plus des
 *    options. L'action « Ajouter » valide directement une valeur saisie;
 *    en mode multiple, Entrée l'ajoute et une virgule valide le segment
 *    courant, ce qui facilite aussi le collage d'une liste.
 *
 * ⚠️ **Accessibilité** — `aria-expanded` sur le trigger,
 *    `aria-describedby` pour l'erreur, chaque `CommandItem` a
 *    `aria-selected`. Les chips ont `aria-label` pour les lecteurs
 *    d'écran (« Retirer {label} »).
 *
 * Dépend de :
 *   - `@workspace/ui/components/popover` (`Popover`, `PopoverTrigger`,
 *     `PopoverContent`)
 *   - `@workspace/ui/components/command` (`Command`, `CommandInput`,
 *     `CommandList`, `CommandEmpty`, `CommandGroup`, `CommandItem`)
 *   - `@workspace/ui/components/checkbox` (`Checkbox`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *   - `@workspace/ui/components/scroll-area` (`ScrollArea`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons`
 *     (`Cancel01Icon`, `CheckmarkCircle02Icon`, `ChevronDownIcon`,
 *     `Loading03Icon`)
 *
 * Utilisé par :
 *   - `components/auth/register-form.tsx` (consentements RGPD)
 *   - `components/me/consents-form.tsx` (consentements)
 *   - Tout form avec choix multiple
 */

'use client';

import { useMemo, useState } from 'react';

import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  Loading03Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import { Checkbox } from '@workspace/ui/components/checkbox';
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

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

export interface SelectOption {
  /** Valeur unique (clé). */
  value: string;
  /** Libellé affiché. */
  label: string;
  /** Description optionnelle (affichée dans la liste). */
  description?: string;
  disabled?: boolean;
}

export interface SelectFieldProps {
  id?: string;
  /** Valeurs sélectionnées (array). */
  value: string[];
  /** Callback de changement — reçoit le nouvel array. */
  onChange: (value: string[]) => void;
  /** Callback optionnel pour brancher la recherche à une requête distante. */
  onSearchChange?: (value: string) => void;
  options: SelectOption[];
  /** `true` = sélection multiple (défaut). */
  multiple?: boolean;
  placeholder?: string;
  /** Nombre max de sélections (mode multiple). */
  maxSelected?: number;
  /** Classes additionnelles appliquées à la zone défilante. */
  scrollAreaClassName?: string;
  /** Autorise l'ajout d'une valeur absente des options, par Entrée. */
  allowCustomValues?: boolean;
  /** Limite la longueur totale des valeurs jointes par une virgule. */
  maxValueLength?: number;
  /** Message affiché si l'ajout dépasse `maxValueLength` ou `maxSelected`. */
  selectionLimitMessage?: string;
  /** Libellé de recherche. */
  searchPlaceholder?: string;
  /** Message affiché si aucun choix ne correspond. */
  emptyMessage?: string;
  /** Fabrique le texte de l'action d'ajout libre. */
  addCustomValueLabel?: (value: string) => string;
  /** Fabrique le nom accessible du bouton de retrait d'une puce. */
  removeValueLabel?: (label: string) => string;
  /** Fabrique le libellé de déclencheur avec le nombre de choix. */
  selectedValuesLabel?: (count: number) => string;
  /** Nom accessible de la liste des choix actuels. */
  selectedListLabel?: string;
  disabled?: boolean;
  /** Indique le chargement des options distantes. */
  loading?: boolean;
  required?: boolean;
  error?: string;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sélecteur multi-valeurs avec chips scrollables et recherche.
 *
 * @example Consentements RGPD (multi)
 *   ```tsx
 *   <SelectField
 *     id="consents"
 *     value={consents}
 *     onChange={setConsents}
 *     options={[
 *       { value: 'terms', label: "Conditions d'utilisation" },
 *       { value: 'privacy', label: 'Politique de confidentialité' },
 *       { value: 'marketing', label: 'Communications marketing' },
 *     ]}
 *     maxSelected={3}
 *   />
 *   ```
 *
 * @example Choix unique
 *   ```tsx
 *   <SelectField
 *     id="role"
 *     multiple={false}
 *     value={role ? [role] : []}
 *     onChange={(v) => setRole(v[0] ?? null)}
 *     options={roles}
 *   />
 *   ```
 */
export function SelectField({
  id,
  value,
  onChange,
  onSearchChange,
  options,
  multiple = true,
  placeholder = 'Sélectionner…',
  maxSelected,
  scrollAreaClassName,
  allowCustomValues = false,
  maxValueLength,
  selectionLimitMessage,
  searchPlaceholder = 'Rechercher…',
  emptyMessage = 'Aucun résultat.',
  addCustomValueLabel = (customValue) => `Ajouter « ${customValue} »`,
  removeValueLabel = (label) => `Retirer ${label}`,
  selectedValuesLabel = (count) => `${count} sélectionné${count > 1 ? 's' : ''}`,
  selectedListLabel = 'Sélections actuelles',
  disabled = false,
  loading = false,
  required = false,
  error,
  className,
}: SelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [selectionLimitError, setSelectionLimitError] = useState('');

  const selectedOptions = useMemo(
    () =>
      value.map(
        (selectedValue) =>
          options.find((option) => option.value === selectedValue) ?? {
            value: selectedValue,
            label: selectedValue,
          },
      ),
    [options, value],
  );

  const toggle = (optionValue: string) => {
    if (value.includes(optionValue)) {
      onChange(value.filter((v) => v !== optionValue));
      setSelectionLimitError('');
    } else {
      if (multiple) {
        if (maxSelected !== undefined && value.length >= maxSelected) {
          setSelectionLimitError(selectionLimitMessage ?? '');
          return;
        }
        const nextValues = [...value, optionValue];
        if (maxValueLength !== undefined && nextValues.join(', ').length > maxValueLength) {
          setSelectionLimitError(selectionLimitMessage ?? '');
          return;
        }
        onChange(nextValues);
        setSelectionLimitError('');
      } else {
        onChange([optionValue]);
        setOpen(false);
      }
    }
  };

  const remove = (optionValue: string) => {
    onChange(value.filter((v) => v !== optionValue));
    setSelectionLimitError('');
  };

  const addCustomValue = () => {
    const customValue = searchValue.trim();
    if (
      !customValue ||
      value.some((entry) => entry.toLocaleLowerCase() === customValue.toLocaleLowerCase())
    ) {
      return;
    }
    if (maxSelected !== undefined && value.length >= maxSelected) {
      setSelectionLimitError(selectionLimitMessage ?? '');
      return;
    }
    const nextValues = [...value, customValue];
    if (maxValueLength !== undefined && nextValues.join(', ').length > maxValueLength) {
      setSelectionLimitError(selectionLimitMessage ?? '');
      return;
    }
    onChange(nextValues);
    setSelectionLimitError('');
    setSearchValue('');
  };

  const handleSearchValueChange = (nextValue: string) => {
    onSearchChange?.(nextValue);
    if (!allowCustomValues || !multiple || !nextValue.includes(',')) {
      setSelectionLimitError('');
      setSearchValue(nextValue);
      return;
    }

    const lastComma = nextValue.lastIndexOf(',');
    const completedValues = nextValue
      .slice(0, lastComma)
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const additions: string[] = [];
    let rejectedValues: string[] = [];

    for (const [index, completedValue] of completedValues.entries()) {
      const option = options.find(
        (candidate) =>
          candidate.label.toLocaleLowerCase() === completedValue.toLocaleLowerCase() ||
          candidate.value.toLocaleLowerCase() === completedValue.toLocaleLowerCase(),
      );
      const nextEntry = option?.value ?? completedValue;
      if (
        value.some((entry) => entry.toLocaleLowerCase() === nextEntry.toLocaleLowerCase()) ||
        additions.some((entry) => entry.toLocaleLowerCase() === nextEntry.toLocaleLowerCase())
      ) {
        continue;
      }

      const candidateValues = [...value, ...additions, nextEntry];
      if (
        (maxSelected !== undefined && candidateValues.length > maxSelected) ||
        (maxValueLength !== undefined && candidateValues.join(', ').length > maxValueLength)
      ) {
        setSelectionLimitError(selectionLimitMessage ?? '');
        rejectedValues = completedValues.slice(index);
        break;
      }
      additions.push(nextEntry);
    }

    if (additions.length > 0) {
      onChange([...value, ...additions]);
    }
    if (rejectedValues.length > 0) {
      setSearchValue(
        [...rejectedValues, nextValue.slice(lastComma + 1)].filter(Boolean).join(', ').trimStart(),
      );
    } else {
      setSelectionLimitError('');
      setSearchValue(nextValue.slice(lastComma + 1).trimStart());
    }
  };

  const canAddCustomValue =
    allowCustomValues &&
    multiple &&
    searchValue.trim().length > 0 &&
    !options.some(
      (option) =>
        option.label.toLocaleLowerCase() === searchValue.trim().toLocaleLowerCase() ||
        option.value.toLocaleLowerCase() === searchValue.trim().toLocaleLowerCase(),
    ) &&
    !value.some((entry) => entry.toLocaleLowerCase() === searchValue.trim().toLocaleLowerCase());

  const triggerLabel =
    value.length === 0
      ? placeholder
      : multiple
        ? selectedValuesLabel(value.length)
        : (selectedOptions[0]?.label ?? placeholder);
  const selectionLimitErrorId = id ? `${id}-selection-limit-error` : undefined;
  const describedBy =
    [
      error && id ? `${id}-error` : undefined,
      selectionLimitError ? selectionLimitErrorId : undefined,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className={cn('w-full min-w-0 space-y-1.5', className)}>
      {/* ── Chips scrollables (mode multiple) ────────────────────────── */}
      {multiple && value.length > 0 && (
        <div
          className="no-scrollbar flex w-full gap-1 overflow-x-auto pb-1"
          role="list"
          aria-label={selectedListLabel}
        >
          {selectedOptions.map((opt) => (
            <Badge
              key={opt.value}
              variant="secondary"
              role="listitem"
              className="shrink-0 gap-1 pr-1"
            >
              <span className="truncate">{opt.label}</span>
              <button
                type="button"
                onClick={() => remove(opt.value)}
                disabled={disabled}
                aria-label={removeValueLabel(opt.label)}
                className="hover:bg-muted-foreground/20 rounded-sm p-0.5"
              >
                <HugeiconsIcon icon={Cancel01Icon} className="size-3" aria-hidden />
              </button>
            </Badge>
          ))}
        </div>
      )}

      {/* ── Trigger + Popover ────────────────────────────────────────── */}
      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) {
            setSearchValue('');
            onSearchChange?.('');
          }
        }}
      >
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              disabled={disabled}
              aria-invalid={!!error || !!selectionLimitError}
              aria-required={required}
              aria-expanded={open}
              aria-busy={loading || undefined}
              aria-describedby={describedBy}
              className="group-data-[variant=underline]/field:border-input group-data-[variant=underline]/field:bg-size-[0%_2px] group-data-[variant=underline]/field:bg-bottom-left group-data-[variant=underline]/field:focus:bg-size-[100%_2px] h-auto min-h-12 w-full min-w-0 justify-between whitespace-normal px-4 py-2 text-left text-base font-normal group-data-[variant=underline]/field:rounded-none group-data-[variant=underline]/field:border-0 group-data-[variant=underline]/field:border-b group-data-[variant=underline]/field:bg-transparent group-data-[invalid=true]/field:bg-[linear-gradient(var(--color-destructive),var(--color-destructive))] group-data-[variant=underline]/field:bg-[linear-gradient(var(--color-primary),var(--color-primary))] group-data-[variant=underline]/field:bg-no-repeat group-data-[variant=underline]/field:transition-[background-size] group-data-[variant=underline]/field:duration-300 group-data-[variant=underline]/field:focus-visible:ring-0"
            />
          }
        >
          <span
            className={cn(
              'wrap-break-word min-w-0 flex-1 whitespace-normal leading-snug',
              value.length === 0 && 'text-muted-foreground',
            )}
          >
            {triggerLabel}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {loading ? (
              <HugeiconsIcon
                icon={Loading03Icon}
                className="text-muted-foreground size-4 motion-safe:animate-spin"
                aria-hidden
              />
            ) : null}
            <HugeiconsIcon
              icon={ChevronDownIcon}
              className={cn('size-4 transition-transform', open && 'rotate-180')}
              aria-hidden
            />
          </span>
        </PopoverTrigger>
        <PopoverContent
          className="w-[min(32rem,calc(100vw-2rem))] min-w-[min(20rem,calc(100vw-2rem))] p-0"
          align="start"
        >
          <Command>
            <CommandInput
              placeholder={searchPlaceholder}
              value={searchValue}
              onValueChange={handleSearchValueChange}
              className="text-sm"
            />
            <CommandList>
              <CommandEmpty>{emptyMessage}</CommandEmpty>
              <ScrollArea className={cn('h-72', scrollAreaClassName)}>
                <CommandGroup>
                  {canAddCustomValue && (
                    <CommandItem
                      value={searchValue.trim()}
                      onSelect={addCustomValue}
                      className="text-sm font-medium"
                    >
                      {addCustomValueLabel(searchValue.trim())}
                    </CommandItem>
                  )}
                  {options.map((opt) => {
                    const isSelected = value.includes(opt.value);
                    const isDisabled =
                      opt.disabled ||
                      (!isSelected &&
                        multiple &&
                        maxSelected !== undefined &&
                        value.length >= maxSelected);
                    return (
                      <CommandItem
                        key={opt.value}
                        value={`${opt.label} ${opt.value}`}
                        onSelect={() => !isDisabled && toggle(opt.value)}
                        disabled={isDisabled}
                        aria-selected={isSelected}
                        className="flex items-start gap-2 text-sm"
                      >
                        {multiple ? (
                          <Checkbox
                            checked={isSelected}
                            disabled={isDisabled}
                            tabIndex={-1}
                            aria-hidden
                            className="mt-0.5"
                          />
                        ) : (
                          <HugeiconsIcon
                            icon={CheckmarkCircle02Icon}
                            className={cn(
                              'mt-0.5 size-4',
                              isSelected ? 'opacity-100' : 'opacity-0',
                            )}
                            aria-hidden
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="wrap-break-word text-sm">{opt.label}</p>
                          {opt.description && (
                            <p className="text-muted-foreground wrap-break-word text-xs">
                              {opt.description}
                            </p>
                          )}
                        </div>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </ScrollArea>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {error && (
        <p id={id ? `${id}-error` : undefined} className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
      {selectionLimitError && (
        <p id={selectionLimitErrorId} className="text-destructive text-xs" role="alert">
          {selectionLimitError}
        </p>
      )}
    </div>
  );
}

/**
 * @module tables/factory/editable-cell
 * @description Cellule inline éditable — bascule entre **mode lecture**
 * (badge, icône, statut, lien, texte) et **mode édition** (input
 * contrôlé). Les deux modes sont STRICTEMENT séparés :
 *
 *   ```
 *   READ :  <div>
 *             {renderRead(value, row)     ← priorité 1 (badge, icône…)
 *              || format(value, row)      ← priorité 2 (legacy)
 *              || default text}           ← priorité 3
 *             <PencilEdit (hover)>
 *           </div>
 *
 *   EDIT :  <div>
 *             <input|select|switch … (editType) />   ← input SEUL
 *             <Save> <Cancel>
 *           </div>
 *   ```
 *
 * ⚠️ **Aucun mélange lecture/édition** — en mode édition, l'input
 *    s'affiche SEUL. Pas de badge, pas d'icône, pas de texte stylisé.
 *    Justification UX : l'utilisateur qui tape dans un champ ne doit
 *    pas être distrait par un badge "CEMAC" collé à côté. Les
 *    composants riches (badge, icône, statut) sont réservés au mode
 *    lecture (via `renderRead` / `format`).
 *
 * ⚠️ **`renderRead` prioritaire sur `format`** — `format` est
 *    conservé pour la rétrocompatibilité. Toute nouvelle colonne qui
 *    a besoin d'un badge en lecture doit utiliser `renderRead`.
 *
 * ⚠️ **État local indépendant** — `editValue`, `isEditing`, `error`
 *    sont gérés localement. Le parent (`createEditableColumn`) ne
 *    re-render PAS à chaque frappe. La valeur finale remonte via
 *    `onSave(row, value)` à la validation.
 *
 * ⚠️ **Validation deux étapes** —
 *    1. `schema.parseAsync(editValue)` (Zod, optionnel) ;
 *    2. `validate(editValue, row)` (custom, optionnel).
 *    Si l'une échoue → message affiché + toast, on n'appelle PAS
 *    `onSave`. Si `onSave` rejette → même chose.
 *
 * ⚠️ **`toast` sur succès** — une notification « Enregistré » confirme
 *    visuellement l'action (l'utilisateur peut ne pas voir la
 *    disparition du spinner si son regard est ailleurs). Le toast
 *    est un signal positif, non bloquant.
 *
 * ⚠️ **`data-row-click-ignore` en édition uniquement** — les champs
 *    de saisie empêchent le clic de remonter vers `<DataTable>` afin
 *    qu'une interaction avec un input ne déclenche pas l'ouverture du
 *    détail. En lecture, le wrapper laisse le clic de ligne remonter;
 *    seul le bouton d'édition est ignoré par le sélecteur interactif
 *    de la table.
 *
 * Dépend de :
 *   - `react` (`useState`, `useEffect`, `useRef`, `useId`)
 *   - `next-intl` (`useTranslations`)
 *   - `zod` (`z.ZodType`, `z.ZodError`)
 *   - `@hugeicons/core-free-icons` (`Cancel01Icon`, `EyeIcon`,
 *     `Loading03Icon`, `PencilEdit01Icon`, `Tick02Icon`,
 *     `ViewOffSlashIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/{input,textarea,button,switch,checkbox,
 *     label,select,toast}`
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `./types` (`EditType`, `SelectOption`)
 */

'use client';

import * as React from 'react';
import {
  Cancel01Icon,
  EyeIcon,
  Globe02Icon,
  Loading03Icon,
  PencilEdit01Icon,
  Tick02Icon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { Button } from '@workspace/ui/components/button';
import { Checkbox } from '@workspace/ui/components/checkbox';
import { Input } from '@workspace/ui/components/input';
import { Label } from '@workspace/ui/components/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { Switch } from '@workspace/ui/components/switch';
import { Textarea } from '@workspace/ui/components/textarea';
import { toast } from '@workspace/ui/components/toast';
import { cn } from '@workspace/ui/lib/utils';
import { ResolvedLogo } from '@/components/common/resolved-logo';

import type { EditType, SelectOption } from './types';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<EditableCell>`.
 *
 * @template TData — type de la ligne.
 * @template TValue — type de la valeur éditée.
 */
export interface EditableCellProps<TData, TValue> {
  /** Valeur affichée en lecture et initialisée en édition. */
  value: TValue;

  /** Ligne complète (accès aux autres champs). */
  row: TData;

  /** Type d'input en mode édition (n'affecte PAS le mode lecture). */
  editType: EditType;

  /** Options pour `editType ∈ {select, multi-select, radio}`. */
  options?: SelectOption[];

  /** Schéma Zod optionnel (validé avant `validate`). */
  schema?: z.ZodType<TValue>;

  /** Validation custom (retourner un message bloque la sauvegarde). */
  validate?: (value: TValue, row: TData) => string | null | Promise<string | null>;

  /** Persiste la valeur. */
  onSave: (row: TData, value: TValue) => Promise<void>;

  /**
   * Renderer du mode lecture (legacy). Priorité inférieure à
   * `renderRead`.
   */
  format?: (value: TValue, row: TData) => React.ReactNode;

  /**
   * Renderer du mode lecture (recommandé). Badge, icône, statut, lien.
   *
   * ⚠️ **Jamais appliqué en mode édition** — l'input seul s'affiche.
   */
  renderRead?: (value: TValue, row: TData) => React.ReactNode;

  /** Placeholder de l'input. */
  placeholder?: string;

  /** Lecture seule (désactive complètement l'édition). */
  readOnly?: boolean;

  /** Classes CSS additionnelles sur le wrapper lecture. */
  cellClassName?: string;

  /** Valeur minimale (`number`, `slider`). */
  min?: number;

  /** Valeur maximale (`number`, `slider`). */
  max?: number;

  /** Pas (`number`, `slider`). */
  step?: number;

  /** Unité affichée (`slider`). */
  unit?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Cellule inline éditable — voir JSDoc de fichier pour le comportement.
 */
export function EditableCell<TData, TValue>({
  value,
  row,
  editType,
  options = [],
  schema,
  validate,
  onSave,
  format,
  renderRead,
  placeholder,
  readOnly = false,
  cellClassName,
  min,
  max,
  step,
  unit,
}: EditableCellProps<TData, TValue>) {
  const t = useTranslations('tables');
  const resolvedPlaceholder = placeholder ?? t('enterValue');
  const radioGroupName = React.useId();

  const [isEditing, setIsEditing] = React.useState(false);
  const [editValue, setEditValue] = React.useState<TValue>(value);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);

  const inputRef = React.useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (isEditing) inputRef.current?.focus();
  }, [isEditing]);

  const handleEdit = () => {
    if (readOnly) return;
    setEditValue(value);
    setIsEditing(true);
    setError(null);
  };

  const handleCancel = () => {
    setIsEditing(false);
    setError(null);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape') handleCancel();
    if (event.key === 'Enter' && editType !== 'textarea') void handleSave();
  };

  const handleSave = async () => {
    let validationError: string | null = null;

    if (schema) {
      try {
        await schema.parseAsync(editValue);
      } catch (validationFailure) {
        validationError =
          validationFailure instanceof z.ZodError
            ? (validationFailure.issues[0]?.message ?? t('invalidValue'))
            : t('validationError');
      }
    }

    if (!validationError && validate) {
      validationError = await validate(editValue, row);
    }

    if (validationError) {
      setError(validationError);
      toast.add({ type: 'error', description: validationError });
      return;
    }

    setIsLoading(true);
    try {
      await onSave(row, editValue);
      setIsEditing(false);
      toast.add({ type: 'success', description: t('saveSuccess') });
    } catch (saveFailure) {
      const message = saveFailure instanceof Error ? saveFailure.message : t('saveError');
      setError(message);
      toast.add({ type: 'error', description: message });
    } finally {
      setIsLoading(false);
    }
  };

  // ═══════════════════════════════════════════════════════════════════════
  // MODE LECTURE
  // ═══════════════════════════════════════════════════════════════════════
  if (!isEditing) {
    // Priorité : renderRead > format > default text
    const hasRichRenderer = Boolean(renderRead || format);
    const displayValue: React.ReactNode = renderRead
      ? renderRead(value, row)
      : format
        ? format(value, row)
        : value == null
          ? '-'
          : typeof value === 'string' || typeof value === 'number'
            ? value.toLocaleString()
            : value instanceof Date
              ? value.toLocaleDateString()
              : String(value);

    return (
      <div className={cn('group flex items-center justify-between gap-1', cellClassName)}>
        {hasRichRenderer ? (
          <div className="min-w-0 flex-1">{displayValue}</div>
        ) : (
          <span className="truncate">{displayValue}</span>
        )}
        {!readOnly && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('edit')}
            className="size-6 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
            onClick={(event) => {
              event.stopPropagation();
              handleEdit();
            }}
          >
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-3" aria-hidden="true" />
          </Button>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  // MODE ÉDITION — input SEUL, pas de badge/icône
  // ═══════════════════════════════════════════════════════════════════════
  const underlineInputClassName =
    'h-8 w-full rounded-none border-0 border-b-2 bg-transparent px-1 shadow-none focus-visible:border-ring focus-visible:ring-0';
  const commonProps = {
    className: cn(underlineInputClassName, error && 'border-destructive'),
    placeholder: resolvedPlaceholder,
    disabled: isLoading,
    value: String(editValue ?? ''),
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setEditValue(event.target.value as TValue),
    onKeyDown: handleKeyDown,
    onMouseDown: (event: React.MouseEvent) => event.stopPropagation(),
    onClick: (event: React.MouseEvent) => event.stopPropagation(),
  };

  const getOptionValue = (option: SelectOption) => String(option.value);
  const selectedOption = options.find(
    (option) => getOptionValue(option) === String(editValue ?? ''),
  );
  const setOptionValue = (selected: string | null) => {
    if (selected === null) return;
    const option = options.find((item) => getOptionValue(item) === selected);
    setEditValue((option?.value ?? selected) as TValue);
  };

  const renderEditor = () => {
    switch (editType) {
      case 'number':
        return (
          <Input
            ref={inputRef as React.Ref<HTMLInputElement>}
            type="number"
            {...commonProps}
            onChange={(event) =>
              setEditValue((event.target.value === '' ? '' : event.target.valueAsNumber) as TValue)
            }
            min={min}
            max={max}
            step={step}
          />
        );
      case 'textarea':
        return (
          <Textarea
            ref={inputRef as React.Ref<HTMLTextAreaElement>}
            {...commonProps}
            className={cn(
              'focus-visible:border-ring min-h-20 w-full rounded-none border-0 border-b-2 bg-transparent px-1 py-1 shadow-none focus-visible:ring-0',
              error && 'border-destructive',
            )}
          />
        );
      case 'email':
      case 'phone':
      case 'url':
      case 'datetime':
      case 'time':
        return (
          <Input
            ref={inputRef as React.Ref<HTMLInputElement>}
            type={
              editType === 'phone' ? 'tel' : editType === 'datetime' ? 'datetime-local' : editType
            }
            {...commonProps}
          />
        );
      case 'color':
        return (
          <Input
            ref={inputRef as React.Ref<HTMLInputElement>}
            type="color"
            {...commonProps}
            value={String(editValue || '#000000')}
            className={cn(underlineInputClassName, 'h-8 w-12 p-1', error && 'border-destructive')}
          />
        );
      case 'date': {
        const dateValue =
          editValue instanceof Date
            ? editValue.toISOString().slice(0, 10)
            : String(editValue ?? '').slice(0, 10);
        return (
          <Input
            ref={inputRef as React.Ref<HTMLInputElement>}
            type="date"
            {...commonProps}
            value={dateValue}
            onChange={(event) => {
              const selectedDate = event.currentTarget.value;
              setEditValue(
                (selectedDate
                  ? new Date(`${selectedDate}T00:00:00.000Z`).toISOString()
                  : '') as TValue,
              );
            }}
          />
        );
      }
      case 'password':
        return (
          <div className="relative w-full">
            <Input
              ref={inputRef as React.Ref<HTMLInputElement>}
              type={showPassword ? 'text' : 'password'}
              {...commonProps}
              className={cn(
                underlineInputClassName,
                'h-8 w-full pr-8',
                error && 'border-destructive',
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0 size-8"
              aria-label={showPassword ? t('hidePassword') : t('showPassword')}
              onClick={() => setShowPassword((shown) => !shown)}
            >
              <HugeiconsIcon
                icon={showPassword ? ViewOffSlashIcon : EyeIcon}
                className="size-4"
                aria-hidden="true"
              />
            </Button>
          </div>
        );
      case 'select':
        return (
          <Select
            value={String(editValue ?? '')}
            onValueChange={setOptionValue}
            disabled={isLoading}
          >
            <SelectTrigger
              className={cn(
                'focus-visible:border-ring **:data-[slot=select-value]:line-clamp-none h-auto min-h-8 w-full min-w-0 rounded-none border-0 border-b-2 bg-transparent px-1 py-1 text-left shadow-none focus-visible:ring-0',
                error && 'border-destructive',
              )}
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <SelectValue
                placeholder={resolvedPlaceholder}
                className="wrap-break-word min-w-0 whitespace-normal leading-tight"
              >
                {selectedOption ? (
                  <span className="inline-flex min-w-0 items-center gap-2">
                    {selectedOption.imageUrl ? (
                      <ResolvedLogo
                        src={selectedOption.imageUrl}
                        alt=""
                        className={cn('size-5', selectedOption.imageClassName)}
                        fit={selectedOption.imageFit}
                        fallback={
                          <HugeiconsIcon
                            icon={Globe02Icon}
                            className="text-muted-foreground size-3"
                            aria-hidden
                          />
                        }
                      />
                    ) : selectedOption.icon ? (
                      <HugeiconsIcon icon={selectedOption.icon} className="size-4" aria-hidden />
                    ) : null}
                    <span className="truncate">{selectedOption.label}</span>
                  </span>
                ) : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="start">
              {options.map((option) => (
                <SelectItem
                  key={getOptionValue(option)}
                  value={getOptionValue(option)}
                  disabled={option.disabled}
                >
                  {option.imageUrl ? (
                    <ResolvedLogo
                      src={option.imageUrl}
                      alt=""
                      className={cn('size-5', option.imageClassName)}
                      fit={option.imageFit}
                      fallback={
                        <HugeiconsIcon
                          icon={Globe02Icon}
                          className="text-muted-foreground size-3"
                          aria-hidden
                        />
                      }
                    />
                  ) : option.icon ? (
                    <HugeiconsIcon icon={option.icon} className="size-4" aria-hidden="true" />
                  ) : null}
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      case 'multi-select':
        return (
          <select
            multiple
            value={Array.isArray(editValue) ? editValue.map(String) : []}
            disabled={isLoading}
            onChange={(event) => {
              const selected = [...event.currentTarget.selectedOptions].map((item) => item.value);
              setEditValue(
                options
                  .filter((option) => selected.includes(getOptionValue(option)))
                  .map((option) => option.value) as TValue,
              );
            }}
            onKeyDown={handleKeyDown}
            className={cn(
              'border-input focus-visible:border-ring min-h-8 w-full rounded-none border-0 border-b-2 bg-transparent px-1 py-1 text-sm shadow-none focus-visible:outline-none',
              error && 'border-destructive',
            )}
          >
            {options.map((option) => (
              <option
                key={getOptionValue(option)}
                value={getOptionValue(option)}
                disabled={option.disabled}
              >
                {option.label}
              </option>
            ))}
          </select>
        );
      case 'switch':
        return (
          <div className="flex items-center gap-2">
            <Switch
              checked={!!editValue}
              onCheckedChange={(checked) => setEditValue(checked as TValue)}
              disabled={isLoading}
            />
            <span className="text-muted-foreground text-sm">{editValue ? t('yes') : t('no')}</span>
          </div>
        );
      case 'checkbox':
        return (
          <label className="flex items-center gap-2">
            <Checkbox
              checked={!!editValue}
              onCheckedChange={(checked) => setEditValue(checked as TValue)}
              disabled={isLoading}
            />
            <Label className="text-sm">{placeholder ?? t('booleanField')}</Label>
          </label>
        );
      case 'radio':
        return (
          <fieldset className="flex flex-wrap gap-3">
            {options.map((option) => (
              <label key={getOptionValue(option)} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={radioGroupName}
                  value={getOptionValue(option)}
                  checked={String(editValue ?? '') === getOptionValue(option)}
                  disabled={isLoading || option.disabled}
                  onChange={() => setOptionValue(getOptionValue(option))}
                />
                {option.label}
              </label>
            ))}
          </fieldset>
        );
      case 'slider':
        return (
          <div className="flex w-full flex-col gap-2">
            <input
              type="range"
              value={Number(editValue ?? 0)}
              onChange={(event) => setEditValue(event.target.valueAsNumber as TValue)}
              min={min ?? 0}
              max={max ?? 100}
              step={step ?? 1}
              disabled={isLoading}
              className="accent-primary w-full"
            />
            <div className="text-muted-foreground text-center text-xs">
              {String(editValue)} {unit}
            </div>
          </div>
        );
      case 'file':
      case 'image':
        return (
          <Input
            ref={inputRef as React.Ref<HTMLInputElement>}
            type="file"
            accept={editType === 'image' ? 'image/*' : undefined}
            disabled={isLoading}
            className={cn(underlineInputClassName, error && 'border-destructive')}
            onChange={(event) => setEditValue((event.currentTarget.files?.[0] ?? null) as TValue)}
          />
        );
      case 'text':
      default:
        return <Input ref={inputRef as React.Ref<HTMLInputElement>} {...commonProps} />;
    }
  };

  return (
    <div className="flex flex-col gap-1" data-row-click-ignore>
      <div className="flex items-center gap-2" onMouseDown={(event) => event.stopPropagation()}>
        {renderEditor()}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 shrink-0"
          aria-label={t('save')}
          onClick={(event) => {
            event.stopPropagation();
            void handleSave();
          }}
          disabled={isLoading}
        >
          {isLoading ? (
            <HugeiconsIcon icon={Loading03Icon} className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <HugeiconsIcon icon={Tick02Icon} className="size-3.5" aria-hidden />
          )}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 shrink-0"
          aria-label={t('cancel')}
          onClick={(event) => {
            event.stopPropagation();
            handleCancel();
          }}
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" aria-hidden />
        </Button>
      </div>
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}

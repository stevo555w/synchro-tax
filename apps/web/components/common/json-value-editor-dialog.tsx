'use client';

/**
 * Éditeur JSON arborescent avec validation des clés et aperçu par type.
 */
import { useId, useState, type PointerEvent } from 'react';
import { Add01Icon, Delete02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { Checkbox } from '@workspace/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPortal,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';

import { FormField } from '@/components/form/form-field';

import type { JsonPreviewValue } from './json-value-preview';

type JsonValueKind = 'array' | 'boolean' | 'null' | 'number' | 'object' | 'string';
type JsonObject = Record<string, JsonPreviewValue>;

const JSON_VALUE_KINDS: readonly JsonValueKind[] = [
  'string',
  'number',
  'boolean',
  'null',
  'object',
  'array',
];

export interface JsonValueEditorDialogProps {
  /** Libellé métier de l’objet racine. */
  label: string;
  /** Objet JSON complet; les valeurs imbriquées conservent leurs types. */
  value: JsonObject;
  /** Applique l’objet uniquement après confirmation dans le dialogue. */
  onChange: (value: JsonObject) => void;
  /** Clé racine dérivée d’une autre sélection et donc non modifiable. */
  lockedKeys?: readonly string[];
  /** Libellé du bouton qui ouvre l’éditeur. */
  triggerLabel?: string;
  /** ID du bouton, utile lorsque le composant est le contrôle d’un FormField. */
  triggerId?: string;
  /** Désactive l’ouverture pendant une mutation. */
  disabled?: boolean;
}

/**
 * Ouvre un éditeur modal pour créer ou modifier un objet JSON sans saisir ses
 * accolades. Les objets, tableaux et valeurs scalaires sont tous éditables.
 */
export function JsonValueEditorDialog({
  label,
  value,
  onChange,
  lockedKeys = [],
  triggerLabel,
  triggerId,
  disabled = false,
}: JsonValueEditorDialogProps) {
  const t = useTranslations('common.jsonValuePreview');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<JsonObject>(value);

  const openEditor = () => {
    setDraft(cloneJsonObject(value));
    setOpen(true);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setDraft(cloneJsonObject(value));
        setOpen(nextOpen);
      }}
    >
      <Button
        id={triggerId}
        type="button"
        variant="outline"
        size="sm"
        onClick={openEditor}
        disabled={disabled}
        className="gap-2"
      >
        <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
        {triggerLabel ?? t('openEditor')}
      </Button>
      {open && (
        <DialogPortal>
          <JsonValueEditorBackdrop onDismiss={() => setOpen(false)} />
        </DialogPortal>
      )}
      <DialogContent
        overlayClassName="hidden"
        className="z-101 grid max-h-[min(90dvh,52rem)] w-[calc(100%-1rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-4xl"
      >
        <DialogHeader className="border-border/60 border-b px-5 py-4 pr-12">
          <DialogTitle className="text-lg font-semibold">{t('dialogTitle', { label })}</DialogTitle>
          <DialogDescription>{t('dialogDescription')}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
          <JsonObjectEditor
            label={label}
            value={draft}
            onChange={setDraft}
            lockedKeys={lockedKeys}
          />
        </div>
        <DialogFooter className="border-border/60 border-t px-5 py-4">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            {t('cancelChanges')}
          </Button>
          <Button
            type="button"
            onClick={() => {
              onChange(draft);
              setOpen(false);
            }}
          >
            {t('applyChanges')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

JsonValueEditorDialog.displayName = 'JsonValueEditorDialog';

function JsonValueEditorBackdrop({ onDismiss }: { onDismiss: () => void }) {
  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onDismiss();
  };

  return (
    <div
      data-slot="json-value-editor-backdrop"
      aria-hidden="true"
      className="z-100 fixed inset-0 bg-black/35 backdrop-blur-md"
      onPointerDown={handlePointerDown}
    />
  );
}

function JsonObjectEditor({
  label,
  value,
  onChange,
  lockedKeys = [],
  disabled = false,
}: {
  label: string;
  value: JsonObject;
  onChange: (value: JsonObject) => void;
  lockedKeys?: readonly string[];
  disabled?: boolean;
}) {
  const t = useTranslations('common.jsonValuePreview');
  const instanceId = useId();
  const [newKey, setNewKey] = useState('');
  const [newKind, setNewKind] = useState<JsonValueKind>('string');
  const [keyError, setKeyError] = useState<string | null>(null);
  const newKeyId = `${instanceId}-new-key`;
  const newValueTypeId = `${instanceId}-new-value-type`;

  const addProperty = () => {
    const key = newKey.trim();
    if (!key) return;
    if (Object.hasOwn(value, key)) {
      setKeyError(t('duplicateKey'));
      return;
    }

    onChange({ ...value, [key]: createDefaultValue(newKind) });
    setNewKey('');
    setKeyError(null);
  };

  const renameProperty = (currentKey: string, nextKey: string) => {
    if (currentKey !== nextKey && Object.hasOwn(value, nextKey)) return false;
    const nextValue: JsonObject = {};
    for (const [key, child] of Object.entries(value)) {
      nextValue[key === currentKey ? nextKey : key] = child;
    }
    onChange(nextValue);
    return true;
  };

  const removeProperty = (key: string) => {
    const nextValue: JsonObject = {};
    for (const [entryKey, child] of Object.entries(value)) {
      if (entryKey !== key) nextValue[entryKey] = child;
    }
    onChange(nextValue);
  };

  return (
    <section className="min-w-0 space-y-3">
      {Object.entries(value).length > 0 ? (
        <div className="space-y-3">
          {Object.entries(value).map(([key, child]) => (
            <JsonObjectProperty
              key={key}
              propertyKey={key}
              value={child}
              label={label}
              disabled={disabled || lockedKeys.includes(key)}
              canRename={!lockedKeys.includes(key)}
              canRemove={!lockedKeys.includes(key)}
              onRename={(nextKey) => renameProperty(key, nextKey)}
              onChange={(nextChild) => onChange({ ...value, [key]: nextChild })}
              onRemove={() => removeProperty(key)}
            />
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground rounded-sm border border-dashed px-3 py-4 text-sm">
          {t('values.emptyObject')}
        </p>
      )}

      <div className="border-border/60 bg-muted/20 grid min-w-0 grid-cols-1 items-end gap-3 rounded-sm border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,auto)_auto]">
        <FormField
          id={newKeyId}
          label={t('key')}
          error={keyError ?? undefined}
          variant="underline"
          className="min-w-0"
        >
          <Input
            id={newKeyId}
            value={newKey}
            onChange={(event) => {
              setNewKey(event.target.value);
              setKeyError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addProperty();
              }
            }}
            disabled={disabled}
            placeholder={t('keyPlaceholder')}
            aria-invalid={Boolean(keyError)}
            className="font-mono"
          />
        </FormField>
        <FormField
          id={newValueTypeId}
          label={t('valueType')}
          variant="underline"
          className="min-w-0"
        >
          <Select
            value={newKind}
            onValueChange={handleJsonKindChange(setNewKind)}
            disabled={disabled}
          >
            <SelectTrigger id={newValueTypeId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end" positionerClassName="z-[102]">
              {JSON_VALUE_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(`types.${kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <Button
          type="button"
          variant="outline"
          onClick={addProperty}
          disabled={disabled || !newKey.trim()}
          className="h-10 w-full sm:w-auto"
        >
          <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
          {t('addProperty')}
        </Button>
      </div>
    </section>
  );
}

function JsonObjectProperty({
  propertyKey,
  value,
  label,
  disabled,
  canRename,
  canRemove,
  onRename,
  onChange,
  onRemove,
}: {
  propertyKey: string;
  value: JsonPreviewValue;
  label: string;
  disabled: boolean;
  canRename: boolean;
  canRemove: boolean;
  onRename: (key: string) => boolean;
  onChange: (value: JsonPreviewValue) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('common.jsonValuePreview');
  const instanceId = useId();
  const keyId = `${instanceId}-key`;
  const valueTypeId = `${instanceId}-value-type`;
  const [keyDraft, setKeyDraft] = useState(propertyKey);
  const [keyError, setKeyError] = useState(false);

  const commitKey = () => {
    const nextKey = keyDraft.trim();
    if (!nextKey || (nextKey !== propertyKey && !canRename)) {
      setKeyDraft(propertyKey);
      setKeyError(false);
      return;
    }
    if (nextKey !== propertyKey) {
      if (!onRename(nextKey)) {
        setKeyDraft(propertyKey);
        setKeyError(true);
        return;
      }
    }
    setKeyDraft(nextKey);
    setKeyError(false);
  };

  return (
    <div className="border-border/60 min-w-0 overflow-hidden rounded-sm border">
      <div className="bg-muted/30 grid min-w-0 grid-cols-1 items-end gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,auto)_auto]">
        <FormField
          id={keyId}
          label={t('key')}
          error={keyError ? t('duplicateKey') : undefined}
          variant="underline"
          className="min-w-0"
        >
          <Input
            id={keyId}
            value={keyDraft}
            onChange={(event) => {
              setKeyDraft(event.target.value);
              setKeyError(false);
            }}
            onBlur={commitKey}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            disabled={disabled || !canRename}
            aria-invalid={keyError}
            className="font-mono"
          />
        </FormField>
        <FormField id={valueTypeId} label={t('valueType')} variant="underline" className="min-w-0">
          <Select
            value={getJsonKind(value)}
            onValueChange={(next) => {
              if (next && isJsonKind(next)) onChange(createDefaultValue(next));
            }}
            disabled={disabled}
          >
            <SelectTrigger id={valueTypeId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end" positionerClassName="z-[102]">
              {JSON_VALUE_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(`types.${kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('removeProperty', { key: propertyKey })}
            onClick={onRemove}
            disabled={disabled}
            className="text-destructive h-10 w-full sm:w-10"
          >
            <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      <div className="border-border/50 border-t p-2 sm:p-3">
        <JsonValueEditor
          label={`${label}.${propertyKey}`}
          value={value}
          onChange={onChange}
          disabled={disabled}
          showTypeSelector={false}
        />
      </div>
    </div>
  );
}

function JsonValueEditor({
  label,
  value,
  onChange,
  disabled,
  onRemove,
  showTypeSelector = true,
}: {
  label: string;
  value: JsonPreviewValue;
  onChange: (value: JsonPreviewValue) => void;
  disabled?: boolean;
  onRemove?: () => void;
  showTypeSelector?: boolean;
}) {
  const t = useTranslations('common.jsonValuePreview');
  const instanceId = useId();
  const valueTypeId = `${instanceId}-value-type`;
  const kind = getJsonKind(value);

  return (
    <div className="min-w-0 space-y-3">
      {showTypeSelector && (
        <FormField
          id={valueTypeId}
          label={t('valueType')}
          variant="underline"
          action={
            onRemove ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t('removeValue', { label, index: 1 })}
                onClick={onRemove}
                disabled={disabled}
                className="text-destructive size-10"
              >
                <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
              </Button>
            ) : undefined
          }
        >
          <Select
            value={kind}
            onValueChange={(next) => {
              if (next && isJsonKind(next)) onChange(createDefaultValue(next));
            }}
            disabled={disabled}
          >
            <SelectTrigger id={valueTypeId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end" positionerClassName="z-[102]">
              {JSON_VALUE_KINDS.map((candidate) => (
                <SelectItem key={candidate} value={candidate}>
                  {t(`types.${candidate}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      )}

      {value === null ? (
        <p className="text-muted-foreground text-sm">{t('values.null')}</p>
      ) : typeof value === 'string' ? (
        <FormField
          id={`${instanceId}-string-value`}
          label={t('editValue', { label })}
          variant="underline"
        >
          <Input
            id={`${instanceId}-string-value`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
          />
        </FormField>
      ) : typeof value === 'number' ? (
        <FormField
          id={`${instanceId}-number-value`}
          label={t('editValue', { label })}
          variant="underline"
        >
          <Input
            id={`${instanceId}-number-value`}
            type="number"
            step="any"
            value={value}
            onChange={(event) => {
              if (event.target.value === '') return;
              const next = Number(event.target.value);
              if (Number.isFinite(next)) onChange(next);
            }}
            disabled={disabled}
          />
        </FormField>
      ) : typeof value === 'boolean' ? (
        <FormField
          id={`${instanceId}-boolean-value`}
          label={t('editValue', { label })}
          variant="underline"
        >
          <label className="flex min-h-12 items-center gap-2">
            <Checkbox
              id={`${instanceId}-boolean-value`}
              checked={value}
              onCheckedChange={(checked) => onChange(checked === true)}
              disabled={disabled}
            />
            <span className="text-sm">{t(value ? 'values.true' : 'values.false')}</span>
          </label>
        </FormField>
      ) : Array.isArray(value) ? (
        <JsonArrayEditor label={label} value={value} onChange={onChange} disabled={disabled} />
      ) : (
        <JsonObjectEditor label={label} value={value} onChange={onChange} disabled={disabled} />
      )}
    </div>
  );
}

function JsonArrayEditor({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: JsonPreviewValue[];
  onChange: (value: JsonPreviewValue[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('common.jsonValuePreview');
  const instanceId = useId();
  const valueTypeId = `${instanceId}-array-item-type`;
  const [newKind, setNewKind] = useState<JsonValueKind>('string');

  return (
    <div className="min-w-0 space-y-3">
      {value.length > 0 ? (
        <ol className="space-y-2">
          {value.map((item, index) => (
            <li key={index} className="bg-background min-w-0 rounded-sm border p-2 sm:p-3">
              <JsonValueEditor
                label={`${label}[${index + 1}]`}
                value={item}
                onChange={(next) =>
                  onChange(
                    value.map((current, currentIndex) => (currentIndex === index ? next : current)),
                  )
                }
                onRemove={() => onChange(value.filter((_, currentIndex) => currentIndex !== index))}
                disabled={disabled}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground text-sm">{t('values.emptyArray')}</p>
      )}
      <div className="flex min-w-0 flex-col items-end gap-3 sm:flex-row">
        <FormField
          id={valueTypeId}
          label={t('valueType')}
          variant="underline"
          className="w-full min-w-0 sm:flex-1"
        >
          <Select
            value={newKind}
            onValueChange={handleJsonKindChange(setNewKind)}
            disabled={disabled}
          >
            <SelectTrigger id={valueTypeId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end" positionerClassName="z-[102]">
              {JSON_VALUE_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(`types.${kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange([...value, createDefaultValue(newKind)])}
          disabled={disabled}
          className="h-10 w-full sm:w-auto"
        >
          <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
          {t('addArrayValue')}
        </Button>
      </div>
    </div>
  );
}

function getJsonKind(value: JsonPreviewValue): JsonValueKind {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  return 'boolean';
}

function createDefaultValue(kind: JsonValueKind): JsonPreviewValue {
  switch (kind) {
    case 'array':
      return [];
    case 'boolean':
      return false;
    case 'null':
      return null;
    case 'number':
      return 0;
    case 'object':
      return {};
    case 'string':
      return '';
  }
}

function isJsonKind(value: string): value is JsonValueKind {
  return JSON_VALUE_KINDS.some((kind) => kind === value);
}

function handleJsonKindChange(onChange: (kind: JsonValueKind) => void) {
  return (value: string | null) => {
    if (value && isJsonKind(value)) onChange(value);
  };
}

function cloneJsonObject(value: JsonObject): JsonObject {
  const cloneValue = (current: JsonPreviewValue): JsonPreviewValue => {
    if (current === null || typeof current !== 'object') return current;
    if (Array.isArray(current)) return current.map(cloneValue);
    return Object.fromEntries(
      Object.entries(current).map(([key, child]) => [key, cloneValue(child)]),
    );
  };
  const cloned = cloneValue(value);
  if (cloned === null || Array.isArray(cloned) || typeof cloned !== 'object') {
    throw new TypeError('Expected a JSON object at the root.');
  }
  return cloned;
}

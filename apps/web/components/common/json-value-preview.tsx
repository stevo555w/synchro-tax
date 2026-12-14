'use client';

/**
 * Rôle : aperçu lisible, éditable et copiable d'une valeur JSON.
 *
 * Le composant présente les objets sous forme de tableau clé/valeur et les
 * tableaux sous forme de listes imbriquées. En lecture seule ou en édition,
 * il préserve les types JSON et peut proposer la copie de la représentation
 * complète lorsque l’action n’est pas masquée.
 *
 * Accessibilité :
 *   - le conteneur porte un nom accessible issu du libellé fourni ;
 *   - le type JSON est indiqué séparément du contenu ;
 *   - l'action de copie réutilise le retour accessible de `CopyButton`.
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `@/components/common/copy-button` (`CopyButton`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *
 * Utilisé par :
 *   - les fiches et formulaires de ressources contenant des métadonnées JSON.
 */

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import { Checkbox } from '@workspace/ui/components/checkbox';
import { Input } from '@workspace/ui/components/input';
import { cn } from '@workspace/ui/lib/utils';

import { CopyButton } from '@/components/common/copy-button';

/** Valeur JSON sérialisable acceptée par l'aperçu. */
export type JsonPreviewValue =
  null | boolean | number | string | JsonPreviewValue[] | { [key: string]: JsonPreviewValue };

/** Résout le libellé visible d’une clé sans modifier le JSON copié. */
export type JsonValuePreviewKeyResolver = (key: string, path: readonly string[]) => string;

/** Présente une valeur scalaire; `null` conserve le rendu JSON générique. */
export type JsonValuePreviewScalarRenderer = (
  value: JsonPreviewValue,
  key: string | null,
  path: readonly string[],
) => ReactNode | null;

/**
 * Valide récursivement et convertit une valeur inconnue vers le type JSON
 * utilisé par les aperçus et les éditeurs.
 *
 * @param value Valeur à valider.
 * @returns Valeur JSON représentable sans conversion implicite.
 * @throws TypeError lorsque la valeur contient un type non JSON.
 */
export function toJsonPreviewValue(value: unknown): JsonPreviewValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (Array.isArray(value)) return value.map(toJsonPreviewValue);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, toJsonPreviewValue(child)]),
    );
  }
  throw new TypeError('JSON value contains a non-serializable value.');
}

interface JsonValuePreviewBaseProps {
  /** Valeur JSON complète à afficher et à copier. */
  value: JsonPreviewValue;
  /** Libellé de la valeur, utilisé visuellement et comme nom accessible. */
  label: string;
  /** Classes additionnelles appliquées au conteneur. */
  className?: string;
  /** Affiche ou masque l’action copier pour les aperçus purement décoratifs. */
  showCopyButton?: boolean;
  /** Libellés de clés localisés pour l’affichage en lecture seule. */
  resolveKeyLabel?: JsonValuePreviewKeyResolver;
  /** Rendu métier optionnel des valeurs scalaires en lecture seule. */
  renderScalarValue?: JsonValuePreviewScalarRenderer;
}

/** Mode lecture ou édition contrôlée de l'arbre JSON. */
export type JsonValuePreviewProps =
  | (JsonValuePreviewBaseProps & {
      mode?: 'read';
      onChange?: never;
    })
  | (JsonValuePreviewBaseProps & {
      mode: 'edit';
      onChange: (value: JsonPreviewValue) => void;
    });

/**
 * Affiche une valeur JSON sous forme de tableau clé/valeur, sans code brut.
 * Le mode édition permet de modifier les valeurs scalaires et le contenu des
 * tableaux tout en conservant leurs types JSON.
 *
 * @param props Valeur JSON, libellé et mode de présentation.
 * @returns Tableau hiérarchique lisible ou modifiable, avec copie optionnelle.
 * @throws TypeError si la valeur ne peut pas être sérialisée en JSON.
 *
 * @example
 * ```tsx
 * <JsonValuePreview
 *   label="Métadonnées"
 *   value={{ status: 'active' }}
 * />
 * ```
 */
export function JsonValuePreview(props: JsonValuePreviewProps) {
  const { value, label, className, showCopyButton = true } = props;
  const t = useTranslations('common.jsonValuePreview');
  const serializedValue = JSON.stringify(value, null, 2);

  if (serializedValue === undefined) {
    throw new TypeError('JsonValuePreview received a non-serializable JSON value.');
  }

  const valueType = getJsonValueType(value);
  const editable = props.mode === 'edit';

  return (
    <section
      aria-label={t('previewLabel', { label })}
      className={cn(
        'border-border/70 bg-muted/30 min-w-0 overflow-hidden rounded-sm border',
        className,
      )}
    >
      <header className="border-border/60 flex min-w-0 items-center justify-between gap-3 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h4 className="text-foreground min-w-0 truncate text-sm font-medium">{label}</h4>
          <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
            {t(`types.${valueType}`)}
          </Badge>
        </div>
        {(editable || showCopyButton) && (
          <div className="flex shrink-0 items-center gap-2">
            {editable && <Badge variant="secondary">{t('editing')}</Badge>}
            {showCopyButton && (
              <CopyButton
                value={serializedValue}
                label={t('copy')}
                size="sm"
                variant="outline"
                className="h-8"
              />
            )}
          </div>
        )}
      </header>
      <div className="max-h-96 overflow-auto">
        <JsonValueNode
          value={value}
          label={label}
          editable={editable}
          onChange={editable ? props.onChange : undefined}
          path={[]}
          resolveKeyLabel={props.resolveKeyLabel}
          renderScalarValue={props.renderScalarValue}
        />
      </div>
    </section>
  );
}

JsonValuePreview.displayName = 'JsonValuePreview';

/**
 * Détermine le type JSON concret sans confondre les tableaux et les objets.
 *
 * @param value Valeur JSON à classifier.
 * @returns Clé de traduction associée au type (`object`, `array`, etc.).
 */
function getJsonValueType(
  value: JsonPreviewValue,
): 'array' | 'boolean' | 'null' | 'number' | 'object' | 'string' {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  return 'boolean';
}

function JsonValueNode({
  value,
  label,
  editable,
  onChange,
  path,
  resolveKeyLabel,
  renderScalarValue,
}: {
  value: JsonPreviewValue;
  label: string;
  editable: boolean;
  onChange?: (value: JsonPreviewValue) => void;
  path: readonly string[];
  resolveKeyLabel?: JsonValuePreviewKeyResolver;
  renderScalarValue?: JsonValuePreviewScalarRenderer;
}) {
  const t = useTranslations('common.jsonValuePreview');

  if (!editable && renderScalarValue) {
    const renderedValue = renderScalarValue(value, path.at(-1) ?? null, path);
    if (renderedValue !== null) return <>{renderedValue}</>;
  }

  if (value === null) {
    return <span className="text-muted-foreground text-sm">{t('values.null')}</span>;
  }

  if (typeof value === 'string') {
    return editable ? (
      <Input
        aria-label={t('editValue', { label })}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        className="h-9"
      />
    ) : (
      <span className="wrap-break-word text-sm">{value}</span>
    );
  }

  if (typeof value === 'number') {
    return editable ? (
      <Input
        aria-label={t('editValue', { label })}
        type="number"
        step="any"
        value={value}
        onChange={(event) => {
          if (event.target.value === '') return;
          const nextValue = Number(event.target.value);
          if (Number.isFinite(nextValue)) onChange?.(nextValue);
        }}
        className="h-9"
      />
    ) : (
      <span className="font-mono text-sm">{value}</span>
    );
  }

  if (typeof value === 'boolean') {
    return editable ? (
      <label className="flex items-center gap-2">
        <Checkbox
          checked={value}
          onCheckedChange={(checked) => onChange?.(checked === true)}
          aria-label={t('editValue', { label })}
        />
        <span className="text-sm">{t(value ? 'values.true' : 'values.false')}</span>
      </label>
    ) : (
      <Badge variant="outline">{t(value ? 'values.true' : 'values.false')}</Badge>
    );
  }

  if (Array.isArray(value)) {
    return (
      <JsonArrayNode
        value={value}
        label={label}
        editable={editable}
        onChange={onChange}
        path={path}
        resolveKeyLabel={resolveKeyLabel}
        renderScalarValue={renderScalarValue}
      />
    );
  }

  const entries = Object.entries(value);
  if (entries.length === 0) {
    return <span className="text-muted-foreground text-sm">{t('values.emptyObject')}</span>;
  }

  return (
    <div className="overflow-hidden">
      <table className="w-full border-collapse text-sm">
        <tbody>
          {entries.map(([key, childValue]) => {
            const keyPath = [...path, key];
            const displayedKey = editable ? key : (resolveKeyLabel?.(key, keyPath) ?? key);
            return (
              <tr key={key} className="border-b last:border-b-0">
                <th
                  scope="row"
                  className="bg-muted/40 w-1/3 min-w-28 border-e px-3 py-2 text-start align-top font-medium"
                >
                  <span className="wrap-break-word block text-xs">{displayedKey}</span>
                  {displayedKey !== key && (
                    <code className="text-muted-foreground mt-1 block break-all font-mono text-[10px]">
                      {key}
                    </code>
                  )}
                </th>
                <td className="min-w-0 px-3 py-2 align-top">
                  <JsonValueNode
                    value={childValue}
                    label={`${label}.${key}`}
                    editable={editable}
                    path={keyPath}
                    resolveKeyLabel={resolveKeyLabel}
                    renderScalarValue={renderScalarValue}
                    onChange={
                      onChange ? (nextValue) => onChange({ ...value, [key]: nextValue }) : undefined
                    }
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function JsonArrayNode({
  value,
  label,
  editable,
  onChange,
  path,
  resolveKeyLabel,
  renderScalarValue,
}: {
  value: JsonPreviewValue[];
  label: string;
  editable: boolean;
  onChange?: (value: JsonPreviewValue) => void;
  path: readonly string[];
  resolveKeyLabel?: JsonValuePreviewKeyResolver;
  renderScalarValue?: JsonValuePreviewScalarRenderer;
}) {
  const t = useTranslations('common.jsonValuePreview');
  const [newValue, setNewValue] = useState('');
  const canAppendString = value.length === 0 || value.every((item) => typeof item === 'string');

  return (
    <div className="space-y-2">
      {value.length > 0 ? (
        <ol className="space-y-2">
          {value.map((item, index) => (
            <li
              key={index}
              className="bg-background flex min-w-0 items-start gap-2 rounded-sm border p-2"
            >
              <span className="text-muted-foreground w-6 shrink-0 pt-2 text-end font-mono text-xs">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <JsonValueNode
                  value={item}
                  label={`${label}[${index}]`}
                  editable={editable}
                  path={[...path, String(index)]}
                  resolveKeyLabel={resolveKeyLabel}
                  renderScalarValue={renderScalarValue}
                  onChange={
                    onChange
                      ? (nextValue) =>
                          onChange(
                            value.map((current, currentIndex) =>
                              currentIndex === index ? nextValue : current,
                            ),
                          )
                      : undefined
                  }
                />
              </div>
              {editable && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t('removeValue', { label, index: index + 1 })}
                  onClick={() =>
                    onChange?.(value.filter((_, currentIndex) => currentIndex !== index))
                  }
                  className="text-destructive h-8 shrink-0 px-2"
                >
                  {t('remove')}
                </Button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground text-sm">{t('values.emptyArray')}</p>
      )}
      {editable && canAppendString && (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = newValue.trim();
            if (!trimmed) return;
            onChange?.([...value, trimmed]);
            setNewValue('');
          }}
        >
          <Input
            aria-label={t('newValue', { label })}
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
            className="h-9"
          />
          <Button type="submit" variant="outline" size="sm" disabled={!newValue.trim()}>
            {t('add')}
          </Button>
        </form>
      )}
    </div>
  );
}

/**
 * Rôle : sélecteur de couleur hexadécimale avec aperçu immédiat et
 * déclinaisons de teinte. Le contrôle natif ouvre le sélecteur du système
 * et renvoie toujours une valeur `#RRGGBB`.
 *
 * Dépend de :
 *   - `@workspace/ui/components/button` (`Button`)
 *
 * Utilisé par :
 *   - `features/organizations/flows/create-organization-flow.tsx`
 *     pour les couleurs du thème organisationnel.
 */

'use client';

import { Button } from '@workspace/ui/components/button';

const HEX_COLOR_PATTERN = /^#[\da-f]{6}$/i;
const TONE_STRENGTHS = [1, 0.8, 0.6, 0.4, 0.2] as const;

/** Propriétés du sélecteur de couleur contrôlé. */
export interface ColorSelectorProps {
  /** Identifiant HTML utilisé par le champ et son label. */
  id: string;
  /** Libellé accessible du contrôle natif. */
  label: string;
  /** Couleur choisie au format `#RRGGBB`, ou chaîne vide par défaut. */
  value: string;
  /** Reçoit la couleur choisie ou une chaîne vide lors de la réinitialisation. */
  onChange: (value: string) => void;
  /** Texte affiché avant la première sélection. */
  chooseLabel: string;
  /** Texte indiquant que le thème utilisera sa valeur par défaut. */
  defaultLabel: string;
  /** Libellé des aperçus de teintes. */
  tonesLabel: string;
  /** Libellé du bouton de réinitialisation. */
  resetLabel: string;
  /** Désactive le contrôle pendant la soumission. */
  disabled?: boolean;
}

function mixWithWhite(color: string, strength: number): string {
  const channels = [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16));
  const hex = channels
    .map((channel) =>
      Math.round(255 - (255 - channel) * strength)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
  return `#${hex}`;
}

function getContrastColor(color: string): string {
  const channels = [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16));
  const [red = 0, green = 0, blue = 0] = channels;
  const luminance = (red * 299 + green * 587 + blue * 114) / 1000;
  return luminance > 150 ? '#111827' : '#ffffff';
}

/**
 * Sélecteur de couleur avec aperçu de cinq tonalités dérivées.
 *
 * @param props Valeur contrôlée, libellés accessibles et callback de sélection.
 * @returns Un sélecteur hexadécimal, son aperçu et une commande de réinitialisation.
 */
export function ColorSelector({
  id,
  label,
  value,
  onChange,
  chooseLabel,
  defaultLabel,
  tonesLabel,
  resetLabel,
  disabled = false,
}: ColorSelectorProps) {
  const selectedColor = HEX_COLOR_PATTERN.test(value) ? value : '';
  const displayedColor = selectedColor || '#d1d5db';

  return (
    <div className="w-full space-y-2">
      <label
        htmlFor={id}
        className="relative flex h-12 w-full cursor-pointer items-center justify-between overflow-hidden rounded-md border px-4 font-mono text-sm font-medium"
        style={{
          backgroundColor: displayedColor,
          borderColor: selectedColor ? displayedColor : undefined,
          color: getContrastColor(displayedColor),
        }}
      >
        <span>{selectedColor || chooseLabel}</span>
        <span className="font-sans text-xs">{selectedColor ? selectedColor : defaultLabel}</span>
        <input
          id={id}
          type="color"
          value={displayedColor}
          aria-label={label}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.value.toUpperCase())}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </label>

      {selectedColor && (
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">{tonesLabel}</p>
          <div className="grid grid-cols-5 gap-1" role="group" aria-label={tonesLabel}>
            {TONE_STRENGTHS.map((strength) => {
              const tone = mixWithWhite(selectedColor, strength);
              return (
                <div
                  key={strength}
                  className="border-border h-1 rounded-sm border"
                  style={{ backgroundColor: tone }}
                  title={tone}
                  aria-label={tone}
                  role="img"
                />
              );
            })}
          </div>
        </div>
      )}

      {selectedColor && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => onChange('')}
          className="h-9 px-3 text-sm"
        >
          {resetLabel}
        </Button>
      )}
    </div>
  );
}

ColorSelector.displayName = 'ColorSelector';

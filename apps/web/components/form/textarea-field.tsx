/**
 * Rôle : Textarea contrôlé avec label, description, erreur, compteur
 * de caractères optionnel et auto-resize optionnel. Wrapper autour de
 * `Textarea` shadcn (`@workspace/ui/components/textarea`).
 *
 * ⚠️ **Compteur de caractères** — affiché en bas à droite si
 *    `maxLength` est fourni. Change de couleur quand la limite approche
 *    (< 20 % restants → amber, = 100 % → red). Accessible :
 *    `aria-describedby` pointe vers le compteur.
 *
 * ⚠️ **`autoResize` (défaut `false`)** — ajuste la hauteur au contenu.
 *    Utilise `scrollHeight` en `useEffect` — ref interne nécessaire.
 *    Désactivé par défaut car peut surprendre sur les forms à hauteur
 *    fixe.
 *
 * ⚠️ **`resize`** — `'none' | 'vertical' | 'horizontal' | 'both'`.
 *    Défaut `'vertical'` (le user peut agrandir verticalement, pas
 *    horizontalement — cohérent avec les forms de saisie).
 *
 * Dépend de :
 *   - `@workspace/ui/components/textarea` (`Textarea`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/register-form.tsx` (bio optionnelle)
 *   - `components/auth/change-password-form.tsx` (raison)
 *   - Tout form avec saisie multi-lignes
 */

'use client';

import { useEffect, useRef } from 'react';

import { Textarea } from '@workspace/ui/components/textarea';
import { cn } from '@workspace/ui/lib/utils';

export interface TextareaFieldProps {
  /** ID unique du champ. */
  id?: string;
  /** Nom du champ (form natif). */
  name?: string;
  /** Valeur courante (contrôlée). */
  value: string;
  /** Callback de changement. */
  onChange: (value: string) => void;
  /** Placeholder. */
  placeholder?: string;
  /** Nombre de lignes visibles (défaut `4`). */
  rows?: number;
  /** Longueur maximale — active le compteur. */
  maxLength?: number;
  /** `true` = hauteur auto-ajustée au contenu. */
  autoResize?: boolean;
  /** Direction de redimensionnement manuel (défaut `'vertical'`). */
  resize?: 'none' | 'vertical' | 'horizontal' | 'both';
  /** `true` pendant la mutation — désactive l'input. */
  disabled?: boolean;
  /** `true` = champ obligatoire (hint natif). */
  required?: boolean;
  /** Message d'erreur backend. */
  error?: string;
  /** Classe CSS additionnelle. */
  className?: string;
}

/**
 * Textarea contrôlé avec compteur et auto-resize optionnel.
 *
 * @example Textarea simple
 *   ```tsx
 *   <TextareaField
 *     id="bio"
 *     value={bio}
 *     onChange={setBio}
 *     placeholder="Parlez-nous de vous…"
 *   />
 *   ```
 *
 * @example Textarea avec compteur et auto-resize
 *   ```tsx
 *   <TextareaField
 *     id="reason"
 *     value={reason}
 *     onChange={setReason}
 *     maxLength={500}
 *     autoResize
 *     placeholder="Raison du changement…"
 *   />
 *   ```
 */
export function TextareaField({
  id,
  name,
  value,
  onChange,
  placeholder,
  rows = 4,
  maxLength,
  autoResize = false,
  resize = 'vertical',
  disabled = false,
  required = false,
  error,
  className,
}: TextareaFieldProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!autoResize || !ref.current) return;
    ref.current.style.height = 'auto';
    ref.current.style.height = `${ref.current.scrollHeight}px`;
  }, [value, autoResize]);

  const remaining = maxLength ? maxLength - value.length : null;
  const nearLimit = remaining !== null && remaining <= Math.max(10, maxLength! * 0.2);
  const atLimit = remaining !== null && remaining <= 0;

  return (
    <div className="space-y-1.5">
      <Textarea
        ref={ref}
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={autoResize ? 1 : rows}
        maxLength={maxLength}
        disabled={disabled}
        required={required}
        aria-invalid={!!error}
        aria-describedby={maxLength ? `${id}-counter` : error ? `${id}-error` : undefined}
        className={cn(
          resize === 'none' && 'resize-none',
          resize === 'vertical' && 'resize-y',
          resize === 'horizontal' && 'resize-x',
          resize === 'both' && 'resize',
          autoResize && 'overflow-hidden',
          className,
        )}
      />

      {(maxLength || error) && (
        <div className="flex items-start justify-between gap-2">
          {error ? (
            <p id={`${id}-error`} className="text-destructive text-xs" role="alert">
              {error}
            </p>
          ) : (
            <span />
          )}
          {maxLength && (
            <span
              id={`${id}-counter`}
              className={cn(
                'text-xs tabular-nums',
                atLimit
                  ? 'font-medium text-red-600'
                  : nearLimit
                    ? 'text-amber-600'
                    : 'text-muted-foreground',
              )}
              aria-live="polite"
            >
              {value.length} / {maxLength}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

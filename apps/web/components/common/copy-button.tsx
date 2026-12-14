/**
 * Rôle : **Bouton copier dans le presse-papier** — copie une chaîne
 * avec fallback robuste (`navigator.clipboard` → `execCommand` pour
 * les vieux navigateurs et les contextes HTTP non-localhost), feedback
 * visuel animé (icône copy → check pendant 2 s), et accessibilité
 * complète (`aria-live`, `aria-label`).
 *
 * **3 variantes visuelles** :
 *
 *   1. **`variant="ghost"`** (défaut) — icône seule, transparente, hover
 *      léger. Pour les cellules de tableau, champs de code, IDs.
 *
 *   2. **`variant="outline"`** — bordure visible, icône seule. Pour
 *      les zones plus formelles (fiche détail).
 *
 *   3. **`variant="default"`** — bouton plein (primaire) avec texte.
 *      Pour les actions explicites (« Copier le lien »).
 *
 * ⚠️ **`copied` state — 2 s puis reset** — le retour visuel
 *    (`CheckmarkCircle02Icon` vert + `aria-live="polite"`) dure 2
 *    secondes. Un timer `setTimeout` est stocké dans `useRef` pour
 *    être nettoyé si le composant unmount pendant l'attente (évite
 *    les setState orphelins).
 *
 * ⚠️ **Fallback `document.execCommand('copy')`** — `navigator.clipboard`
 *    est async et requiert un **contexte sécurisé** (HTTPS ou
 *    localhost). En HTTP simple (dev LAN, intranet, preview Vercel en
 *    http), il lève `NotAllowedError`. Fallback : `textarea` invisible
 *    + `select()` + `execCommand('copy')` — deprecated mais fonctionne
 *    partout. **Ne PAS retirer ce fallback** sans vérifier les cibles
 *    de déploiement.
 *
 * ⚠️ **`onCopy` callback** — pour déclencher un toast (« Copié ! ») ou
 *    tracker l'usage. Ne PAS mettre `toast.success` dans ce composant —
 *    il ne connaît pas le contexte (sonner vs autre).
 *
 * ⚠️ **Accessibilité** — `aria-live="polite"` sur un `<span
 *    className="sr-only">` qui annonce « Copié » / « Copier ». Le
 *    bouton lui-même a un `aria-label` traduit. Un lecteur d'écran
 *    perçoit le changement d'état.
 *
 * Dépend de :
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`Copy01Icon`, `CheckmarkCircle02Icon`, `Cancel01Icon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/components/recovery-codes-display.tsx` — copier un code
 *   - `components/common/id-badge.tsx` — copier un UUID
 *   - `features/invoicing/components/invoice-share-button.tsx` — copier un lien
 *   - `components/layout/organization-switcher.tsx` — copier le slug org
 *   - Toute cellule affichant un ID / token / code
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { Cancel01Icon, CheckmarkCircle02Icon, Copy01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/** Variante visuelle du bouton. */
export type CopyButtonVariant = 'ghost' | 'outline' | 'default';

/**
 * Props du `<CopyButton>`.
 */
export interface CopyButtonProps {
  /** Valeur à copier (string, sera convertie via `String()`). */
  value: string;
  /** Variante visuelle (défaut `'ghost'`). */
  variant?: CopyButtonVariant;
  /** Taille du bouton (défaut `'icon-sm'`). */
  size?: 'icon-xs' | 'icon-sm' | 'icon' | 'sm' | 'default';
  /** Label texte affiché à côté de l'icône (variant `'default'`). */
  label?: string;
  /** Classe CSS additionnelle. */
  className?: string;
  /** Callback après copie réussie (ex. `toast.success('Copié !')`). */
  onCopy?: () => void;
  /** Désactiver le bouton. */
  disabled?: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPER — copie robuste
// ════════════════════════════════════════════════════════════════════════════

/**
 * Copie une chaîne dans le presse-papier avec fallback.
 *
 * ⚠️ **Ordre de tentative** :
 *    1. `navigator.clipboard.writeText()` — async, requiert HTTPS.
 *    2. Fallback `execCommand('copy')` — deprecated mais universel.
 *
 * @returns `true` si la copie a réussi, `false` sinon.
 */
async function copyToClipboard(value: string): Promise<boolean> {
  // 1. API moderne (HTTPS / localhost uniquement)
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // NotAllowedError (permissions) ou SecurityError (HTTP) — fallback
    }
  }

  // 2. Fallback execCommand
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Bouton copier dans le presse-papier.
 *
 * @example Icône seule (cellule de tableau)
 *   ```tsx
 *   <CopyButton value={user.id} />
 *   ```
 *
 * @example Avec toast de confirmation
 *   ```tsx
 *   <CopyButton
 *     value={invoice.publicUrl}
 *     onCopy={() => toast.success('Lien copié')}
 *   />
 *   ```
 *
 * @example Bouton plein avec texte
 *   ```tsx
 *   <CopyButton
 *     value={recoveryCode}
 *     variant="default"
 *     size="default"
 *     label="Copier le code"
 *   />
 *   ```
 */
export function CopyButton({
  value,
  variant = 'ghost',
  size = 'icon-sm',
  label,
  className,
  onCopy,
  disabled = false,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup du timer au démontage
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    if (disabled) return;
    // Reset des états
    setFailed(false);
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(true);
      onCopy?.();
    } else {
      setFailed(true);
    }
    // Reset après 2 s
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopied(false);
      setFailed(false);
    }, 2000);
  }, [value, disabled, onCopy]);

  const icon = failed ? Cancel01Icon : copied ? CheckmarkCircle02Icon : Copy01Icon;

  const ariaLabel = failed ? 'Échec de la copie' : copied ? 'Copié' : 'Copier';

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={handleCopy}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        'shrink-0',
        copied && variant !== 'default' && 'text-emerald-600 dark:text-emerald-400',
        failed && 'text-destructive',
        className,
      )}
    >
      <HugeiconsIcon
        icon={icon}
        className={cn(
          'size-4 transition-transform',
          copied && 'motion-safe:scale-110 motion-safe:transition-all',
        )}
        aria-hidden="true"
      />
      {label && <span className="ml-2">{label}</span>}
      {/* Annonce accessible du changement d'état */}
      <span className="sr-only" aria-live="polite">
        {copied && 'Copié dans le presse-papier'}
        {failed && 'Impossible de copier'}
      </span>
    </Button>
  );
}

CopyButton.displayName = 'CopyButton';

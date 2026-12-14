/**
 * Rôle : **Dialog de confirmation** — wrapper de `AlertDialog` shadcn
 * pour les actions destructives ou irréversibles (suppression, logout,
 * révocation de session, désinstallation). Force l'utilisateur à
 * confirmer AVANT d'exécuter l'action.
 *
 * **2 variantes de ton** :
 *
 *   1. **`variant="default"`** — action neutre / positive (confirmer
 *      une publication, valider une écriture). Bouton primaire bleu.
 *
 *   2. **`variant="destructive"`** — action destructrice (supprimer,
 *      révoquer, désactiver). Bouton rouge `destructive` + icône
 *      alerte. À utiliser SYSTÉMATIQUEMENT pour les actions qui
 *      suppriment des données ou révoquent des accès.
 *
 * ⚠️ **`isPending` gèle les boutons** — pendant que la mutation
 *    s'exécute, les deux boutons sont `disabled` et le bouton
 *    primaire affiche un spinner. Évite le double-submit.
 *
 * ⚠️ **Le dialog ne ferme PAS automatiquement** — la décision de
 *    fermer appartient au caller (`onConfirm` async → fermer dans
 *    `onSuccess`). Sinon un échec backend fermerait le dialog et
 *    l'utilisateur ne saurait pas que l'action a échoué. Pattern :
 *    ```tsx
 *    const [open, setOpen] = useState(false);
 *    const delete = useDelete();
 *    <ConfirmDialog
 *      open={open}
 *      onOpenChange={setOpen}
 *      onConfirm={() => delete.mutate(id, { onSuccess: () => setOpen(false) })}
 *      isPending={delete.isPending}
 *      title="Supprimer cet élément ?"
 *      description="Cette action est irréversible."
 *      variant="destructive"
 *    />
 *    ```
 *
 * ⚠️ **`confirmLabel` — action-spécifique** — ne PAS laisser
 *    « Confirmer » par défaut. Passer le verbe de l'action
 *    (« Supprimer », « Révoquer », « Déconnecter »). Améliore la
 *    sécurité perçue et réduit les erreurs.
 *
 * **`children`** — slot de contexte facultatif affiché entre l'en-tête
 * et les actions, par exemple pour montrer l'identité concernée ou le
 * détail d'un accès avant confirmation.
 *
 * **`size="comfortable"`** — augmente modérément l’espace du dialogue.
 * Sa largeur s’adapte au contenu jusqu’à une limite responsive; les mots
 * longs sont renvoyés à la ligne et le contenu ne crée pas de défilement
 * horizontal.
 *
 * ⚠️ **Accessibilité** — `AlertDialog` shadcn gère `role="alertdialog"`,
 *    `aria-labelledby`, `aria-describedby`, piège de focus, `Escape`
 *    et clic hors dialog. **Ne PAS réimplémenter** — utiliser
 *    `AlertDialog` + cette wrapper.
 *
 * Dépend de :
 *   - `@workspace/ui/components/alert-dialog` (`AlertDialog`,
 *     `AlertDialogContent`, `AlertDialogHeader`, `AlertDialogTitle`,
 *     `AlertDialogDescription`, `AlertDialogFooter`,
 *     `AlertDialogCancel`, `AlertDialogAction`)
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`Alert02Icon`, `Loading03Icon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/components/unlink-oauth-button.tsx` — délier provider
 *   - `features/auth/components/revoke-session-button.tsx` — révoquer session
 *   - `features/auth/components/logout-button.tsx` — confirmer logout
 *   - `features/invoicing/components/delete-invoice-button.tsx`
 *   - Toute action destructive du projet
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { Alert02Icon, Loading03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ReactNode } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@workspace/ui/components/alert-dialog';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/** Ton visuel de l'action. */
export type ConfirmDialogVariant = 'default' | 'destructive';
export type ConfirmDialogSize = 'default' | 'comfortable';

/**
 * Props du `<ConfirmDialog>`.
 */
export interface ConfirmDialogProps {
  /** Contrôle l'ouverture (controlled). */
  open: boolean;
  /** Callback d'ouverture/fermeture (Escape, clic hors dialog, X). */
  onOpenChange: (open: boolean) => void;
  /** Callback du bouton « Confirmer ». Retourne une Promise (async). */
  onConfirm: () => void | Promise<void>;
  /** Titre principal (obligatoire — `aria-labelledby`). */
  title: string;
  /** Description optionnelle — conséquence de l'action. */
  description?: ReactNode;
  /** Contenu contextualisé optionnel affiché entre la description et les actions. */
  children?: ReactNode;
  /** Libellé du bouton primaire (défaut `'Confirmer'`). */
  confirmLabel?: string;
  /** Libellé du bouton secondaire (défaut `'Annuler'`). */
  cancelLabel?: string;
  /** Ton visuel (défaut `'default'`). */
  variant?: ConfirmDialogVariant;
  /** Densité visuelle du dialogue (défaut `'default'`). */
  size?: ConfirmDialogSize;
  /** `true` pendant la mutation — désactive les boutons + spinner. */
  isPending?: boolean;
  /** Classe CSS additionnelle sur `AlertDialogContent`. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Dialog de confirmation pour actions destructives.
 *
 * @example Supprimer une session
 *   ```tsx
 *   const [open, setOpen] = useState(false);
 *   const revoke = useRevokeSession();
 *   <Button variant="destructive" onClick={() => setOpen(true)}>
 *     Révoquer
 *   </Button>
 *   <ConfirmDialog
 *     open={open}
 *     onOpenChange={setOpen}
 *     onConfirm={() => revoke.mutate(id, { onSuccess: () => setOpen(false) })}
 *     isPending={revoke.isPending}
 *     title="Révoquer cette session ?"
 *     description="L'appareil sera déconnecté immédiatement."
 *     confirmLabel="Révoquer"
 *     variant="destructive"
 *   />
 *   ```
 *
 * @example Confirmer une action positive
 *   ```tsx
 *   <ConfirmDialog
 *     open={open}
 *     onOpenChange={setOpen}
 *     onConfirm={handlePublish}
 *     title="Publier cette facture ?"
 *     description="Elle sera visible par le client et ne pourra plus être modifiée."
 *     confirmLabel="Publier"
 *     variant="default"
 *   />
 *   ```
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  children,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  variant = 'default',
  size = 'comfortable',
  isPending = false,
  className,
}: ConfirmDialogProps) {
  const isDestructive = variant === 'destructive';
  const isComfortable = size === 'comfortable';
  const comfortableControlClass = isComfortable ? 'h-10 min-w-20 px-3' : undefined;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        overlayClassName="z-[10000] bg-black/35 backdrop-blur-md"
        className={cn(
          'z-101000 wrap-anywhere w-fit min-w-0 max-w-[calc(100vw-2rem)] overflow-x-hidden',
          isComfortable && 'gap-4 p-5 sm:max-w-md',
          className,
        )}
      >
        <AlertDialogHeader>
          {isDestructive && (
            <div
              className="bg-destructive/10 text-destructive mb-2 flex size-10 items-center justify-center rounded-full"
              aria-hidden="true"
            >
              <HugeiconsIcon icon={Alert02Icon} className="size-5" />
            </div>
          )}
          <AlertDialogTitle className={cn(isComfortable && 'text-lg font-semibold sm:text-xl')}>
            {title}
          </AlertDialogTitle>
          {description && (
            <AlertDialogDescription className={cn(isComfortable && 'text-sm leading-6')}>
              {description}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel className={comfortableControlClass} disabled={isPending}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              // Empêche la fermeture automatique — le caller décide
              // (onConfirm peut échouer, on veut garder le dialog ouvert).
              e.preventDefault();
              void onConfirm();
            }}
            disabled={isPending}
            className={cn(
              comfortableControlClass,
              isDestructive && 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
            )}
          >
            {isPending && (
              <HugeiconsIcon
                icon={Loading03Icon}
                className="size-4 motion-safe:animate-spin"
                aria-hidden="true"
              />
            )}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

ConfirmDialog.displayName = 'ConfirmDialog';

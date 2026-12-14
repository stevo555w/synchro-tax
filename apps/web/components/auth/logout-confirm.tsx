/**
 * Rôle : **Confirmation de déconnexion** — wrapper de bouton qui
 * intercepte le clic sur `children`, ouvre un `<ConfirmDialog>` de
 * confirmation, puis déclenche `useLogout` sur confirmation.
 *
 * **Pattern d'usage** — passer l'élément déclencheur en `children` :
 *
 *   ```tsx
 *   <LogoutConfirm>
 *     <Button variant="ghost">
 *       <LogOutIcon /> Se déconnecter
 *     </Button>
 *   </LogoutConfirm>
 *   ```
 *
 *   Le composant :
 *     1. `cloneElement(children, { onClick })` — ajoute un `onClick`
 *        qui préserve celui fourni par le caller (chaînage) et ouvre
 *        le dialog.
 *     2. Rend `<ConfirmDialog variant="destructive">` avec les libellés
 *        traduits par défaut (`auth.logout.*`) ou surchargés via props.
 *     3. Sur confirm → `useLogout().logoutAsync({ reason })` :
 *        - `onSettled` (dans `useLogout`) nettoie le cache, reset le
 *          `AuthProvider` et remplace la route par `/logout`.
 *        - Si le serveur ne confirme pas, `/logout` propose une nouvelle
 *          tentative avec un état transmis en mémoire, sans paramètre URL.
 *        - Le dialog se ferme (`setOpen(false)` dans `finally`)
 *          même si `useLogout` a déjà navigué (sécurité anti-flash).
 *
 * **Pourquoi pas de flow séparé (`logout-flow.tsx`)** :
 *
 *   - Le composant encapsule TOUT le comportement (dialog + mutation +
 *     cleanup + navigation). Un flow externe n'apporterait RIEN — le
 *     `useLogout` gère déjà le cleanup + redirect via `onSettled`.
 *   - Le caller n'a qu'un seul élément à monter (`<LogoutConfirm>`),
 *     ce qui le rend trivialement réutilisable dans :
 *       - un bouton de sidebar (`features/layout/app-sidebar.tsx`) ;
 *       - un item de dropdown user-menu (`components/layout/user-menu.tsx`) ;
 *       - un bouton de footer (`components/layout/site-footer.tsx`).
 *
 * **Gestion du chargement — `isPending`** :
 *
 *   - Pendant la mutation, `useLogout().isPending === true`.
 *   - Le `<ConfirmDialog>` reçoit `isPending`, ce qui :
 *       - désactive les 2 boutons (cancel + confirm) — empêche le
 *         double-clic ;
 *       - remplace le label du bouton confirm par un spinner
 *         (`Loading03Icon` animé) + le texte reste le même.
 *   - Le trigger (`children`) reste cliquable pendant `isPending`
 *     (rare — le dialog est ouvert donc le trigger est caché).
 *
 * **Gestion du dialog — pattern contrôlé** :
 *
 *   - `open` est un `useState` interne (aucun prop `open`/`onOpenChange`
 *     exposé au caller). Le caller n'a PAS à gérer l'état du dialog.
 *   - `onOpenChange` (Escape, clic hors dialog, X, bouton Annuler) est
 *     branché sur `setOpen` — fermeture standard sans effet de bord.
 *   - `onConfirm` est async — le dialog ne se ferme qu'APRÈS la
 *     résolution de la mutation (`finally { setOpen(false); }`).
 *
 * ⚠️ **`cloneElement` + chaînage `onClick`** — si `children` fournit
 *    déjà un `onClick` (ex. un bouton qui ferme un dropdown parent),
 *    il est appelé AVANT `setOpen(true)`. Ne PAS casser le
 *    comportement du caller (ex. `<DropdownMenuItem onClick={closeMenu}>`).
 *
 * ⚠️ **`e.preventDefault()`** — empêche la navigation par défaut si
 *    `children` est un `<Link>` (Next.js) ou `<a>` (anchor). Sans
 *    ça, cliquer sur le trigger naviguerait AVANT que le dialog ne
 *    s'ouvre. Inoffensif sur `<button>` (aucune navigation par
 *    défaut).
 *
 * ⚠️ **`onConfirm` async + `finally { setOpen(false) }`** — la
 *    fermeture du dialog est garantie même si :
 *      - `logoutAsync` throw (réseau, 5xx) — `onSettled` a nettoyé le
 *        cache local et laisse l'écran de reprise visible ;
 *      - `useLogout` a déjà navigué — `router.replace('/logout')` démonte
 *        le composant entier, `setOpen(false)` est un no-op safe.
 *
 * ⚠️ **`reason` — audit trail** — string optionnelle transmise à
 *    `authApi.logout({ reason })` et journalisée dans
 *    `user_sessions.revocation_reason`. Valeurs recommandées :
 *      - `'user_logout'` (défaut) — clic manuel ;
 *      - `'session_expired'` (depuis `use-refresh`) ;
 *      - `'security_concern'` (page de paramètres sécurité) ;
 *      - `'admin_revoked'` (kick admin — cas rare, géré ailleurs).
 *    Si `undefined`, aucun `reason` n'est transmis (cas normal).
 *
 * ⚠️ **`children` — bouton/Link uniquement** — doit accepter `onClick`
 *    (MouseEvent). Fonctionne avec :
 *      - `<Button>` (shadcn) ;
 *      - `<button>` natif ;
 *      - `<Link>` / `<a>` ;
 *      - tout composant qui accepte `onClick`.
 *
 *    ⚠️ **NE FONCTIONNE PAS avec `<DropdownMenuItem>`** (Radix) qui
 *       utilise `onSelect` (pas `onClick`) et démonte son contenu
 *       au clic. Pour un menu déroulant, utiliser le pattern :
 *
 *       ```tsx
 *       const [logoutOpen, setLogoutOpen] = useState(false);
 *       <DropdownMenu>
 *         <DropdownMenuItem onSelect={() => setLogoutOpen(true)}>
 *           Se déconnecter
 *         </DropdownMenuItem>
 *       </DropdownMenu>
 *       <LogoutConfirm open={logoutOpen} onOpenChange={setLogoutOpen}>
 *         <span />  {/* trigger caché — ouvert via state _/}
 *       </LogoutConfirm>
 *       ```
 *
 *       (Voir section "Controlled mode" dans JSDoc du composant.)
 *
 * ⚠️ **i18n — clés par défaut** — le composant lit
 *    `auth.logout.*` pour les libellés. Toutes les props textuelles
 *    sont optionnelles et surchargent les valeurs par défaut :
 *      - `auth.logout.confirmTitle`    → `title`
 *      - `auth.logout.confirmDescription` → `description`
 *      - `auth.logout.confirmButton`   → `confirmLabel`
 *      - `auth.logout.cancelButton`    → `cancelLabel`
 *
 *    Permet l'usage dans des contextes spécifiques (ex. dialog admin
 *    « Révoquer toutes les sessions ») sans dupliquer les clés i18n.
 *
 * ⚠️ **`variant="destructive"`** — le dialog de logout est TOUJOURS
 *    `destructive` (icône `Alert02Icon` rouge + bouton confirm rouge).
 *    Le logout est une action "négative" dans la hiérarchie UX :
 *    elle coupe l'accès à toutes les données protégées par RLS.
 *    Cohérent avec `ConfirmDialog` (voir JSDoc du composant).
 *
 * ⚠️ **Aucun state global** — le composant ne touche PAS à
 *    `useAuth`, `setSession`, ni au cache TanStack Query. Tout est
 *    fait par `useLogout().onSettled`. Le composant est
 *    purement "UI + trigger".
 *
 * ⚠️ **Pas de navigation ici** — le remplacement de route est géré par
 *    `useLogout`. Si un jour la logique change (ex. redirect vers
 *    `/` au lieu de l'écran de transition), la modification se fait à UN seul
 *    endroit (`use-logout.ts`), pas dans les N call sites.
 *
 * Dépend de :
 *   - `react` (`cloneElement`, `useState`, `MouseEvent`,
 *     `ReactElement`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/components/common/confirm-dialog` (`ConfirmDialog`)
 *   - `@/features/auth/hooks/auth/use-logout` (`useLogout`)
 *
 * Utilisé par :
 *   - `components/layout/user-menu.tsx` — item « Se déconnecter »
 *   - `features/layout/app-sidebar.tsx` — bouton footer sidebar
 *   - `components/layout/site-header.tsx` — bouton logout header
 *   - `features/account/components/security-actions.tsx` — actions sécurité
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_sessions.revoked_at, revocation_reason)
 */

'use client';

import { cloneElement, useState, type MouseEvent, type ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { useLogout } from '@/features/auth/hooks/auth/use-logout';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Élément déclencheur — doit accepter `onClick`.
 *
 * ⚠️ **`MouseEvent` (pas `MouseEvent<HTMLButtonElement>`)** — on ne
 *    sait PAS à l'avance quel élément sera passé (button, a, div
 *    custom). Un `MouseEvent` générique est compatible avec tous.
 *
 * ⚠️ **`onClick` optionnel** — si `children` n'en fournit pas, le
 *    composant en ajoute un sans crash (`children.props.onClick?.(e)`).
 */
type TriggerElement = ReactElement<{ onClick?: (e?: MouseEvent) => void }>;

/**
 * Props du `<LogoutConfirm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le composant est
 *    utilisé dans plusieurs contexts (sidebar, header, dropdown).
 *    Chaque prop doit être auto-documentée.
 */
export interface LogoutConfirmProps {
  /**
   * Élément déclencheur — bouton, lien, ou tout composant acceptant
   * `onClick`. Le composant ajoute un `onClick` qui ouvre le dialog
   * de confirmation (voir `cloneElement` dans le corps).
   *
   * ⚠️ **`onClick` du children est CHAÎNÉ** — si le caller fournit
   *    déjà un handler (ex. fermer un dropdown parent), il est appelé
   *    AVANT `setOpen(true)`. Ne PAS casser le comportement du caller.
   *
   * ⚠️ **`e.preventDefault()` est appliqué** — empêche la navigation
   *    par défaut si `children` est un `<Link>` ou `<a>`. Inoffensif
   *    sur `<button>`.
   */
  children: TriggerElement;

  /**
   * Raison du logout — journalisée dans
   * `user_sessions.revocation_reason` pour l'audit trail.
   *
   * ⚠️ **Valeurs recommandées** :
   *    - `'user_logout'` (défaut) — clic manuel sur le bouton ;
   *    - `'session_expired'` — logout forcé depuis `use-refresh` ;
   *    - `'security_concern'` — page paramètres sécurité ;
   *    - `'admin_revoked'` — kick admin (rare).
   *
   * ⚠️ **`undefined`** — aucun `reason` n'est transmis (`authApi.logout(undefined)`).
   *    Cas normal si le caller ne se soucie pas de l'audit.
   */
  reason?: string;

  /**
   * Titre du dialog. Défaut : `t('auth.logout.confirmTitle')`.
   *
   * ⚠️ Surcharger pour des contexts spécifiques (ex. dialog admin
   *    « Révoquer toutes les sessions »).
   */
  title?: string;

  /**
   * Description du dialog (sous le titre). Défaut :
   * `t('auth.logout.confirmDescription')`.
   *
   * ⚠️ `ReactNode` — permet d'inclure un lien (« En savoir plus »),
   *    une mise en gras, etc. Le ConfirmDialog l'enveloppe dans
   *    `<AlertDialogDescription>`.
   */
  description?: React.ReactNode;

  /**
   * Libellé du bouton confirm. Défaut : `t('auth.logout.confirmButton')`.
   *
   * ⚠️ **Ne PAS laisser « Confirmer » par défaut** — passer le verbe
   *    de l'action (« Se déconnecter », « Déconnecter ») améliore la
   *    sécurité perçue.
   */
  confirmLabel?: string;

  /**
   * Libellé du bouton cancel. Défaut : `t('auth.logout.cancelButton')`.
   */
  cancelLabel?: string;

  /**
   * Classe CSS additionnelle sur `AlertDialogContent` — utile pour
   * ajuster la largeur ou le spacing du dialog.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Bouton de déconnexion avec dialog de confirmation.
 *
 * @example Bouton simple (sidebar footer, header)
 *   ```tsx
 *   import { LogOutIcon } from '@hugeicons/core-free-icons';
 *
 *   <LogoutConfirm>
 *     <Button variant="ghost">
 *       <LogOutIcon /> Se déconnecter
 *     </Button>
 *   </LogoutConfirm>
 *   ```
 *
 * @example Avec reason pour l'audit
 *   ```tsx
 *   <LogoutConfirm reason="user_logout">
 *     <Button variant="destructive">Se déconnecter</Button>
 *   </LogoutConfirm>
 *   ```
 *
 * @example Textes personnalisés (dialog admin)
 *   ```tsx
 *   <LogoutConfirm
 *     reason="admin_revoked"
 *     title="Révoquer toutes les sessions ?"
 *     description="Tous les appareils connectés seront déconnectés."
 *     confirmLabel="Révoquer"
 *   >
 *     <Button variant="destructive">Révoquer</Button>
 *   </LogoutConfirm>
 *   ```
 *
 * @example Usage dans un dropdown (mode controlled)
 *   ```tsx
 *   // ⚠️ DropdownMenuItem utilise `onSelect` (pas `onClick`),
 *   // on doit donc ouvrir le dialog via state contrôlé.
 *   const [logoutOpen, setLogoutOpen] = useState(false);
 *
 *   <DropdownMenu>
 *     <DropdownMenuTrigger asChild>
 *       <Button variant="ghost">{user.fullName}</Button>
 *     </DropdownMenuTrigger>
 *     <DropdownMenuContent>
 *       <DropdownMenuItem>Mon profil</DropdownMenuItem>
 *       <DropdownMenuItem
 *         onSelect={(e) => {
 *           e.preventDefault();  // empêche le dropdown de fermer
 *           setLogoutOpen(true);
 *         }}
 *         className="text-destructive"
 *       >
 *         Se déconnecter
 *       </DropdownMenuItem>
 *     </DropdownMenuContent>
 *   </DropdownMenu>
 *
 *   <LogoutConfirm
 *     // Trigger caché — jamais cliqué directement
 *     // Le dialog est ouvert via le state contrôlé ci-dessus.
 *   >
 *     <span className="sr-only" aria-hidden />
 *   </LogoutConfirm>
 *   ```
 *
 *   *(Note : ce pattern "controlled" n'est pas encore supporté par
 *   les props actuelles. Si nécessaire, ajouter `open`/`onOpenChange`
 *   optionnels au composant — pour l'instant, utiliser `<Button>` au
 *   lieu de `<DropdownMenuItem>` dans les dropdowns.)*
 */
export function LogoutConfirm({
  children,
  reason,
  title,
  description,
  confirmLabel,
  cancelLabel,
  className,
}: LogoutConfirmProps) {
  const t = useTranslations('auth.logout');

  // ── State interne — dialog ouvert/fermé ──────────────────────────
  //
  // ⚠️ **Pas exposé au caller** — le composant gère l'état lui-même.
  //    Pour un usage contrôlé (dropdown), voir la note dans la JSDoc
  //    d'exemple (pattern à ajouter si besoin).
  const [open, setOpen] = useState(false);

  // ── Hook de logout — mutation + cleanup + transition ─────────────
  //
  // ⚠️ **`logoutAsync`** (pas `logout`) — on doit pouvoir `await` la
  //    résolution pour fermer le dialog proprement. `logout`
  //    (fire-and-forget) ne permet pas de synchroniser la fermeture.
  //
  // ⚠️ **`isPending`** — passé à `<ConfirmDialog>` pour désactiver
  //    les boutons + afficher le spinner pendant la mutation.
  const { logoutAsync, isPending } = useLogout();

  // ── Soumission — appel mutation + fermeture dialog ───────────────
  //
  // ⚠️ **`try/catch/finally`** — `logoutAsync` peut throw (réseau,
  //    5xx), mais `useLogout.onSettled` a DÉJÀ nettoyé le cache local
  //    et affiché la route de reprise. Le catch est silencieux; le
  //    message et la nouvelle tentative sont gérés par cette route.
  //
  // ⚠️ **`setOpen(false)` dans `finally`** — même si `useLogout` a
  //    déjà navigué (`router.replace('/logout')` démonte le composant),
  //    `setOpen(false)` est un no-op safe. Protège contre les cas où
  //    la navigation est retardée (Next.js slow route transition).
  const handleConfirm = async () => {
    try {
      await logoutAsync(reason ? { reason } : undefined);
    } catch {
      // Silencieux — l'écran de reprise affichera la nouvelle tentative.
    } finally {
      setOpen(false);
    }
  };

  // ── Trigger — clone children + onClick pour ouvrir le dialog ────
  //
  // ⚠️ **`cloneElement`** — préserve toutes les props du children
  //    (variant, size, className, etc.) et ajoute `onClick`. Ne PAS
  //    wrapper dans un `<span>` (casserait l'accessibilité : le
  //    bouton deviendrait un bouton dans un bouton).
  //
  // ⚠️ **Chaînage `onClick`** — si `children.props.onClick` existe
  //    (ex. fermeture d'un dropdown parent), il est appelé AVANT
  //    `setOpen(true)`. Respecte le comportement du caller.
  //
  // ⚠️ **`e?.preventDefault()`** — empêche la navigation par défaut
  //    si children est `<Link>` ou `<a>`. Inoffensif sur `<button>`.
  const trigger = cloneElement(children, {
    onClick: (e?: MouseEvent) => {
      children.props.onClick?.(e);
      e?.preventDefault();
      setOpen(true);
    },
  });

  // ── Rendu — trigger + dialog ─────────────────────────────────────
  return (
    <>
      {trigger}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        onConfirm={handleConfirm}
        title={title ?? t('confirmTitle')}
        description={description ?? t('confirmDescription')}
        confirmLabel={confirmLabel ?? t('confirmButton')}
        cancelLabel={cancelLabel ?? t('cancelButton')}
        variant="destructive"
        size="comfortable"
        isPending={isPending}
        className={className}
      />
    </>
  );
}

LogoutConfirm.displayName = 'LogoutConfirm';

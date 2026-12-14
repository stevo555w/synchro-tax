/**
 * Rôle : **Menu utilisateur** — déclencheur avatar + nom + email +
 * `<DropdownMenu>` à **navigation inline** : 3 vues (`main` /
 * `locale` / `theme`) qui se remplacent **dans le même panneau** avec
 * une **transition horizontale** (swipe de fenêtre complète, comme
 * un carousel de pages).
 *
 * **Structure de la vue `main`** (défaut à l'ouverture) :
 *   - En-tête (avatar + nom + email) ;
 *   - Séparateur ;
 *   - Profil / Préférences / Sécurité (navigation) ;
 *   - Séparateur ;
 *   - **Langue** (valeur actuelle, chevron) → clic = vue `locale` ;
 *   - **Thème** (valeur actuelle, chevron) → clic = vue `theme` ;
 *   - Séparateur ;
 *   - Se déconnecter (destructive).
 *
 * **Vue `locale`** :
 *   - `← Retour` ;
 *   - Liste des langues (drapeau + label natif + checkmark si active) ;
 *     clic → navigation immédiate (`router.replace`) → menu fermé.
 *
 * **Vue `theme`** :
 *   - `← Retour` ;
 *   - Clair / Sombre / Système (icône + label + checkmark) ;
 *     clic → `setTheme()` ET reste sur la vue `theme` (comparaison
 *     rapide). `Retour` revient au `main`, clic ailleurs ferme.
 *
 * ⚠️ **Animation horizontale — `AnimatePresence mode="popLayout"`** —
 *    les vues glissent latéralement (swipe de fenêtre), PAS de
 *    collapse vertical. `popLayout` sort la vue qui part du flow
 *    (position: absolute) pour que la vue qui entre détermine la
 *    hauteur du panneau. Les deux glissent simultanément :
 *
 *    - **Navigation forward** (`main` → `locale`/`theme`) :
 *        • vue sortante : `x: 0 → -100%` (glisse vers la gauche) ;
 *        • vue entrante : `x: +100% → 0` (glisse depuis la droite).
 *    - **Navigation back** (`locale`/`theme` → `main`) :
 *        • vue sortante : `x: 0 → +100%` (glisse vers la droite) ;
 *        • vue entrante : `x: -100% → 0` (glisse depuis la gauche).
 *
 *    **Durées** (~240ms, courbe `ease-out-quart`) :
 *      - `x` 240ms `cubic-bezier(0.32, 0.72, 0, 1)` (swipe fluide) ;
 *      - `opacity` 150ms `easeOut` (fondu léger sur la sortie).
 *    Le fade masque le clipping résiduel quand les hauteurs diffèrent
 *    (main ≈ 400px, locale ≈ 300px) — `popLayout` + `overflow: hidden`
 *    sur le conteneur garantit une découpe propre.
 *
 * ⚠️ **Pas de `onSelect` — TypeScript base-ui strict** — les
 *    `DropdownMenuItem` de base-ui exposent
 *    `onSelect?: (event: BaseUIEvent<SyntheticEvent<HTMLDivElement>>) => void`,
 *    et le paramètre n'est pas `Event` (incompatible avec l'ancien
 *    `(e: Event) => e.preventDefault()`). Le pattern retenu utilise :
 *      - `closeOnClick={false}` pour empêcher la fermeture auto ;
 *      - `onClick={() => setView(...)}` pour l'action.
 *    **Aucun `onSelect`** n'est posé → plus d'erreur TS2322. Base-ui
 *    respecte `closeOnClick={false}` indépendamment du handler de
 *    clic.
 *
 * ⚠️ **`useSyncExternalStore` — hydration-safe `mounted`** — `next-themes`
 *    retourne `undefined` pour `theme` au premier render SSR. Le
 *    pattern `useEffect + setMounted(true)` déclenche
 *    `react-hooks/set-state-in-effect` (ESLint). Remplacement par :
 *    ```tsx
 *    const mounted = useSyncExternalStore(
 *      () => () => {},  // subscribe no-op
 *      () => true,       // getSnapshot (client)
 *      () => false,      // getServerSnapshot (SSR)
 *    );
 *    ```
 *    `false` au SSR, `true` après hydratation. Aucun `useEffect`,
 *    aucune cascade de renders.
 *
 * ⚠️ **Reset de la vue à la fermeture** — `handleOpenChange(false)`
 *    remet `view = 'main'`. Sans ça, un utilisateur qui ferme en
 *    étant dans la vue `locale` rouvrirait sur cette vue (déroutant).
 *
 * ⚠️ **Séparateurs full-width** — `-mx-2` compense le padding
 *    horizontal (`p-2`), séparateurs flush avec les bords (visuellement
 *    « centrés »). Sans `-mx-*`, ils restent inset de 8px (asymétrie).
 *
 * ⚠️ **Hauteurs uniformes — `h-10` partout** — tous les items (nav,
 *    entrées langue/thème, retours, options) font `h-10` (40px). Le
 *    swipe horizontal ne produit pas de « saut vertical » dans une
 *    même vue, mais l'inter-vue peut avoir des hauteurs différentes
 *    (géré par `popLayout`).
 *
 * ⚠️ **i18n** — tous les textes via `next-intl` :
 *    - `common.userMenu.*` (myProfile, preferences, security,
 *      logout, logoutTitle, logoutDescription, cancel, loading) ;
 *    - `navigation.language` (label « Langue ») ;
 *    - `common.theme.*` (label, light, dark, system) ;
 *    - `common.actions.back` (label « Retour »).
 *    Aucun hardcode FR/EN.
 *
 * ⚠️ **Locale change — preserve query string** — les pages auth
 *    transportent parfois `?error=`, `?token=`, `?email=` dans
 *    l'URL. Le changement de langue PRÉSERVE cette query string :
 *    `router.replace(`${pathname}${search}`, { locale: code })`.
 *    Sinon, perte du contexte (MFA, verify, reset…).
 *
 * ⚠️ **Theme change — reste sur la vue `theme`** — `setTheme(mode)`
 *    sans fermer, sans revenir à `main`. L'utilisateur compare les 3
 *    thèmes avant de choisir. `Retour` revient à `main`.
 *
 * ⚠️ **Hydratation `next-themes`** — tant que `mounted === false`
 *    (SSR), l'icône/valeur de thème affichée est `'system'` par
 *    défaut. Après montage, l'icône réelle (Sun/Moon/Computer)
 *    apparaît sans mismatch.
 *
 * ⚠️ **Recommandation header** — retirer `<LocaleSwitcher>` du
 *    header (déjà dans ce menu) ; **garder `<ThemeToggle>`** dans
 *    le header pour l'accessibilité (accès rapide sans ouvrir le
 *    menu utilisateur).
 *
 * Dépend de :
 *   - `next-themes` (`useTheme`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `react` (`useMemo`, `useState`, `useSyncExternalStore`)
 *   - `framer-motion` (`AnimatePresence`, `motion`)
 *   - `@/i18n/navigation` (`usePathname`, `useRouter`)
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@/lib/constants/config` (`LOCALES`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `@/features/auth/hooks/auth/use-logout` (`useLogout`)
 *   - `@/components/common/confirm-dialog` (`ConfirmDialog`)
 *   - `@workspace/ui/components/{avatar,button,dropdown-menu}`
 *   - `@hugeicons/core-free-icons` (`ArrowLeft01Icon`, `Checkmark`,
 *     `ChevronDownIcon`, `ChevronsDownUpIcon`, `ComputerIcon`, `LanguageCircleIcon`,
 *     `LogOutIcon`, `Moon02Icon`, `Settings01Icon`, `Shield01Icon`,
 *     `Sun03Icon`, `UserCircleIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-header.tsx` — `<UserMenu side="bottom" />`
 *   - `components/layout/app-sidebar.tsx` (footer) —
 *     ouverture latérale sur desktop, au-dessus sur mobile
 *   - `components/layout/public-site-header.tsx` (si authentifié) —
 *     `<UserMenu variant="compact" side="bottom" />`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 */

'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import { useLocale, useTranslations } from 'next-intl';
import { AnimatePresence, motion } from 'framer-motion';

import {
  ArrowLeft01Icon,
  Checkmark,
  ChevronDownIcon,
  ChevronsDownUpIcon,
  ComputerIcon,
  LanguageCircleIcon,
  LogOutIcon,
  Moon02Icon,
  Settings01Icon,
  Shield01Icon,
  Sun03Icon,
  UserCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { useLogout } from '@/features/auth/hooks/auth/use-logout';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { LOCALES } from '@/lib/constants/config';
import { useAuth } from '@/providers/auth-provider';
import { Avatar, AvatarFallback } from '@workspace/ui/components/avatar';
import { Button } from '@workspace/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@workspace/ui/components/dropdown-menu';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du trigger.
 */
export type UserMenuVariant = 'default' | 'compact';

/**
 * Taille du trigger (variant `default` uniquement).
 */
export type UserMenuSize = 'md' | 'lg';

/**
 * Côté d'ouverture du dropdown.
 */
export type UserMenuSide = 'top' | 'bottom' | 'left' | 'right';

/**
 * Vue interne du menu — state machine à 3 états.
 *
 *   - `'main'`   — vue principale (nav + entrées langue/thème + logout) ;
 *   - `'locale'` — liste des langues avec retour ;
 *   - `'theme'`  — liste des thèmes avec retour.
 */
type UserMenuView = 'main' | 'locale' | 'theme';

/**
 * Mode de thème (aligné sur `next-themes`).
 */
type ThemeMode = 'light' | 'dark' | 'system';

/**
 * Props du `<UserMenu>`.
 */
export interface UserMenuProps {
  /** Variante visuelle (défaut `'default'`). */
  variant?: UserMenuVariant;

  /** Taille du trigger (défaut `'md'`). Ignorée pour `compact`. */
  size?: UserMenuSize;

  /** Côté d'ouverture du dropdown (défaut `'bottom'`). */
  side?: UserMenuSide;

  /** Alignement horizontal du dropdown (défaut `'end'`). */
  align?: 'start' | 'center' | 'end';

  /** Afficher l'item « Préférences » (défaut `true`). */
  showPreferences?: boolean;

  /** Afficher l'item « Sécurité » (défaut `true`). */
  showSecurity?: boolean;

  /** Afficher l'entrée langue (défaut `true`). */
  showLocaleSwitcher?: boolean;

  /** Afficher l'entrée thème (défaut `true`). */
  showThemeSwitcher?: boolean;

  /** Raison du logout (audit). Défaut `'user_logout'`. */
  logoutReason?: string;

  /** Classe CSS additionnelle sur le trigger. */
  className?: string;

  /** Classe CSS additionnelle sur le `<DropdownMenuContent>`. */
  contentClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/** Modes de thème (ordre : clair → sombre → système). */
const THEMES: readonly ThemeMode[] = ['light', 'dark', 'system'] as const;

/** Mapping icône par mode. */
const THEME_ICONS: Record<ThemeMode, IconSvgElement> = {
  light: Sun03Icon,
  dark: Moon02Icon,
  system: ComputerIcon,
};

/** Classes trigger (variant `default`). */
const TRIGGER_SIZE_CLASSES: Record<UserMenuSize, string> = {
  md: 'h-14 gap-3 rounded-lg px-2',
  lg: 'h-16 gap-3 rounded-lg px-3',
};

/** Classes avatar (variant `default`). */
const AVATAR_SIZE_CLASSES: Record<UserMenuSize, string> = {
  md: 'size-10',
  lg: 'size-12',
};

/** Classes nom. */
const NAME_SIZE_CLASSES: Record<UserMenuSize, string> = {
  md: 'text-sm',
  lg: 'text-base',
};

/** Classes email. */
const EMAIL_SIZE_CLASSES: Record<UserMenuSize, string> = {
  md: 'text-xs',
  lg: 'text-sm',
};

/** Largeur dropdown. */
const CONTENT_WIDTH_CLASSES: Record<UserMenuSize, string> = {
  md: 'w-72',
  lg: 'w-72',
};

/**
 * Transitions horizontales — pattern swipe.
 *
 * ⚠️ **`cubic-bezier(0.32, 0.72, 0, 1)`** — ease-out-quart, courbe
 *    recommandée pour les swipes de panneaux (iOS, Material Design).
 *    Départ rapide, arrivée douce. Réduire à `easeInOut` produit un
 *    effet « mécanique » ; augmenter à `[0.5, 0, 0.5, 1]` produit un
 *    effet « flottant ».
 */
const SWIPE_TRANSITION = {
  x: { duration: 0.24, ease: [0.32, 0.72, 0, 1] as const },
  opacity: { duration: 0.15, ease: 'easeOut' as const },
};

/**
 * Variants de swipe horizontal — direction-aware.
 *
 * ⚠️ **`direction > 0` (forward)** — main → locale/theme :
 *    - entrée : de droite (`x: 100%`) → centre (`0`) ;
 *    - sortie : du centre (`0`) → gauche (`-100%`).
 *
 * ⚠️ **`direction < 0` (back)** — locale/theme → main :
 *    - entrée : de gauche (`x: -100%`) → centre (`0`) ;
 *    - sortie : du centre (`0`) → droite (`100%`).
 */
const slideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? '100%' : '-100%',
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? '-100%' : '100%',
    opacity: 0,
  }),
};

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/** Initiales d'un nom (2 chars max). */
function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/** Type guard `ThemeMode`. */
function isThemeMode(value: string | undefined): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

/**
 * Subscribe no-op pour `useSyncExternalStore` — jamais appelé (pas de
 * source externe qui change).
 */
const emptySubscribe = () => () => {};

/** Snapshot client (`mounted === true`). */
const getClientSnapshot = () => true;

/** Snapshot serveur (`mounted === false`). */
const getServerSnapshot = () => false;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Menu utilisateur avec navigation inline — 3 vues, swipe horizontal.
 *
 * @example Header desktop
 *   ```tsx
 *   <UserMenu side="bottom" align="end" />
 *   ```
 *
 * @example Sidebar footer
 *   ```tsx
 *   <UserMenu size="lg" side="right" align="end" />
 *   ```
 *
 * @example Header compact (avatar seul, 36 px)
 *   ```tsx
 *   <UserMenu variant="compact" side="bottom" align="end" />
 *   ```
 */
export function UserMenu({
  variant = 'default',
  size = 'md',
  side = 'bottom',
  align = 'end',
  showPreferences = true,
  showSecurity = true,
  showLocaleSwitcher = true,
  showThemeSwitcher = true,
  logoutReason = 'user_logout',
  className,
  contentClassName,
}: UserMenuProps) {
  const { session } = useAuth();
  const t = useTranslations('common.userMenu');
  const navT = useTranslations('navigation');
  const themeT = useTranslations('common.theme');
  const actionsT = useTranslations('common.actions');
  const currentLocale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { logoutAsync, isPending: isLogoutPending } = useLogout();

  // ── Hydration-safe `mounted` (sans useEffect) ─────────────────────
  //
  // ⚠️ `useSyncExternalStore` remplace `useEffect + setMounted(true)`.
  //    - SSR : `getServerSnapshot()` → `false` (mismatch évité).
  //    - Client après hydratation : `getSnapshot()` → `true`.
  //    ESLint `react-hooks/set-state-in-effect` n'est plus déclenché.
  const mounted = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);

  // ── State local ───────────────────────────────────────────────────
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<UserMenuView>('main');
  const [logoutOpen, setLogoutOpen] = useState(false);

  // ── Reset vue à la fermeture ──────────────────────────────────────
  const handleOpenChange = (open: boolean) => {
    setMenuOpen(open);
    if (!open) setView('main');
  };

  // ── Résolution user ───────────────────────────────────────────────
  const user = session?.user;
  const displayName = useMemo(() => {
    if (!user) return t('loading');
    return user.fullName ?? user.email ?? user.phoneE164 ?? 'Utilisateur';
  }, [user, t]);
  const displayEmail = user?.email ?? user?.phoneE164 ?? '';
  const initials = useMemo(() => getInitials(displayName), [displayName]);

  // ── Thème actuel (SSR-safe) ───────────────────────────────────────
  const currentTheme: ThemeMode = mounted && isThemeMode(theme) ? theme : 'system';
  const CurrentThemeIcon = THEME_ICONS[currentTheme];

  // ── Locale actuelle ───────────────────────────────────────────────
  const currentLocaleInfo = LOCALES[currentLocale];

  // ── Direction du swipe ────────────────────────────────────────────
  //
  // ⚠️ `main` = hub (back destination) → -1 quand on y revient.
  //    `locale` / `theme` = sous-vues → +1 quand on y va.
  const direction = view === 'main' ? -1 : 1;

  // ── Handlers ──────────────────────────────────────────────────────
  const handleConfirmLogout = async () => {
    try {
      await logoutAsync({ reason: logoutReason });
    } catch {
      // Silencieux — `onSettled` nettoie le client et affiche la reprise.
    } finally {
      setLogoutOpen(false);
    }
  };

  const handleLocaleChange = (code: Locale) => {
    setMenuOpen(false);
    const search = window.location.search;
    const target = search ? `${pathname}${search}` : pathname;
    router.replace(target, { locale: code });
  };

  // ── Trigger ───────────────────────────────────────────────────────
  const isCompact = variant === 'compact';

  const triggerContent = isCompact ? (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={displayName}
      className={cn('size-9', className)}
    >
      <Avatar className="size-9">
        <AvatarFallback className="bg-primary/10 text-primary rounded-full text-sm font-bold">
          {initials}
        </AvatarFallback>
      </Avatar>
    </Button>
  ) : (
    <Button
      variant="ghost"
      className={cn(TRIGGER_SIZE_CLASSES[size], 'w-full justify-start', className)}
    >
      <Avatar className={AVATAR_SIZE_CLASSES[size]}>
        <AvatarFallback className="bg-primary/10 text-primary rounded-full text-sm font-bold">
          {initials}
        </AvatarFallback>
      </Avatar>
      <div className="grid min-w-0 flex-1 text-left leading-tight">
        <span className={cn('text-foreground truncate font-semibold', NAME_SIZE_CLASSES[size])}>
          {displayName}
        </span>
        {displayEmail && (
          <span className={cn('text-muted-foreground truncate', EMAIL_SIZE_CLASSES[size])}>
            {displayEmail}
          </span>
        )}
      </div>
      <HugeiconsIcon
        icon={ChevronsDownUpIcon}
        className="text-muted-foreground size-4 shrink-0"
        aria-hidden
      />
    </Button>
  );

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={handleOpenChange}>
        <DropdownMenuTrigger render={triggerContent} />

        <DropdownMenuContent
          side={side}
          align={align}
          sideOffset={side === 'right' ? 8 : 6}
          className={cn(
            CONTENT_WIDTH_CLASSES[size],
            'overflow-hidden rounded-lg p-1',
            contentClassName,
          )}
        >
          {/* ════════════════════════════════════════════════════════════
           *  Panneau de vues — swipe horizontal `popLayout`
           *
           *  ⚠️ **`relative` + `overflow-hidden`** — `popLayout` sort
           *     la vue qui part du flow (position: absolute). Le
           *     wrapper `relative` sert de référentiel. `overflow:
           *     hidden` clippe les vues qui glissent hors cadre.
           *
           *  ⚠️ **`custom={direction}`** — transmis à la variante
           *     `exit` de la vue sortante ET à `enter` de la vue
           *     entrante. Cohérence garantie : les deux glissent dans
           *     le même sens.
           * ════════════════════════════════════════════════════════════ */}
          <div className="relative">
            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              {/* ════════════════════════════════════════════════════════
               *  VUE MAIN
               * ════════════════════════════════════════════════════════ */}
              {view === 'main' && (
                <motion.div
                  key="main"
                  custom={direction}
                  variants={slideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={SWIPE_TRANSITION}
                  className="w-full"
                >
                  {/* En-tête utilisateur */}
                  <div className="flex items-center gap-3 px-2 py-2.5">
                    <Avatar className="size-11">
                      <AvatarFallback className="bg-primary text-primary-foreground text-sm font-bold">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid min-w-0 flex-1 leading-tight">
                      <span className="text-foreground truncate text-sm font-semibold">
                        {displayName}
                      </span>
                      {displayEmail && (
                        <span className="text-muted-foreground truncate text-xs">
                          {displayEmail}
                        </span>
                      )}
                    </div>
                  </div>

                  <DropdownMenuSeparator className="-mx-2 my-1" />

                  {/* Navigation principale */}
                  <DropdownMenuItem
                    render={<a href={`/${currentLocale}/me`} />}
                    className="h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                  >
                    <HugeiconsIcon
                      icon={UserCircleIcon}
                      className="text-muted-foreground size-4"
                      aria-hidden
                    />
                    <span>{t('myProfile')}</span>
                  </DropdownMenuItem>
                  {showPreferences && (
                    <DropdownMenuItem
                      render={<a href={`/${currentLocale}/me/preferences`} />}
                      className="h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                    >
                      <HugeiconsIcon
                        icon={Settings01Icon}
                        className="text-muted-foreground size-4"
                        aria-hidden
                      />
                      <span>{t('preferences')}</span>
                    </DropdownMenuItem>
                  )}
                  {showSecurity && (
                    <DropdownMenuItem
                      render={<a href={`/${currentLocale}/me/security`} />}
                      className="h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                    >
                      <HugeiconsIcon
                        icon={Shield01Icon}
                        className="text-muted-foreground size-4"
                        aria-hidden
                      />
                      <span>{t('security')}</span>
                    </DropdownMenuItem>
                  )}

                  {(showLocaleSwitcher || showThemeSwitcher) && (
                    <DropdownMenuSeparator className="-mx-2 my-1" />
                  )}

                  {/* Entrée Langue */}
                  {showLocaleSwitcher && (
                    <DropdownMenuItem
                      onClick={() => setView('locale')}
                      closeOnClick={false}
                      className="h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                    >
                      <HugeiconsIcon
                        icon={LanguageCircleIcon}
                        className="text-muted-foreground size-4"
                        aria-hidden
                      />
                      <span className="flex-1">{navT('language')}</span>
                      <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
                        <span aria-hidden="true" className="text-sm leading-none">
                          {currentLocaleInfo.flag}
                        </span>
                        <span>{currentLocaleInfo.nativeLabel}</span>
                      </span>
                      <HugeiconsIcon
                        icon={ChevronDownIcon}
                        className="text-muted-foreground size-3 -rotate-90 opacity-60"
                        aria-hidden
                      />
                    </DropdownMenuItem>
                  )}

                  {/* Entrée Thème */}
                  {showThemeSwitcher && (
                    <DropdownMenuItem
                      onClick={() => setView('theme')}
                      closeOnClick={false}
                      className="h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                    >
                      <HugeiconsIcon
                        icon={CurrentThemeIcon}
                        className="text-muted-foreground size-4"
                        aria-hidden
                      />
                      <span className="flex-1">{themeT('label')}</span>
                      <span className="text-muted-foreground text-xs">{themeT(currentTheme)}</span>
                      <HugeiconsIcon
                        icon={ChevronDownIcon}
                        className="text-muted-foreground size-3 -rotate-90 opacity-60"
                        aria-hidden
                      />
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuSeparator className="-mx-2 my-1" />

                  {/* Logout */}
                  <DropdownMenuItem
                    onClick={() => {
                      handleOpenChange(false);
                      setLogoutOpen(true);
                    }}
                    className="text-destructive focus:text-destructive focus:bg-destructive/10 h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                  >
                    <HugeiconsIcon icon={LogOutIcon} className="size-4" aria-hidden />
                    <span>{t('logout')}</span>
                  </DropdownMenuItem>
                </motion.div>
              )}

              {/* ════════════════════════════════════════════════════════
               *  VUE LOCALE
               * ════════════════════════════════════════════════════════ */}
              {view === 'locale' && (
                <motion.div
                  key="locale"
                  custom={direction}
                  variants={slideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={SWIPE_TRANSITION}
                  className="w-full space-y-0.5"
                >
                  <DropdownMenuItem
                    onClick={() => setView('main')}
                    closeOnClick={false}
                    className="h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                  >
                    <HugeiconsIcon
                      icon={ArrowLeft01Icon}
                      className="text-muted-foreground size-4"
                      aria-hidden
                    />
                    <span>{actionsT('back')}</span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator className="-mx-2 my-1" />

                  {routing.locales.map((code) => {
                    const info = LOCALES[code];
                    const isActive = code === currentLocale;
                    return (
                      <DropdownMenuItem
                        key={code}
                        onClick={() => handleLocaleChange(code)}
                        aria-current={isActive ? 'true' : undefined}
                        className={cn(
                          'h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm',
                          isActive && 'bg-muted/50',
                        )}
                      >
                        <span aria-hidden className="text-base leading-none">
                          {info.flag}
                        </span>
                        <span className="flex-1 truncate">{info.nativeLabel}</span>
                        {isActive && (
                          <HugeiconsIcon
                            icon={Checkmark}
                            className="text-foreground size-4 shrink-0"
                            aria-hidden
                          />
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                </motion.div>
              )}

              {/* ════════════════════════════════════════════════════════
               *  VUE THÈME
               * ════════════════════════════════════════════════════════ */}
              {view === 'theme' && (
                <motion.div
                  key="theme"
                  custom={direction}
                  variants={slideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={SWIPE_TRANSITION}
                  className="w-full space-y-0.5"
                >
                  <DropdownMenuItem
                    onClick={() => setView('main')}
                    closeOnClick={false}
                    className="h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm"
                  >
                    <HugeiconsIcon
                      icon={ArrowLeft01Icon}
                      className="text-muted-foreground size-4"
                      aria-hidden
                    />
                    <span>{actionsT('back')}</span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator className="-mx-2 my-1" />

                  {THEMES.map((mode) => {
                    const Icon = THEME_ICONS[mode];
                    const isActive = currentTheme === mode;
                    return (
                      <DropdownMenuItem
                        key={mode}
                        onClick={() => setTheme(mode)}
                        closeOnClick={false}
                        aria-current={isActive ? 'true' : undefined}
                        className={cn(
                          'h-10 min-h-10 gap-2.5 px-2.5 py-0 text-sm',
                          isActive && 'bg-muted/50',
                        )}
                      >
                        <span
                          className="bg-muted/70 flex size-6 shrink-0 items-center justify-center rounded-md"
                          aria-hidden="true"
                        >
                          <HugeiconsIcon icon={Icon} className="text-muted-foreground size-3.5" />
                        </span>
                        <span className="flex-1 truncate">{themeT(mode)}</span>
                        {isActive && (
                          <HugeiconsIcon
                            icon={Checkmark}
                            className="text-foreground size-4 shrink-0"
                            aria-hidden
                          />
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Dialog de confirmation logout — FRÈRE du dropdown */}
      <ConfirmDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        onConfirm={handleConfirmLogout}
        isPending={isLogoutPending}
        variant="destructive"
        size="comfortable"
        title={t('logoutTitle')}
        description={t('logoutDescription')}
        confirmLabel={t('logout')}
        cancelLabel={t('cancel')}
      />
    </>
  );
}

UserMenu.displayName = 'UserMenu';

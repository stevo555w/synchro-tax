/**
 * Rôle : **Layout split-screen des pages auth** — 2 colonnes
 * flottantes (inset) qui partagent l'écran : form (1/3, gauche) +
 * carousel/témoignages (2/3, droite). Supporte :
 *   - **6 variants** par type de page (login / register / verify /
 *     mfa / forgot / reset) ;
 *   - **org branding** (logo, hero text, background image, thème
 *     `--primary` override) ;
 *   - **orientation** par défaut (form gauche) ou reverse (form
 *     droite, carousel gauche) ;
 *   - **confirmation de succès** — le flow peut masquer le carousel,
 *     le logo et le retour, tout en conservant les contrôles de langue
 *     et de thème en haut ;
 *   - **back button** optionnel au-dessus du form (retour vers
 *     `/login` ou autre).
 *
 * **Structure** :
 *
 *   ```
 *   <main className="flex flex-1 flex-col p-3 lg:p-4">   ← layout (auth)
 *     <div className="grid gap-3 lg:grid-cols-3 lg:gap-4 flex-1">  ← split
 *       <div className="bg-card rounded-2xl p-6 lg:p-8 lg:col-span-1 flex flex-col">
 *         [Top bar: Logo + Locale + Theme]
 *         [Back button ← si backHref]
 *         [Form content — children, centré verticalement]
 *       </div>
 *       <div className="hidden lg:block lg:col-span-2 rounded-2xl overflow-hidden">
 *         <AuthTestimonialCarousel organization={organization} />
 *       </div>
 *     </div>
 *   </main>
 *   ```
 *
 * ⚠️ **Split flottant (inset)** — les deux colonnes sont des
 *    **cards arrondies** (`rounded-2xl`) qui flottent dans un
 *    container `bg-muted/30`. Marges intérieures `p-3 lg:p-4` sur
 *    le wrapper. Gap `gap-3 lg:gap-4` entre les deux colonnes.
 *    Effet "floating split" — pas collé aux bords du viewport.
 *
 * ⚠️ **1/3 + 2/3** — `lg:grid-cols-3` + form `lg:col-span-1` +
 *    carousel `lg:col-span-2`. Le form prend 1 colonne (33 %),
 *    le carousel 2 colonnes (67 %). Sur mobile (`< lg`), le
 *    carousel est masqué — le form prend 100 % avec `w-full max-w-sm`.
 *
 * ⚠️ **Responsive mobile** — le carousel est `hidden lg:block`.
 *    Sur un portail organisationnel, son identité et ses informations
 *    publiques sont reprises sous le formulaire dans la zone scrollable.
 *
 * ⚠️ **Variants — personnalisation par page** — le `variant` prop
 *    n'influence PAS la structure (même split). Il est transmis
 *    au carousel pour permettre :
 *      - contenu adapté (témoignages business pour login,
 *        benefits pour register, security tips pour mfa/verify,
 *        empathy pour forgot/reset) ;
 *      - icône / accent de la card form (déjà géré par le form
 *        lui-même via son propre Header — pas besoin ici).
 *    Aujourd'hui le carousel utilise les mêmes témoignages pour
 *    tous les variants (extensible plus tard).
 *
 * ⚠️ **Org branding** — si `organization` fourni :
 *      - `AuthTestimonialCarousel` bascule en mode org (image +
 *        hero text) ;
 *      - le thème `organization.theme.primaryColor` override
 *        `--primary` via `style` sur le wrapper racine.
 *
 * ⚠️ **Back button** — `backHref` optionnel. Si fourni, rendu
 *    au-dessus du form (petit bouton ghost `← Retour` avec
 *    `ArrowLeft01Icon`). Ne PAS mettre de back sur `/login` (point
 *    d'entrée). Utile sur `/register`, `/verify`, `/mfa`,
 *    `/password/forgot`, `/password/reset` , `/password/new`.
 *
 * ⚠️ **Top bar** — Logo `compact` à gauche + `LocaleSwitcher` +
 *    `ThemeToggle` à droite. Le logo est le seul élément
 *    "branding GUC" persistant (le carousel et le form changent).
 *    PAS de `bg` sur la top bar — fond card unifié.
 *
 * ⚠️ **Pas de footer** — le footer est rendu par `(auth)/layout.tsx`
 *    EN DEHORS du split (sous les deux colonnes). Le split lui-même
 *    ne contient pas de footer. Évite la duplication sur mobile
 *    (le carousel est caché, le footer reste).
 *
 * ⚠️ **Pas de min-h ici** — le `min-h-svh` est porté par
 *    `(auth)/layout.tsx`. Le split utilise `flex-1` pour prendre
 *    tout l'espace disponible entre le haut et le footer.
 *
 * ⚠️ **Scroll interne du form** — le shell `(auth)/layout.tsx` est
 *    fixé à la hauteur du viewport, la row de grille est fixée à
 *    `minmax(0, 1fr)`, et le contenu du form scrolle en interne
 *    (`overflow-y-auto`). Résultat : un form long ne pousse pas le
 *    carousel vers le bas ni ne fait défiler le document.
 *
 *    Cela s'applique aussi sur mobile : le scroll reste dans la zone
 *    du formulaire et sa barre est masquée (`no-scrollbar`).
 *
 * ⚠️ **Pas de `bg-card` sur les children** — les flows/pages auth
 *    sont transparents (le split fournit `bg-card rounded-2xl
 *    p-6 lg:p-8`). Un flow qui aurait son propre `bg-card` créerait
 *    une double card.
 *
 * ⚠️ **Orientation reverse** — `orientation="reverse"` place le
 *    carousel à GAUCHE (col-span-2) et le form à DROITE (col-span-1).
 *    Utile sur `/register` pour casser la monotonie visuelle entre
 *    login et register. Aucune logique supplémentaires — juste
 *    `lg:order-*` sur les deux colonnes.
 *
 * Dépend de :
 *   - `react` (`ReactNode`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/auth/auth-testimonial-carousel`
 *     (`AuthTestimonialCarousel`)
 *   - `@/components/layout/site-logo` (`SiteLogo`)
 *   - `@/components/layout/locale-switcher` (`LocaleSwitcher`)
 *   - `@/components/layout/theme-toggle` (`ThemeToggle`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *   - `@hugeicons/core-free-icons` (`ArrowLeft01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/login/page.tsx`
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx`
 *   - `app/[locale]/(auth)/register/page.tsx`
 *   - `app/[locale]/(auth)/verify/page.tsx`
 *   - `app/[locale]/(auth)/mfa/page.tsx`
 *   - `app/[locale]/(auth)/password/forgot/page.tsx`
 *   - `app/[locale]/(auth)/password/reset/page.tsx`
 *   - `app/[locale]/(auth)/password/new/page.tsx`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useTransition,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Alert02Icon, ArrowLeft01Icon, Home01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PublicOrganizationLookup } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';

import { AuthTestimonialCarousel } from '@/components/auth/auth-testimonial-carousel';
import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { SiteLogo } from '@/components/layout/site-logo';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Link, useRouter } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { authPaths } from '@/lib/constants/routes';
import { cn } from '@workspace/ui/lib/utils';
import { useOrganizationTheme } from '@/hooks/use-organization-theme';
import { useOrganizationThemePortal } from '@/hooks/use-organization-theme-portal';
import {
  notifyBackendRecoveryConfirmed,
  notifyBackendUnavailable,
} from '@/lib/api/backend-availability';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variant = type de page auth. Transmis au carousel pour futur
 * personnalisation du contenu (témoignages par contexte).
 */
export type AuthSplitLayoutVariant = 'login' | 'register' | 'verify' | 'mfa' | 'forgot' | 'reset';

/**
 * Orientation du split.
 *
 *   - `'default'` — form à gauche (1/3), carousel à droite (2/3) ;
 *   - `'reverse'` — carousel à gauche (2/3), form à droite (1/3).
 */
export type AuthSplitLayoutOrientation = 'default' | 'reverse';

/**
 * Props du `<AuthSplitLayout>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le layout est
 *    partagé par 7 pages auth avec des besoins différents.
 */
export interface AuthSplitLayoutProps {
  /** Variant (type de page auth). */
  variant: AuthSplitLayoutVariant;

  /**
   * Contenu du form (généralement `<LoginFlow>`, `<RegisterFlow>`…).
   * Sera wrappé dans un container `max-w-sm` centré verticalement
   * dans la colonne gauche (ou droite en reverse).
   */
  children: ReactNode;

  /**
   * Organisation — si fourni, active le mode org-branded du carousel
   * (image + hero text) + override le thème `--primary`.
   */
  organization?: PublicOrganizationLookup;

  /**
   * Slug du portail courant, utile même si le lookup public de
   * l'organisation échoue. Le layout s'en sert pour préserver le
   * contexte des retours et demander confirmation lors d'une sortie.
   */
  organizationSlug?: string;

  /** Signale au panneau global qu'un lookup scoped a échoué temporairement. */
  backendUnavailable?: boolean;

  /**
   * Orientation du split (défaut `'default'`).
   */
  orientation?: AuthSplitLayoutOrientation;

  /**
   * URL du bouton back (retour). Si absent, pas de bouton.
   * Quand un portail est actif, les liens `/login` et `/register`
   * sont automatiquement réécrits avec son slug ; les autres étapes
   * gardent `?org=<slug>`.
   */
  backHref?: string;

  /**
   * Afficher le logo en haut à gauche (défaut `true`).
   */
  showLogo?: boolean;

  /**
   * Afficher le sélecteur de langue en haut à droite (défaut `true`).
   */
  showLocale?: boolean;

  /**
   * Afficher le toggle thème en haut à droite (défaut `true`).
   */
  showTheme?: boolean;

  /**
   * Afficher le carousel de témoignages (colonne droite 2/3,
   * défaut `true`).
   *
   * ⚠️ **Passer `false`** quand le contenu central est un état
   *    autonome qui n'a pas besoin du carousel (ex.
   *    `<OrganizationNotFound>`, page d'erreur métier). Le carousel
   *    est démonté et la colonne form prend toute la largeur
   *    (`lg:grid-cols-1`), le contenu restant centré sur `max-w-md`.
   *
   * ⚠️ **Pas de fallback** — la colonne droite disparaît
   *    complètement (pas d'empty state, pas de fond navy vide).
   *    C'est volontaire : l'utilisateur ne doit pas se demander
   *    pourquoi un panneau vide est affiché.
   *
   * ⚠️ **Mode succès** — `useAuthSplitLayoutSuccessMode()` masque aussi
   *    le carousel et le logo pour recentrer la confirmation, sans
   *    masquer les contrôles de langue et de thème.
   */
  showCarousel?: boolean;

  /**
   * Classe CSS additionnelle sur le wrapper racine.
   */
  className?: string;
}

const AuthSplitLayoutSuccessModeContext = createContext<((enabled: boolean) => void) | null>(null);

/**
 * Active ou désactive la présentation épurée du shell d'authentification
 * pendant une confirmation de connexion réussie.
 *
 * @returns Le setter du mode succès du `<AuthSplitLayout>` parent.
 * @throws Si le flow n'est pas rendu dans un `<AuthSplitLayout>`.
 */
export function useAuthSplitLayoutSuccessMode(): (enabled: boolean) => void {
  const setSuccessMode = useContext(AuthSplitLayoutSuccessModeContext);

  if (!setSuccessMode) {
    throw new Error('useAuthSplitLayoutSuccessMode must be used within AuthSplitLayout.');
  }

  return setSuccessMode;
}

/**
 * Ajoute le contexte d'un portail organisation à un lien d'authentification.
 * Les destinations de login et d'inscription deviennent leurs routes à slug ;
 * les autres routes d'auth conservent le slug dans `?org=`.
 *
 * @param href - Destination relative sans préfixe de locale.
 * @param slug - Slug du portail qui doit rester actif.
 * @returns Destination mise à jour avec le contexte d'organisation.
 */
function preserveOrganizationPortalHref(href: string, slug: string): string {
  const url = new URL(href, 'https://auth.local');
  const pathSegments = url.pathname.split('/').filter(Boolean);
  const routeLocale = routing.locales.includes(pathSegments[0] as (typeof routing.locales)[number])
    ? pathSegments.shift()
    : undefined;
  const route = pathSegments[0];

  if (route === 'login' || route === 'register') {
    const localePrefix = routeLocale ? `/${routeLocale}` : '';
    const scopedPath =
      route === 'login' ? authPaths.loginByOrg(slug) : authPaths.registerByOrg(slug);
    url.pathname = `${localePrefix}${scopedPath}`;
    url.searchParams.delete('org');
  } else {
    url.searchParams.set('org', slug);
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Vérifie si une destination reste dans le même portail organisation.
 *
 * @param url - URL cible d'un lien interne.
 * @param slug - Slug de l'organisation actuellement affichée.
 * @returns `true` si la route ou `?org=` garde le slug courant.
 */
function urlKeepsOrganizationPortal(url: URL, slug: string): boolean {
  if (url.searchParams.get('org') === slug) return true;

  const pathSegments = url.pathname.split('/').filter(Boolean);
  if (routing.locales.includes(pathSegments[0] as (typeof routing.locales)[number])) {
    pathSegments.shift();
  }

  const [route, routeSlug] = pathSegments;
  return (route === 'login' || route === 'register') && routeSlug === slug;
}

/**
 * Convertit une URL locale absolue du navigateur en chemin relatif attendu
 * par la navigation `next-intl`.
 *
 * @param url - URL absolue issue de l'ancre cliquée.
 * @returns Chemin, query string et fragment sans préfixe de locale.
 */
function toLocalizedRouterHref(url: URL): string {
  const pathSegments = url.pathname.split('/').filter(Boolean);
  if (routing.locales.includes(pathSegments[0] as (typeof routing.locales)[number])) {
    pathSegments.shift();
  }

  const pathname = pathSegments.length ? `/${pathSegments.join('/')}` : '/';
  return `${pathname}${url.search}${url.hash}`;
}

function OrganizationAuthMobileSummary({
  organization,
}: {
  organization: PublicOrganizationLookup;
}) {
  const locale = useLocale();
  const t = useTranslations('auth.organizationIdentity');
  const countryName =
    locale === 'en' || locale === 'sg' ? organization.countryNameEn : organization.countryNameFr;
  const location = [organization.city, countryName].filter(Boolean).join(', ');
  const displayName = organization.tradeName || organization.displayName;
  const legalName =
    organization.legalName && organization.legalName !== displayName
      ? organization.legalName
      : null;

  return (
    <aside className="border-border/70 mt-10 space-y-4 border-t pt-6 lg:hidden">
      <div className="flex items-center gap-3">
        <OrganizationAuthLogo src={organization.logoUrl} />
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{displayName}</h2>
          {legalName ? (
            <p className="text-muted-foreground truncate text-xs">
              {t('legalName')}: {legalName}
            </p>
          ) : null}
        </div>
      </div>
      {organization.loginHeroText ? (
        <p className="text-muted-foreground text-sm leading-6">{organization.loginHeroText}</p>
      ) : null}
      <dl className="text-muted-foreground grid gap-2 text-xs">
        {organization.sector ? (
          <div className="flex flex-wrap gap-x-1">
            <dt className="font-medium">{t('sector')}:</dt>
            <dd>{organization.sector}</dd>
          </div>
        ) : null}
        {location ? (
          <div className="flex flex-wrap gap-x-1">
            <dt className="font-medium">{t('location')}:</dt>
            <dd>{location}</dd>
          </div>
        ) : null}
      </dl>
    </aside>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Split-screen auth layout — form 1/3 + carousel 2/3, floating,
 * org-aware, reverse optionnel.
 *
 * @example Login générique
 *   ```tsx
 *   <AuthSplitLayout variant="login">
 *     <LoginFlow />
 *     <OAuthFlow />
 *   </AuthSplitLayout>
 *   ```
 *
 * @example Login org-scoped avec back
 *   ```tsx
 *   <AuthSplitLayout
 *     variant="login"
 *     organization={org}
 *     backHref="/login"
 *   >
 *     <LoginFlow organization={org} />
 *     <OAuthFlow organization={org} />
 *   </AuthSplitLayout>
 *   ```
 *
 * @example Register avec split inversé
 *   ```tsx
 *   <AuthSplitLayout
 *     variant="register"
 *     orientation="reverse"
 *     backHref="/login"
 *   >
 *     <RegisterFlow />
 *   </AuthSplitLayout>
 *   ```
 */
export function AuthSplitLayout({
  variant,
  children,
  organization,
  organizationSlug,
  backendUnavailable = false,
  orientation = 'default',
  backHref,
  showLogo = true,
  showLocale = true,
  showTheme = true,
  showCarousel = true,
  className,
}: AuthSplitLayoutProps) {
  const router = useRouter();
  const portalT = useTranslations('auth.organizationPortal');
  const unavailableT = useTranslations('common.backendUnavailable');
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  const [exitHref, setExitHref] = useState<string | null>(null);
  const [isSuccessMode, setIsSuccessMode] = useState(false);
  const [isRetryingLookup, startRetryTransition] = useTransition();
  const portalSlug = organizationSlug ?? organization?.slug;
  const scopedBackendUnavailable = Boolean(organizationSlug && backendUnavailable);
  const hasCarousel = showCarousel && !scopedBackendUnavailable && !isSuccessMode;
  const showVisibleLogo = showLogo && !isSuccessMode;
  const isReverse = orientation === 'reverse';
  const resolvedBackHref =
    backHref && portalSlug ? preserveOrganizationPortalHref(backHref, portalSlug) : backHref;

  useEffect(() => {
    if (backendUnavailable) notifyBackendUnavailable();
    else if (portalSlug) notifyBackendRecoveryConfirmed();
  }, [backendUnavailable, portalSlug]);

  // ── Theme overrides org (uniquement si org fournie) ───────────────
  // ── Thème dérivé (dérivation complète : primary, secondary, accent,
  // foreground, background, muted, border, sidebar, radius, font) ─
  const organizationTheme = useOrganizationTheme(organization?.theme ?? null);
  const { style: themeStyle, isCustom: hasCustomTheme } = organizationTheme;
  useOrganizationThemePortal(organizationTheme);

  /**
   * Intercepte les liens internes qui abandonnent le slug courant.
   * L'utilisateur peut ainsi décider de quitter la vue brandée au lieu
   * de perdre silencieusement le contexte du portail.
   *
   * @param event - Événement de clic capturé par le shell auth.
   */
  const handlePortalNavigationCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!portalSlug || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) {
      return;
    }

    const clickedElement = event.target;
    if (!(clickedElement instanceof Element)) return;

    const anchor = clickedElement.closest<HTMLAnchorElement>('a[href]');
    if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;

    const destination = new URL(anchor.href, window.location.href);
    if (
      destination.origin !== window.location.origin ||
      urlKeepsOrganizationPortal(destination, portalSlug)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setExitHref(toLocalizedRouterHref(destination));
    setExitDialogOpen(true);
  };

  /** Confirme la sortie puis navigue avec le routeur localisé. */
  const handleConfirmPortalExit = () => {
    if (!exitHref) return;

    const destination = exitHref;
    setExitDialogOpen(false);
    setExitHref(null);
    router.push(destination);
  };

  /** Relance le rendu serveur afin de refaire le lookup du portail. */
  const retryOrganizationLookup = () => {
    startRetryTransition(() => router.refresh());
  };

  /** Quitte directement le portail scoped et revient à l'accueil GUC. */
  const returnToGucPortal = () => {
    router.replace('/');
  };

  return (
    <div
      className={cn(
        'bg-muted/30 flex min-h-0 flex-1 overflow-clip p-0 lg:p-1',
        'lg:min-h-0',
        hasCustomTheme && 'organization-theme',
        className,
      )}
      style={hasCustomTheme ? themeStyle : undefined}
      onClickCapture={handlePortalNavigationCapture}
    >
      <div
        className={cn(
          'grid min-h-0 w-full flex-1 grid-rows-1 gap-3 lg:gap-4',
          hasCarousel ? 'lg:grid-cols-2' : 'lg:grid-cols-1',
        )}
      >
        {/* ════════════════════════════════════════════════════════════
         *  FORM COLUMN (1/3 si carousel, pleine largeur sinon)
         * ════════════════════════════════════════════════════════════ */}
        <div
          className={cn(
            'flex flex-col p-0 px-4 sm:p-2',
            'min-h-0',
            // Col-span et order uniquement utiles en mode 3 colonnes
            hasCarousel && 'lg:col-span-1',
            hasCarousel && isReverse && 'lg:order-1',
          )}
        >
          {/* ── Top bar : logo + locale + theme ──────────────────── */}
          {(showVisibleLogo || showLocale || showTheme) && (
            <div className="flex items-center justify-between gap-2">
              {showVisibleLogo ? (
                <SiteLogo variant="default" size="lg" href="/" />
              ) : (
                <span aria-hidden />
              )}
              <div className="flex items-center gap-1">
                {showTheme && <ThemeToggle variant="dropdown" size="sm" />}
                {showLocale && (
                  <LocaleSwitcher variant="compact" size="sm" align="end" side="bottom" />
                )}
              </div>
            </div>
          )}

          {/* ── Back button (optionnel) ──────────────────────────── */}
          {resolvedBackHref && !isSuccessMode && (
            <Link
              href={resolvedBackHref}
              className="text-muted-foreground hover:text-foreground mt-6 inline-flex w-fit items-center gap-1.5 text-xs font-medium transition-colors"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} className="size-3.5" aria-hidden />
              <span>Retour</span>
            </Link>
          )}

          {/* Form content centers when short and scrolls inside the column when tall. */}
          <div className="no-scrollbar flex min-h-0 flex-1 items-start justify-center overflow-y-auto overscroll-contain py-6">
            <div className="my-auto w-full max-w-md">
              {scopedBackendUnavailable ? (
                <div role="alert" aria-live="polite">
                  <span className="bg-destructive/10 text-destructive ring-destructive/15 mb-5 flex size-12 items-center justify-center rounded-2xl ring-1">
                    <HugeiconsIcon icon={Alert02Icon} className="size-6" aria-hidden="true" />
                  </span>
                  <h1 className="text-foreground text-xl font-semibold tracking-tight">
                    {unavailableT('portalVerificationTitle')}
                  </h1>
                  <p className="text-muted-foreground mt-2 text-sm leading-6">
                    {unavailableT('portalVerificationDescription')}
                  </p>
                  <div className="mt-5 grid gap-2 sm:grid-cols-2">
                    <Button
                      type="button"
                      onClick={retryOrganizationLookup}
                      disabled={isRetryingLookup}
                      className="h-9 w-full gap-2"
                    >
                      <HugeiconsIcon
                        icon={RefreshIcon}
                        className={cn('size-4', isRetryingLookup && 'animate-spin')}
                        aria-hidden="true"
                      />
                      {isRetryingLookup ? unavailableT('retrying') : unavailableT('portalRetry')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={returnToGucPortal}
                      className="h-9 w-full gap-2"
                    >
                      <HugeiconsIcon icon={Home01Icon} className="size-4" aria-hidden="true" />
                      {unavailableT('portalReturn')}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <AuthSplitLayoutSuccessModeContext.Provider value={setIsSuccessMode}>
                    {children}
                  </AuthSplitLayoutSuccessModeContext.Provider>
                  {!isSuccessMode && organization ? (
                    <OrganizationAuthMobileSummary organization={organization} />
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>

        {/* ════════════════════════════════════════════════════════════
         *  CAROUSEL COLUMN (2/3) — masquée si showCarousel=false
         * ════════════════════════════════════════════════════════════ */}
        {hasCarousel && (
          <div
            className={cn(
              'bg-sidebar-primary relative hidden overflow-hidden rounded-2xl',
              'lg:col-span-1 lg:block',
              isReverse && 'lg:order-1',
            )}
          >
            <AuthTestimonialCarousel organization={organization} className="size-full" />
          </div>
        )}
      </div>
      {portalSlug && (
        <ConfirmDialog
          open={exitDialogOpen}
          onOpenChange={(open) => {
            setExitDialogOpen(open);
            if (!open) setExitHref(null);
          }}
          onConfirm={handleConfirmPortalExit}
          title={portalT('title', {
            organization: organization?.displayName ?? portalSlug,
          })}
          description={portalT('description', {
            organization: organization?.displayName ?? portalSlug,
          })}
          confirmLabel={portalT('confirm')}
          cancelLabel={portalT('cancel')}
          size="comfortable"
        />
      )}
    </div>
  );
}

AuthSplitLayout.displayName = 'AuthSplitLayout';

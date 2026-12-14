/**
 * Rôle : **Footer global majestueux** — le plus visible des composants
 * de layout, présent sur toutes les pages publiques + les pages
 * internes (`app-shell`). Rassemble : newsletter, navigation
 * complète par sections (avec icônes), branding GUC, contrôles
 * globaux (thème, langue), année + version et liens vers les documents
 * légaux externes.
 *
 * **4 variants** :
 *
 *   1. **`variant="default"`** (défaut) — full : newsletter (carte
 *      gradient) + 5 colonnes (brand + 4 nav groupées) + bottom bar
 *      avec theme + locale + année + liens légaux. `max-w-7xl`.
 *      Usage : `app-shell` (toutes les pages authentifiées) +
 *      landing + marketing.
 *
 *   2. **`variant="compact"`** — pas de newsletter, 3 colonnes
 *      (brand + 2 nav) + bottom bar. `max-w-5xl`. Usage : sous-layouts
 *      denses, pages avec peu de contenu.
 *
 *   3. **`variant="minimal"`** — une seule ligne : copyright +
 *      theme + locale + legal links. `max-w-5xl`. Usage : drawers,
 *      dialogs plein page.
 *
 *   4. **`variant="form"`** — pour les pages auth : logo compact +
 *      theme + locale + liens légaux, layout vertical centré.
 *      `max-w-md`. Usage : `(auth)/layout.tsx` sous la card login.
 *
 * ⚠️ **Majesté — 5 colonnes sur desktop** — grid `lg:grid-cols-6`
 *    avec brand en `lg:col-span-2` (33 % de la largeur) + 4 nav
 *    columns `lg:col-span-1`. Les colonnes sont séparées visuellement
 *    par l'icône + titre de section. Rien d'écrasé, tout respire.
 *    Padding vertical `py-12` généreux (vs `py-8` du colleague).
 *
 * ⚠️ **Icônes partout** — chaque section a une icône à gauche du
 *    titre (`Compass01Icon` Navigation, `UserGroupIcon` Espace
 *    usagers, `HelpCircleIcon` Assistance, `Shield01Icon` Cadre
 *    légal). Chaque lien a un `ArrowRight01Icon` qui apparaît au
 *    hover (`opacity-0 → 100`, `-ml-2 → 0`). Effet visuel discret
 *    mais distinctif.
 *
 * ⚠️ **Routes — fichier `constants/routes.ts` réutilisé au complet** :
 *      - `publicPaths.home`, `about`, `features`, `support`,
 *        `marketplace` pour la navigation publique ;
 *      - pour une session authentifiée, le lien d'accueil cible
 *        l'organisation active, ou `/dashboard` si aucune n'est active ;
 *      - `authPaths.register` → « Créer un compte » ;
 *      - `authPaths.login` → « Se connecter » ;
 *      - `authPaths.resetPassword` → « Mot de passe oublié » ;
 *      - `mePaths.profile` → « Mon profil » (visible utilisateurs
 *        authentifiés uniquement) ;
 *      - `mePaths.userConsents` → « Mes consentements » ;
 *      - `EXTERNAL_LINKS.docs` → « Documentation » ;
 *      - `EXTERNAL_LINKS.docs`, `status`, `terms`, `privacy` pour les
 *        ressources externes.
 *
 * ⚠️ **Newsletter — variant default uniquement** — la carte gradient
 *    est rendue SOUS le branding mais AU-DESSUS du grid. `showNewsletter`
 *    contrôle l'affichage (défaut `true` pour `default`, `false` pour
 *    `compact`; `minimal` et `form` n'affichent pas la carte). Le parent passe
 *    `onSubmit` + `isPending` + `error` via `newsletterProps`.
 *
 * ⚠️ **Bottom bar — 3 zones** :
 *      - **gauche** : identité nationale traduite ;
 *      - **centre** : `© {year} {APP.name} — MINFI · DGI` +
 *        `v{APP.version}` en `font-mono` ;
 *      - **droite** : `<ThemeToggle variant="icon" />` +
 *        `<LocaleSwitcher variant="compact" />` + liens légaux
 *        (conditions d'utilisation · confidentialité).
 *
 * ⚠️ **Responsive** — `grid-cols-1 md:grid-cols-3 lg:grid-cols-6`
 *    sur le main grid. Bottom bar `flex-col md:flex-row`. Sur mobile,
 *    les contrôles theme + locale + legal passent en dessous du
 *    copyright (jamais écrasés).
 *
 * ⚠️ **`'use client'`** — nécessaire pour lire la session via `useAuth`
 *    et rendre les contrôles client `LocaleSwitcher`, `ThemeToggle` et
 *    `NewsletterSignup`.
 *    Coût bundle négligeable (footer rendu 1× par page).
 *
 * ⚠️ **Année dynamique** — `new Date().getFullYear()`. Stable SSR/CSR
 *    (même année). Pas de `useEffect` — inutile (l'année ne change
 *    pas pendant une session).
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`, `usePathname`)
 *   - `@/lib/constants/config` (`APP`)
 *   - `@/lib/constants/routes` (`authPaths`, `mePaths`,
 *     `publicPaths`, `EXTERNAL_LINKS`)
 *   - `@/lib/utils/organization-path` (`currentOrganizationPath`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `@/components/layout/newsletter-signup` (`NewsletterSignup`)
 *   - `@/components/layout/site-logo` (`SiteLogo`)
 *   - `@/components/layout/theme-toggle` (`ThemeToggle`)
 *   - `@/components/layout/locale-switcher` (`LocaleSwitcher`)
 *   - `@hugeicons/core-free-icons` (`Compass01Icon`,
 *     `UserGroupIcon`, `HelpCircleIcon`, `Shield01Icon`,
 *     `ArrowRight01Icon`, `Mail01Icon`, `CheckmarkCircle02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-shell.tsx` — `<AppFooter />` (default)
 *   - `app/[locale]/(auth)/layout.tsx` — `<AppFooter variant="form" />`
 *   - drawers / dialogs — `<AppFooter variant="minimal" />`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { useTranslations } from 'next-intl';

import {
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  Compass01Icon,
  HelpCircleIcon,
  Mail01Icon,
  Shield01Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/providers/auth-provider';
import { APP } from '@/lib/constants/config';
import {
  authPaths,
  dashboardPaths,
  mePaths,
  publicPaths,
  EXTERNAL_LINKS,
} from '@/lib/constants/routes';
import { currentOrganizationPath } from '@/lib/utils/organization-path';
import { NewsletterSignup } from '@/components/layout/newsletter-signup';
import { SiteLogo } from '@/components/layout/site-logo';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du footer.
 *
 *   - `'default'` — full (newsletter + 5 cols + bottom bar) ;
 *   - `'compact'` — sans newsletter, 3 cols + bottom bar ;
 *   - `'minimal'` — une seule ligne ;
 *   - `'form'` — page auth (logo + theme + locale + legal).
 */
export type AppFooterVariant = 'default' | 'compact' | 'minimal' | 'form';

/**
 * Un lien de footer (icône optionnelle + label + href).
 */
export interface FooterLink {
  /** Label affiché. */
  label: string;
  /** Destination. */
  href: string;
  /** `true` = lien externe (`target="_blank"` + `rel="noopener noreferrer"`). */
  external?: boolean;
}

/**
 * Un groupe de liens (section) avec icône + titre.
 */
export interface FooterGroup {
  /** Identifiant unique (clé React). */
  key: string;
  /** Titre de la section. */
  title: string;
  /** Icône du header de section (hugeicons). */
  icon: IconSvgElement;
  /** Liens de la section. */
  links: FooterLink[];
}

type FooterTranslationKey =
  | 'sections.navigation'
  | 'sections.userSpace'
  | 'sections.support'
  | 'sections.legal'
  | 'links.home'
  | 'links.about'
  | 'links.features'
  | 'links.marketplace'
  | 'links.profile'
  | 'links.organizations'
  | 'links.consents'
  | 'links.preferences'
  | 'links.register'
  | 'links.login'
  | 'links.resetPassword'
  | 'links.help'
  | 'links.documentation'
  | 'links.serviceStatus'
  | 'links.contact'
  | 'links.taxSupport'
  | 'links.terms'
  | 'links.privacy';

/**
 * Props du `<AppFooter>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — composant le plus
 *    réutilisé du layout.
 */
export interface AppFooterProps {
  /**
   * Variante visuelle (défaut `'default'`).
   */
  variant?: AppFooterVariant;

  /**
   * Afficher la carte newsletter (défaut `true` si `variant="default"`,
   * forcé `false` sinon).
   */
  showNewsletter?: boolean;

  /**
   * Afficher les groupes de navigation (défaut `true` sauf variant
   * `minimal` et `form`).
   */
  showLinks?: boolean;

  /**
   * Afficher le sélecteur de langue dans le bottom bar (défaut `true`).
   */
  showLocale?: boolean;

  /**
   * Afficher le sélecteur de thème dans le bottom bar (défaut `true`).
   */
  showTheme?: boolean;

  /**
   * Afficher la version de l'app (`v{APP.version}`, défaut `true`).
   */
  showVersion?: boolean;

  /**
   * Props passées à `<NewsletterSignup />` (si `showNewsletter=true`).
   * `onSubmit`, `isPending`, `error` contrôlés par le parent.
   */
  newsletterProps?: {
    /** Callback de soumission (wire vers mutation). */
    onSubmit?: (email: string) => void | Promise<void>;
    /** `true` pendant la mutation. */
    isPending?: boolean;
    /** Message d'erreur backend. */
    error?: string | null;
  };

  /**
   * Classe CSS additionnelle sur le `<footer>` racine.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURATION DES GROUPES (réutilise routes.ts)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Groupes de liens par défaut — `[Navigation, Espace usagers, Assistance,
 * Cadre légal]`.
 *
 * ⚠️ **Routes contextualisées** — routes communes depuis
 *    `constants/routes.ts`; `homeHref` cible le workspace actif.
 *
 * @param isAuthenticated - Contrôle les liens réservés à l'espace usager.
 * @param homeHref - Destination contextualisée du lien d'accueil.
 * @param t - Traducteur du namespace `common.footer`.
 * @returns Groupes de navigation localisés et adaptés à la session.
 */
function buildFooterGroups(
  isAuthenticated: boolean,
  homeHref: string,
  t: (key: FooterTranslationKey) => string,
): FooterGroup[] {
  return [
    {
      key: 'navigation',
      title: t('sections.navigation'),
      icon: Compass01Icon,
      links: [
        { label: t('links.home'), href: homeHref },
        { label: t('links.about'), href: publicPaths.about },
        { label: t('links.features'), href: publicPaths.features },
        { label: t('links.marketplace'), href: publicPaths.marketplace },
      ],
    },
    {
      key: 'users',
      title: t('sections.userSpace'),
      icon: UserGroupIcon,
      links: isAuthenticated
        ? [
            { label: t('links.profile'), href: mePaths.profile },
            { label: t('links.organizations'), href: dashboardPaths.home },
            { label: t('links.consents'), href: mePaths.userConsents },
            { label: t('links.preferences'), href: mePaths.preferences },
          ]
        : [
            { label: t('links.register'), href: authPaths.register },
            { label: t('links.login'), href: authPaths.login },
            { label: t('links.resetPassword'), href: authPaths.resetPassword },
            { label: t('links.marketplace'), href: publicPaths.marketplace },
          ],
    },
    {
      key: 'support',
      title: t('sections.support'),
      icon: HelpCircleIcon,
      links: [
        { label: t('links.help'), href: publicPaths.support },
        { label: t('links.documentation'), href: EXTERNAL_LINKS.docs, external: true },
        { label: t('links.serviceStatus'), href: EXTERNAL_LINKS.status, external: true },
        { label: t('links.contact'), href: EXTERNAL_LINKS.support, external: true },
      ],
    },
    {
      key: 'legal',
      title: t('sections.legal'),
      icon: Shield01Icon,
      links: [
        { label: t('links.terms'), href: EXTERNAL_LINKS.terms, external: true },
        { label: t('links.privacy'), href: EXTERNAL_LINKS.privacy, external: true },
        { label: t('links.taxSupport'), href: publicPaths.support },
      ],
    },
  ];
}

/**
 * Destination workspace extraite d'une route protégée. Elle permet au
 * footer d'erreur, rendu hors du provider authentifié imbriqué, de conserver
 * un lien de retour vers l'espace en cours.
 *
 * @param pathname - Chemin localisé sans préfixe de locale.
 * @returns Route du workspace courant, ou `null` hors d'une route d'org.
 */
function getOrganizationHomeFromPathname(pathname: string): string | null {
  const organizationMatch = pathname.match(
    /^\/o\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:\/|$)/i,
  );
  if (organizationMatch) {
    return `/o/${organizationMatch[1]!.toLowerCase()}/dashboard`;
  }

  const portalMatch = pathname.match(/^\/portal\/([^/]+)(?:\/|$)/);
  return portalMatch ? `/portal/${portalMatch[1]!}` : null;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT LIEN (interne)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Lien individuel du footer — chevron au hover, styles muted par défaut.
 *
 * ⚠️ **Chevron animé** — `opacity-0 → 100` + `-ml-2 → 0` au hover du
 *    lien (via `group`). Effet 200 ms. Discret mais expressif.
 *
 * @internal
 */
function FooterLinkItem({ link }: { link: FooterLink }) {
  const isExternal = link.external;
  const Comp = isExternal ? 'a' : Link;

  return (
    <li>
      <Comp
        href={link.href}
        {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="text-muted-foreground hover:text-foreground group inline-flex items-center gap-1 text-sm transition-colors"
      >
        <span>{link.label}</span>
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          className="-ml-2 size-3 shrink-0 opacity-0 transition-all duration-200 group-hover:ml-0 group-hover:opacity-100"
          aria-hidden
        />
      </Comp>
    </li>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT GROUPE (interne)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Groupe de liens du footer — icône + titre + liste.
 *
 * @internal
 */
function FooterGroupBlock({ group }: { group: FooterGroup }) {
  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-2">
        <div
          className="bg-primary/10 text-primary flex size-7 items-center justify-center rounded-md"
          aria-hidden
        >
          <HugeiconsIcon icon={group.icon} className="size-4" />
        </div>
        <h3 className="text-foreground text-xs font-bold uppercase tracking-wider">
          {group.title}
        </h3>
      </div>
      {/* Links */}
      <ul className="mt-4 space-y-2.5">
        {group.links.map((link) => (
          <FooterLinkItem key={link.href} link={link} />
        ))}
      </ul>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Footer global majestueux — 4 variants, routes + theme + locale +
 * newsletter.
 *
 * @example Footer standard (dans app-shell)
 *   ```tsx
 *   <AppFooter
 *     newsletterProps={{
 *       onSubmit: (email) => newsletter.mutate(email),
 *       isPending: newsletter.isPending,
 *     }}
 *   />
 *   ```
 *
 * @example Footer compact (page dense)
 *   ```tsx
 *   <AppFooter variant="compact" />
 *   ```
 *
 * @example Footer form (auth page)
 *   ```tsx
 *   <AppFooter variant="form" />
 *   ```
 */
export function AppFooter({
  variant = 'default',
  showNewsletter,
  showLinks,
  showLocale = true,
  showTheme = true,
  showVersion = true,
  newsletterProps,
  className,
}: AppFooterProps) {
  const t = useTranslations('common.footer');
  const { isAuthenticated, organizations, session } = useAuth();
  const pathname = usePathname();
  const year = new Date().getFullYear();

  // ── Dérivés par variant ────────────────────────────────────────────
  const isDefault = variant === 'default';
  const isCompact = variant === 'compact';
  const isMinimal = variant === 'minimal';
  const isForm = variant === 'form';

  const wantNewsletter = showNewsletter ?? isDefault;
  const wantLinks = showLinks ?? (!isMinimal && !isForm);
  const routeOrganizationHome = getOrganizationHomeFromPathname(pathname);
  const isAuthenticatedRoute = /^\/(?:dashboard|me|admin|o|portal)(?:\/|$)/.test(pathname);
  const showAuthenticatedLinks = isAuthenticated || isAuthenticatedRoute;
  const footerHomeHref =
    currentOrganizationPath(organizations, session?.currentOrganizationId) ??
    routeOrganizationHome ??
    (showAuthenticatedLinks ? dashboardPaths.home : publicPaths.home);
  const logoHref = routeOrganizationHome ?? footerHomeHref;
  const groups = buildFooterGroups(showAuthenticatedLinks, footerHomeHref, t);

  // ════════════════════════════════════════════════════════════════════
  // VARIANT — MINIMAL (une ligne)
  // ════════════════════════════════════════════════════════════════════
  if (isMinimal) {
    return (
      <footer className={cn('border-border/60 bg-muted/20 mt-auto border-t', className)}>
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 py-4 sm:flex-row">
          <p className="text-muted-foreground text-xs">
            © {year} {APP.name}
            {showVersion && <span className="ml-2 font-mono opacity-60">v{APP.version}</span>}
          </p>
          <div className="flex items-center gap-2">
            {showTheme && <ThemeToggle variant="icon" size="sm" />}
            {showLocale && <LocaleSwitcher variant="compact" size="sm" align="end" />}
            <span className="text-border" aria-hidden>
              ·
            </span>
            <a
              href={EXTERNAL_LINKS.terms}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground text-xs transition-colors"
            >
              {t('links.terms')}
            </a>
            <a
              href={EXTERNAL_LINKS.privacy}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground text-xs transition-colors"
            >
              {t('links.privacy')}
            </a>
          </div>
        </div>
      </footer>
    );
  }

  // ════════════════════════════════════════════════════════════════════
  // VARIANT — FORM (auth page, vertical centré)
  // ════════════════════════════════════════════════════════════════════
  if (isForm) {
    return (
      <footer
        className={cn(
          'border-border/60 mt-auto border-t',
          'mx-auto w-full max-w-md px-4 py-6',
          className,
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <SiteLogo
            variant="default"
            size="sm"
            href={logoHref}
            authenticatedHome={isAuthenticated}
          />
          <div className="flex items-center gap-1">
            {showTheme && <ThemeToggle variant="dropdown" size="sm" />}
            {showLocale && <LocaleSwitcher variant="compact" size="sm" align="end" />}
          </div>
        </div>
        <div className="text-muted-foreground mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
          <a
            href={EXTERNAL_LINKS.terms}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground transition-colors"
          >
            {t('links.terms')}
          </a>
          <span aria-hidden>·</span>
          <a
            href={EXTERNAL_LINKS.privacy}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground transition-colors"
          >
            {t('links.privacy')}
          </a>
          <span aria-hidden>·</span>
          <a href={EXTERNAL_LINKS.support} className="hover:text-foreground transition-colors">
            {t('links.contact')}
          </a>
        </div>
        <p className="text-muted-foreground/60 mt-3 text-center text-[10px]">
          © {year} {APP.name}
          {showVersion && <span className="ml-1 font-mono opacity-60">v{APP.version}</span>}
        </p>
      </footer>
    );
  }

  // ════════════════════════════════════════════════════════════════════
  // VARIANTS — DEFAULT / COMPACT (shared structure)
  // ════════════════════════════════════════════════════════════════════
  const containerClass = isCompact ? 'max-w-5xl' : 'max-w-7xl';
  const gridColsClass = isCompact
    ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
    : 'grid-cols-1 md:grid-cols-3 lg:grid-cols-6';
  const brandColSpan = isCompact ? 'lg:col-span-1' : 'lg:col-span-2';
  const navGroups = isCompact ? groups.slice(0, 2) : groups;

  return (
    <footer
      className={cn(
        'from-secondary/30 via-background to-background border-border/60 bg-linear-to-b mt-auto border-t',
        className,
      )}
    >
      {/* ════════════════════════════════════════════════════════════════
       *  NEWSLETTER (variant default uniquement)
       * ════════════════════════════════════════════════════════════════ */}
      {wantNewsletter && (
        <div className={cn('mx-auto w-full px-4 pt-10 md:px-6', containerClass)}>
          <NewsletterSignup
            variant="default"
            onSubmit={newsletterProps?.onSubmit}
            isPending={newsletterProps?.isPending}
            error={newsletterProps?.error}
          />
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
       *  MAIN GRID — Brand + N groups
       * ════════════════════════════════════════════════════════════════ */}
      {wantLinks && (
        <div className={cn('mx-auto w-full px-4 py-12 md:px-6', containerClass)}>
          <div className={cn('grid gap-10', gridColsClass)}>
            {/* ── Brand column ──────────────────────────────────────── */}
            <div className={brandColSpan}>
              <SiteLogo
                variant="default"
                size="md"
                href={logoHref}
                authenticatedHome={isAuthenticated}
              />

              <p className="text-muted-foreground mt-4 max-w-sm text-sm leading-6">
                {t('brandDescription')}
              </p>

              {/* Trust badges */}
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold">
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3" aria-hidden />
                  {t('taxCodeBadge')}
                </span>
                <span className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold">
                  <HugeiconsIcon icon={Shield01Icon} className="size-3" aria-hidden />
                  {t('securityBadge')}
                </span>
              </div>

              {/* Contact direct */}
              <div className="text-muted-foreground mt-6 space-y-1.5 text-xs">
                <p className="text-foreground flex items-center gap-1.5 font-semibold">
                  <HugeiconsIcon icon={Mail01Icon} className="size-3.5" aria-hidden />
                  {t('contactTitle')}
                </p>
                <a
                  href="tel:+237222201800"
                  className="hover:text-foreground block font-mono transition-colors"
                >
                  +237 222 20 18 00
                </a>
                <a
                  href="tel:8200"
                  className="hover:text-foreground block font-mono transition-colors"
                >
                  {t('freePhone')}
                </a>
              </div>
            </div>

            {/* ── Nav groups ───────────────────────────────────────── */}
            {navGroups.map((group) => (
              <FooterGroupBlock key={group.key} group={group} />
            ))}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
       *  BOTTOM BAR
       * ════════════════════════════════════════════════════════════════ */}
      <div className="border-border/60 border-t">
        <div
          className={cn(
            'mx-auto flex flex-col items-center justify-between gap-4 px-4 py-5 md:flex-row md:px-6',
            containerClass,
          )}
        >
          {/* ── Gauche : identité nationale ─────────────────────────── */}
          <p className="text-foreground inline-flex items-center gap-2 text-xs font-semibold">
            <span className="bg-primary size-2 rounded-full" aria-hidden />
            <span>{t('nationalIdentity')}</span>
          </p>

          {/* ── Centre : copyright ──────────────────────────────────── */}
          <p className="text-muted-foreground text-center text-xs">
            © {year} {APP.name} — MINFI · DGI
            {showVersion && <span className="ml-2 font-mono opacity-60">v{APP.version}</span>}
          </p>

          {/* ── Droite : theme + locale + legal ─────────────────────── */}
          <div className="flex items-center gap-2">
            {showTheme && <ThemeToggle variant="icon" size="sm" />}
            {showLocale && <LocaleSwitcher variant="compact" size="sm" align="end" side="top" />}
            <span className="text-border" aria-hidden>
              ·
            </span>
            <a
              href={EXTERNAL_LINKS.terms}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground text-xs transition-colors"
            >
              {t('links.terms')}
            </a>
            <a
              href={EXTERNAL_LINKS.privacy}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground text-xs transition-colors"
            >
              {t('links.privacy')}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

AppFooter.displayName = 'AppFooter';

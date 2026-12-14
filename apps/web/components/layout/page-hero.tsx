/**
 * Rôle : **Hero de page marketing** — bloc « metadata de la page »
 * pour les pages publiques (`/`, `/about`, `/features`, `/marketplace`,
 * `/support`). Rend eyebrow + titre XL + description + CTA primaire +
 * CTA secondaire + badges + slot `children` (pour un visuel/preview
 * sous le hero, comme la console contribuable collègue).
 *
 * **Extrait de la landing-page collègue** — le bloc hero était inline
 * dans `app/[locale]/page.tsx` (~80 lignes). Centralisé ici avec
 * variants pour servir `/about`, `/features` et `/marketplace` aussi.
 *
 * **3 variantes** :
 *
 *   1. **`variant="default"`** — pas de fond (transparent). Le caller
 *      gère le fond de section (ex. `<section className="bg-background">`).
 *      Usage : pages intérieures (`/about`, `/features`).
 *
 *   2. **`variant="gradient"`** — gradient subtil `from-background
 *      via-secondary to-background`. Aligné sur la landing-page
 *      collègue (`from-[#f8f9ff] via-[#eff4ff] to-[#f8f9ff]`).
 *      Usage : hero d'accueil (`/`).
 *
 *   3. **`variant="solid"`** — fond `bg-secondary` plat. Usage :
 *      pages marketplace / support où l'on veut un contraste net.
 *
 * **2 alignements** :
 *
 *   1. **`align="center"`** (défaut) — hero centré, CTA et badges
 *      centrés. Usage : landing, pages marketing.
 *   2. **`align="left"`** — texte à gauche, CTA sous le texte alignés
 *      à gauche. Usage : pages éditoriales (`/about`, `/features`).
 *
 * ⚠️ **`badges` — trust signals** — rendus en pills inline sous les
 *    CTA (ex. « Conforme CGI 2025 », « Chiffrement ANTIC », « 0 FCFA
 *    de frais cachés »). Chaque badge est `bg-transparent text-muted-
 *    foreground` avec une icône `text-primary`.
 *
 * ⚠️ **`actions` — discriminated union `{href}` / `{onClick}`** :
 *      - `{ href, label, icon?, variant? }` → `<Button render={<Link>}>
 *        <Link>` (navigation) ;
 *      - `{ onClick, label, icon?, variant? }` → `<Button onClick>`
 *        (action client) ;
 *      - `{ href, onClick }` → priorité `href` (navigation Link
 *        qui déclenche aussi `onClick` — utile pour fermer un
 *        Sheet après navigation).
 *    Le rendu utilise toujours `<Button>` de shadcn.
 *
 * ⚠️ **`eyebrow` + `eyebrowIcon`** — même signature que `PageHeader`
 *    (chips `bg-accent` + `text-primary` + dot). Aligné pour rester
 *    cohérent visuellement sur l'app entière.
 *
 * ⚠️ **`children` — slot preview** — pour embarquer un aperçu
 *    (console contribuable, dashboard preview, mockup). Le hero
 *    reste `text-center` / `text-left` selon `align`, mais les
 *    children sont rendus PLEINE LARGEUR (pas centrés, sauf si le
 *    caller le souhaite).
 *
 * ⚠️ **Pas de `'use client'`** — pure présentation, aucun state,
 *    aucun hook. Les `actions` avec `onClick` doivent venir d'un
 *    Client Component (le caller est responsable). RSC-compatible.
 *
 * ⚠️ **Tokens obligatoires** — pas d'hex. Le gradient utilise
 *    `from-background via-secondary to-background` (tokens du thème,
 *    bascule en dark mode automatiquement).
 *
 * Dépend de :
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@hugeicons/core-free-icons` (`ArrowRight01Icon` — CTA par défaut)
 *   - `@/i18n/navigation` (`Link` — CTA de navigation)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/page.tsx` (landing) — `variant="gradient" align="center"`
 *   - `app/[locale]/about/page.tsx` — `variant="default" align="left"`
 *   - `app/[locale]/features/page.tsx` — `variant="default" align="left"`
 *   - `app/[locale]/marketplace/page.tsx` — `variant="solid" align="center"`
 *   - `app/[locale]/support/page.tsx` — `variant="default" align="center"`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

import type { ReactNode } from 'react';

import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { Link } from '@/i18n/navigation';
import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du hero.
 */
export type PageHeroVariant = 'default' | 'gradient' | 'solid';

/**
 * Alignement du contenu.
 */
export type PageHeroAlign = 'left' | 'center';

/**
 * Variante du bouton CTA.
 */
export type PageHeroActionVariant =
  'default' | 'primary' | 'outline' | 'ghost' | 'link' | 'secondary' | 'destructive';

/**
 * Action CTA du hero — navigation OU callback.
 *
 * ⚠️ **`href` prioritaire** — si fourni, rendu en `<Button render={<Link>}>
 *    <Link>` (navigation). Si seul `onClick` fourni, rendu en
 *    `<Button onClick>` (action client).
 *
 * ⚠️ **`onClick` + `href`** — les deux exécutés (navigation + callback).
 *    Utile pour fermer un Sheet/Dialog après navigation.
 */
export interface PageHeroAction {
  /** Libellé du bouton (obligatoire). */
  label: string;
  /** Destination (Link i18n). Prioritaire sur `onClick`. */
  href?: string;
  /** Callback de clic (utilisé si `href` absent, ou en plus de `href`). */
  onClick?: () => void;
  /** Icône à gauche du label (défaut : `ArrowRight01Icon` pour primary). */
  icon?: IconSvgElement;
  /** Variante du bouton (défaut `'primary'` pour primaire, `'outline'` pour secondaire). */
  variant?: PageHeroActionVariant;
}

/**
 * Badge de trust signal (sous les CTA).
 */
export interface PageHeroBadge {
  /** Texte du badge. */
  label: string;
  /** Icône à gauche (rendue en `text-primary`). */
  icon?: IconSvgElement;
}

/**
 * Props du `<PageHero>`.
 */
export interface PageHeroProps {
  /**
   * Titre principal XL (obligatoire, rendu en `<h1>`).
   * Peut être du texte brut ou du JSX (mise en avant d'un mot avec
   * `<span className="text-primary">`).
   */
  title: ReactNode;

  /**
   * Description (défaut : `max-w-4xl`, `text-base md:text-lg`).
   */
  description?: string;

  /**
   * Eyebrow au-dessus du titre (uppercase + dot + icône optionnelle).
   */
  eyebrow?: string;

  /**
   * Icône de l'eyebrow.
   */
  eyebrowIcon?: IconSvgElement;

  /**
   * CTA primaire (cobalt `bg-primary`).
   */
  primaryAction?: PageHeroAction;

  /**
   * CTA secondaire (outline ou ghost).
   */
  secondaryAction?: PageHeroAction;

  /**
   * Trust signals affichés sous les CTA (pills inline).
   */
  badges?: PageHeroBadge[];

  /**
   * Alignement (défaut `'center'`).
   */
  align?: PageHeroAlign;

  /**
   * Variante visuelle (défaut `'default'` — transparent).
   */
  variant?: PageHeroVariant;

  /**
   * Slot sous le hero (aperçu, dashboard preview, mockup).
   * Rendu en pleine largeur (pas centré) — le caller gère l'alignement
   * interne de son slot.
   */
  children?: ReactNode;

  /**
   * Classe CSS additionnelle sur le `<section>` racine.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes de fond par variante.
 */
const VARIANT_BG_CLASSES: Record<PageHeroVariant, string> = {
  default: '',
  gradient: 'bg-gradient-to-b from-background via-secondary to-background',
  solid: 'bg-secondary',
};

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rend un CTA (`<Button>` avec `render={<Link>}` si `href`, sinon
 * `onClick`). Icône par défaut = `ArrowRight01Icon` pour primary.
 */
function renderAction(action: PageHeroAction, isPrimary: boolean) {
  const variant = action.variant ?? (isPrimary ? 'primary' : 'outline');
  const buttonVariant = variant === 'primary' ? 'default' : variant;
  const defaultIcon = isPrimary ? ArrowRight01Icon : undefined;
  const icon = action.icon ?? defaultIcon;

  const content = (
    <>
      {action.label}
      {icon && <HugeiconsIcon icon={icon} className="size-4" aria-hidden="true" />}
    </>
  );

  const button = (
    <Button
      variant={buttonVariant}
      onClick={action.onClick}
      className="h-12 px-6 text-sm font-semibold"
    >
      {content}
    </Button>
  );

  if (action.href) {
    return (
      <Button
        render={<Link href={action.href} onClick={action.onClick} />}
        variant={buttonVariant}
        className="h-12 px-6 text-sm font-semibold"
      >
        {content}
      </Button>
    );
  }

  return button;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hero de page marketing — eyebrow + titre XL + description + CTA +
 * badges + preview slot.
 *
 * @example Landing page (gradient + preview dashboard)
 *   ```tsx
 *   <PageHero
 *     variant="gradient"
 *     eyebrow="Portail officiel du Cameroun · MINFI & DGI"
 *     title="La plateforme unifiée pour piloter votre entreprise"
 *     description="Centralisez comptabilité, facturation et télépaiements."
 *     primaryAction={{ label: 'Commencer', href: '/register' }}
 *     secondaryAction={{ label: 'Découvrir', href: '#features', variant: 'outline' }}
 *     badges={[
 *       { label: 'Conforme CGI 2025', icon: Shield01Icon },
 *       { label: 'Chiffrement ANTIC', icon: LockKeyIcon },
 *     ]}
 *   >
 *     <DashboardPreview />
 *   </PageHero>
 *   ```
 *
 * @example Page about (align left + pas de preview)
 *   ```tsx
 *   <PageHero
 *     variant="default"
 *     align="left"
 *     eyebrow="À propos"
 *     title="Le Guichet Unique du Contribuable"
 *     description="Une infrastructure numérique pour les entreprises camerounaises."
 *     primaryAction={{ label: 'Voir les fonctionnalités', href: '/features' }}
 *   />
 *   ```
 */
export function PageHero({
  title,
  description,
  eyebrow,
  eyebrowIcon,
  primaryAction,
  secondaryAction,
  badges,
  align = 'center',
  variant = 'default',
  children,
  className,
}: PageHeroProps) {
  const isCenter = align === 'center';
  return (
    <section
      className={cn(
        // Padding
        'px-4 py-16 md:px-6 md:py-20',
        // Background variant
        VARIANT_BG_CLASSES[variant],
        className,
      )}
    >
      <div className="mx-auto max-w-5xl">
        {/* ── Bloc texte ─────────────────────────────────────────────── */}
        <div
          className={cn(
            'flex flex-col',
            isCenter ? 'items-center text-center' : 'items-start text-left',
          )}
        >
          {/* Eyebrow (chip avec dot) */}
          {eyebrow && (
            <div className="bg-accent text-foreground inline-flex max-w-full items-center gap-2 rounded-full px-4 py-2 text-[11px] font-semibold uppercase tracking-wide sm:text-xs">
              {eyebrowIcon ? (
                <HugeiconsIcon
                  icon={eyebrowIcon}
                  className="text-primary size-4 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <span className="bg-primary size-2 shrink-0 rounded-full" aria-hidden="true" />
              )}
              <span>{eyebrow}</span>
            </div>
          )}

          {/* Titre XL */}
          <h1
            className={cn(
              'text-foreground mt-7 max-w-5xl font-bold leading-tight tracking-tight',
              'text-3xl sm:text-4xl md:text-[44px] md:leading-[1.18]',
            )}
          >
            {title}
          </h1>

          {/* Description */}
          {description && (
            <p className="text-muted-foreground mt-5 max-w-4xl text-base leading-7 md:text-lg">
              {description}
            </p>
          )}

          {/* CTA row */}
          {(primaryAction || secondaryAction) && (
            <div
              className={cn(
                'mt-7 flex w-full flex-col gap-3 sm:w-auto sm:flex-row',
                isCenter && 'justify-center',
              )}
            >
              {primaryAction && renderAction(primaryAction, true)}
              {secondaryAction && renderAction(secondaryAction, false)}
            </div>
          )}

          {/* Badges de trust */}
          {badges && badges.length > 0 && (
            <div
              className={cn(
                'text-muted-foreground mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium sm:text-sm',
                isCenter && 'justify-center',
              )}
            >
              {badges.map((badge, i) => (
                <span key={`${badge.label}-${i}`} className="inline-flex items-center gap-1.5">
                  {badge.icon && (
                    <HugeiconsIcon
                      icon={badge.icon}
                      className="text-primary size-4"
                      aria-hidden="true"
                    />
                  )}
                  {badge.label}
                  {/* Dot séparateur entre badges, sauf dernier */}
                  {i < badges.length - 1 && (
                    <span className="text-border hidden sm:inline" aria-hidden="true">
                      •
                    </span>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* ── Slot preview (children) ───────────────────────────────── */}
        {children && <div className="mt-12 md:mt-16">{children}</div>}
      </div>
    </section>
  );
}

PageHero.displayName = 'PageHero';

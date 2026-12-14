/**
 * Rôle : **Logo identitaire GUC** — rend le bloc marque + branding
 * (wordmark + tag gouvernemental + sous-titre). Composition réutilisable
 * extraite du `landing-page` où elle était dupliquée 3 fois (`<header>`,
 * `<footer>`, `<auth-split>`). Centralisée ici avec variants
 * `compact` / `default` / `mark-only` et tailles `sm` / `md` / `lg`.
 *
 * **Règle d'or — image OU texte, jamais les deux** :
 *
 *   - **Image fournie ET chargée** → SEULE l'image est rendue. Le
 *     wordmark « GUC », le tag `MINFI / DGI` et le sous-titre sont
 *     SUPPRIMÉS. Justification : l'image est un logo complet
 *     (wordmark + marque intégrés), afficher le texte à côté serait
 *     redondant. C'est le mode recommandé pour un branding
 *     professionnel.
 *
 *   - **Image absente OU échouée** → fallback icon `<BankIcon />` sur
 *     fond navy + texte (wordmark « GUC », tag, sous-titre selon
 *     variant). C'est le comportement « dégradé » quand aucun logo
 *     image n'est configuré.
 *
 * **3 variantes** (impactent le rendu UNIQUEMENT en mode texte, pas
 * en mode image) :
 *
 *   1. **`variant="default"`** — marque + « GUC » + tag `MINFI / DGI`
 *      + sous-titre (masqué `< sm`). En mode image, conteneur wide
 *      `h-N w-N` (~4:1). Usage : header public, footer, page auth.
 *
 *   2. **`variant="compact"`** — marque + « GUC » uniquement (pas de
 *      tag ni sous-titre). En mode image, conteneur carré `size-N`
 *      (compact pour les marks). Usage : sidebar app, topbar dense,
 *      menu mobile.
 *
 *   3. **`variant="mark-only"`** — marque seule (image ou carré
 *      navy + icône). Aucun texte, JAMAIS. Usage : sidebar repliée,
 *      favicon, icône seule. En mode image, conteneur carré `size-N`.
 *
 * **Sizing Next.js — `fill` + `sizes` + conteneur responsive** :
 *
 *   - Le conteneur `<span>` porte la taille responsive via classes
 *     Tailwind (`size-11`, `h-11 w-44`, etc.) — c'est lui qui définit
 *     les dimensions finales.
 *   - L'`<Image>` utilise `fill` (pas de `width`/`height` props) —
 *     l'image est `position: absolute; inset: 0; width: 100%; height:
 *     100%` et `object-contain` la fait tenir dans le conteneur en
 *     préservant le ratio source.
 *   - La prop `sizes` (string CSS) informe le navigateur de la taille
 *     de rendu finale pour qu'il choisisse le bon breakpoint srcset.
 *     Valeurs : carré `"36px"|"44px"|"56px"`, wide
 *     `"144px"|"176px"|"224px"`.
 *
 *   ⚠️ **Pas de `width`/`height` magiques** — l'ancienne version
 *      avait `width={1000} height={200}` (incompatible avec un logo
 *      carré). Maintenant : `fill` s'adapte à n'importe quel ratio.
 *      Le conteneur impose la taille, `object-contain` préserve le
 *      ratio de l'image source.
 *
 *   ⚠️ **`markClassName` avec dimensions custom** — si vous overridez
 *      la taille via `markClassName`, vous DEVEZ fournir **largeur
 *      ET hauteur explicites** (`!w-32 !h-8`), JAMAIS `h-auto` seul.
 *      Raison : `next/image fill` positionne l'image en `absolute`,
 *      donc elle ne contribue pas à la hauteur du parent. Un parent
 *      `h-auto` sans autre contenu aurait une hauteur de 0 et
 *      l'image serait invisible.
 *
 * **Marque (mark) — 2 modes de rendu** :
 *
 *   1. **`logoSrc` fourni + chargé** → `<Image fill>` + `object-contain`
 *      dans un conteneur à taille explicite (square ou wide selon
 *      variant). Support `darkLogoSrc` (2 `<Image fill>` superposés,
 *      l'un `dark:hidden`, l'autre `hidden dark:block`).
 *
 *   2. **`logoSrc` absent OU image en erreur** → fallback `<BankIcon />`
 *      sur fond `bg-sidebar-primary` (navy brand), taille carrée
 *      `size-N`. Comportement historique préservé.
 *
 * ⚠️ **Fallback image → icône** — si le fichier logo échoue à charger
 *    (`onError`), le composant bascule automatiquement sur
 *    `<BankIcon />` via `useState` (état `imgError`). Pas d'`<img>`
 *    cassé visible. Pas de reset si `logoSrc` change dynamiquement
 *    (le caller doit passer une URL stable).
 *
 * ⚠️ **Dark mode — 2 `<Image>` superposés** — quand `darkLogoSrc` est
 *    fourni :
 *      - `<Image src={logoSrc} className="… dark:hidden" />` — visible
 *        en clair, caché en sombre ;
 *      - `<Image src={darkLogoSrc} className="… hidden dark:block" />`
 *        — visible en sombre, caché en clair.
 *    Ne PAS utiliser `<picture><source media="(prefers-color-scheme:
 *    dark)">` — Tailwind `dark:` utilise la classe `.dark` sur
 *    `<html>`, PAS la media query système. Les deux mécanismes sont
 *    indépendants.
 *
 *    ⚠️ **Les 2 images sont chargées** — `priority` s'applique aux
 *      deux. Coût : 1 preload supplémentaire, négligeable pour un
 *      logo (SVG ou PNG léger).
 *
 * ⚠️ **`priority` (défaut `false`)** — active `loading="eager"` +
 *    `fetchPriority="high"` sur les `<Image>`. À activer dans le
 *    header public (LCP). Laisser `false` en footer / sidebar / auth
 *    (contexte secondaire, pas dans le critical path).
 *
 * ⚠️ **Alt text — auto-détecté** :
 *      - image affichée OU variant `mark-only` → `alt = "GUC"`
 *        (l'image / l'icône porte TOUT le sens, un lecteur d'écran
 *        doit la lire) ;
 *      - icon fallback + texte → `alt = ""` (décoratif, le wordmark
 *        « GUC » à côté porte l'information accessible).
 *    Surchargeable via `alt` si le contexte exige plus de précision
 *    (« GUC Cameroun », « Portail MINFI/DGI »…).
 *
 * ⚠️ **Tokens obligatoires** — quand `logoSrc` est absent, la marque
 *    utilise `bg-sidebar-primary` (navy brand). Le tag utilise
 *    `bg-secondary text-secondary-foreground`. Le sous-titre utilise
 *    `text-muted-foreground`. **Aucun hex hardcodé** — sinon le dark
 *    mode casse (les tokens basculent, pas les hex).
 *
 * ⚠️ **Lien optionnel** — `href` par défaut `/` (Link i18n).
 *    `href={null}` désactive le wrapper `<Link>` et rend un `<div>`
 *    (utile si le logo est déjà dans un lien parent, pour éviter
 *    `<a><a></a></a>` — HTML invalide).
 *
 * ⚠️ **`onClick` optionnel** — utile dans les `<Sheet>` mobiles
 *    (fermer le Sheet après navigation). Le composant n'appelle
 *    PAS `router.push` — c'est le rôle du caller (composition Link).
 *
 * ⚠️ **`'use client'` — justification** — le composant utilise
 *    `useState` pour l'error fallback (`onError` sur `<Image>`). Un
 *    consommateur RSC (Server Component) crée un boundary client
 *    automatiquement (Next.js gère). Aucune conséquence fonctionnelle.
 *
 * Dépend de :
 *   - `react` (`useState`)
 *   - `@/i18n/navigation` (`Link` — locale-aware)
 *   - `@hugeicons/core-free-icons` (`BankIcon` — fallback)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `next/image` (`Image` — optimisation + fill + sizes)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-sidebar.tsx` — `variant="compact" size="md"`
 *   - `components/layout/public-site-header.tsx` — `variant="default" size="md"`
 *   - `components/layout/app-footer.tsx` — `variant="default" size="sm"`
 *   - `components/layout/auth-split-layout.tsx` — `variant="default" size="lg"`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { useState } from 'react';

import { BankIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import Image from 'next/image';

import { Link } from '@/i18n/navigation';
import { dashboardPaths } from '@/lib/constants/routes';
import { currentOrganizationPath } from '@/lib/utils/organization-path';
import { useAuth } from '@/providers/auth-provider';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du logo.
 *
 *   - `'default'` — marque + wordmark « GUC » + tag + sous-titre
 *     (mode texte uniquement). En mode image : conteneur wide (~4:1).
 *   - `'compact'` — marque + « GUC » (pas de tag ni sous-titre, mode
 *     texte uniquement). En mode image : conteneur carré.
 *   - `'mark-only'` — marque seule, jamais de texte. En mode image :
 *     conteneur carré.
 */
export type SiteLogoVariant = 'default' | 'compact' | 'mark-only';

/**
 * Taille du logo (impacte marque, wordmark et sous-titre
 * proportionnellement).
 *
 *   - `'sm'` — marque 36px, wordmark `text-sm` ;
 *   - `'md'` — marque 44px, wordmark `text-base` (défaut) ;
 *   - `'lg'` — marque 56px, wordmark `text-lg`.
 */
export type SiteLogoSize = 'sm' | 'md' | 'lg';

/**
 * Props du `<SiteLogo>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le composant est
 *    utilisé dans 4 contextes (header, footer, sidebar, auth) avec
 *    des besoins différents. Chaque prop doit être auto-documentée.
 */
export interface SiteLogoProps {
  /**
   * Variante visuelle (défaut `'default'`).
   *
   * ⚠️ Utiliser `'compact'` dans une sidebar et `'mark-only'` en
   *    mode replié pour éviter les débordements.
   */
  variant?: SiteLogoVariant;

  /**
   * Taille du logo (défaut `'md'`).
   *
   * ⚠️ `'lg'` est réservé aux pages auth (`auth-split-layout`) et au
   *    footer — dans une sidebar dense, préférer `'sm'` ou `'md'`.
   *
   * ⚠️ **Responsive** — le caller choisit la taille par breakpoint
   *    via 2 instances (`className="md:hidden"` + `className="hidden
   *    md:block"`) ou via un seul avec la taille qui convient au
   *    plus grand écran.
   */
  size?: SiteLogoSize;

  /**
   * Destination du lien.
   *
   *   - `string` (défaut `'/'`) — wrap dans `<Link>` i18n ;
   *   - `null` — pas de lien, rend un `<div>` (utile si déjà dans un
   *     `<Link>` parent — évite `<a><a></a></a>`).
   */
  href?: string | null;

  /**
   * Utilise la destination de l'organisation active, puis le dashboard
   * global si aucune organisation n'est active.
   */
  authenticatedHome?: boolean;

  /**
   * URL de l'image logo (light mode).
   *
   * ⚠️ **Format recommandé** : SVG ou PNG transparent. Ratio
   *    typique : 4:1 (logo complet avec wordmark) ou 1:1 (mark
   *    carré). L'`object-contain` s'adapte à n'importe quel ratio.
   *
   * ⚠️ **Quand fourni ET chargé** — mode image : le wordmark
   *    « GUC », le tag `MINFI / DGI` et le sous-titre sont
   *    SUPPRIMÉS. L'image porte tout le branding.
   *
   * ⚠️ **Fallback** : si l'image échoue à charger, le composant
   *    bascule automatiquement sur `<BankIcon />` (via `onError`) +
   *    le mode texte (wordmark, tag, sous-titre). Aucune erreur
   *    visible côté UI.
   *
   * ⚠️ **Absent** → fallback immédiat sur `<BankIcon />` + mode
   *    texte — comportement historique.
   */
  logoSrc?: string;

  /**
   * URL de l'image logo pour le mode sombre (optionnel).
   *
   * ⚠️ **Si fourni** — 2 `<Image>` superposés (un `dark:hidden`, un
   *    `hidden dark:block`). Le dark mode utilise la classe `.dark`
   *    sur `<html>` (Tailwind), PAS la media query système — ne PAS
   *    utiliser `<picture><source media="(prefers-color-scheme: dark)">`.
   *
   * ⚠️ **Si absent** — l'image `logoSrc` s'affiche en clair ET en
   *    sombre (le caller garantit la compatibilité, ex. logo
   *    transparent qui fonctionne dans les deux modes).
   *
   * ⚠️ **Les 2 images sont chargées** — `priority` s'applique aux
   *    deux. Coût : 1 preload supplémentaire, négligeable pour un
   *    logo.
   */
  darkLogoSrc?: string;

  /**
   * Texte alternatif de l'image logo.
   *
   * ⚠️ **Auto-détecté** :
   *      - image affichée OU variant `mark-only` → `'GUC'` (le logo
   *        porte tout le sens accessible) ;
   *      - icon fallback + texte → `''` (décoratif, le wordmark
   *        « GUC » à côté porte l'information).
   *    Surcharger si le contexte exige plus de précision
   *    (« GUC Cameroun », « Portail MINFI/DGI »…).
   */
  alt?: string;

  /**
   * `true` → `loading="eager"` + `fetchPriority="high"` sur l'image
   * (LCP critique). À activer dans le header public.
   *
   * ⚠️ Défaut `false` — laisser `false` en footer / sidebar / auth
   *    pour ne pas polluer le preload de la page d'accueil.
   */
  priority?: boolean;

  /**
   * Afficher le tag `MINFI / DGI` (défaut `true`).
   *
   * ⚠️ **Ignoré si `variant !== 'default'`** (compact et mark-only
   *    n'affichent jamais le tag) OU **si l'image est affichée**
   *    (mode image → pas de texte du tout).
   */
  showGovernmentTag?: boolean;

  /**
   * Afficher le sous-titre « Guichet Unique du Contribuable ·
   * Cameroun » (défaut `true`, masqué en `< sm` par `hidden sm:block`).
   *
   * ⚠️ **Ignoré si `variant !== 'default'`** OU **si l'image est
   *    affichée**.
   */
  showSubtitle?: boolean;

  /**
   * Callback au clic sur le lien (utile pour fermer un Sheet mobile
   * après navigation). N'affecte PAS la navigation.
   */
  onClick?: () => void;

  /**
   * Classe CSS additionnelle sur le conteneur racine (utile pour
   * ajuster marges, `min-w-0` en sidebar, etc.).
   */
  className?: string;

  /**
   * Classe CSS additionnelle sur le conteneur de la marque (le
   * carré / wide container de l'image).
   *
   * ⚠️ **Override des dimensions — LES DEUX obligatoires** — si
   *    vous voulez une taille custom, fournissez largeur ET hauteur
   *    explicites avec le modificateur `!` :
   *      - `markClassName="!w-32 !h-8"` ✓ (les 2 dimensions)
   *      - `markClassName="w-32 h-auto"` ✗ (h-auto = 0px, image
   *        invisible car `fill` ne contribue pas à la hauteur)
   *
   * ⚠️ **Cas d'usage — logo wide avec `compact`/`mark-only`** — par
   *    défaut ces variants utilisent un conteneur carré `size-N`.
   *    Pour un logo wide dans ces variants, forcer
   *    `markClassName="!h-11 !w-44"`.
   *
   * ⚠️ **Cas d'usage — padding** : pour un logo qui a besoin de
   *    respirer, passer `markClassName="p-1"` (n'affecte PAS les
   *    dimensions, juste le padding interne).
   *
   * ⚠️ **Cas d'usage — fond transparent forcé** : si le logo a
   *    déjà un fond intégré, `markClassName="bg-transparent"` (par
   *    défaut la marque devient transparente dès que `logoSrc` est
   *    fourni, mais ce prop force l'inverse si besoin).
   */
  markClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Conteneur **carré** — utilisé pour le fallback icon ET pour les
 * images en variant `compact` / `mark-only` (typiquement des marks
 * carrés).
 *
 * ⚠️ **`size-N`** = Tailwind shorthand pour `w-N h-N`. Le conteneur a
 *    une dimension explicite — indispensable pour `next/image fill`
 *    (qui positionne l'image en absolu).
 */
const SQUARE_SIZE_CLASSES: Record<SiteLogoSize, string> = {
  sm: 'size-9', // 36×36
  md: 'size-11', // 44×44
  lg: 'size-14', // 56×56
};

/**
 * Conteneur **wide** — utilisé pour l'image en variant `default`
 * (typiquement un logo complet avec wordmark intégré, ratio ~4:1).
 *
 * ⚠️ **Ratio** : sm = 36×144 (1:4), md = 44×176 (1:4), lg = 56×224
 *    (1:4). Le conteneur laisse de l'espace horizontal pour que
 *    `object-contain` affiche le logo à son ratio naturel sans
 *    letterboxing vertical.
 *
 * ⚠️ **Si votre logo n'est PAS 4:1** — `object-contain` s'adapte
 *    quand même (letterboxing horizontal ou vertical). Pour un ratio
 *    différent, override via `markClassName="!h-11 !w-36"` par ex.
 */
const WIDE_SIZE_CLASSES: Record<SiteLogoSize, string> = {
  sm: 'h-9 w-26',
  md: 'h-10 w-30', // 44×176
  lg: 'h-15 w-25', // 56×224
};

/**
 * Taille de l'icône `BankIcon` (fallback) à l'intérieur de la marque
 * carrée.
 */
const MARK_ICON_SIZE_CLASSES: Record<SiteLogoSize, string> = {
  sm: 'size-4',
  md: 'size-6',
  lg: 'size-7',
};

/**
 * Taille du wordmark `GUC` (mode texte uniquement).
 */
const WORDMARK_SIZE_CLASSES: Record<SiteLogoSize, string> = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-lg',
};

/**
 * Taille du sous-titre (mode texte uniquement).
 */
const SUBTITLE_SIZE_CLASSES: Record<SiteLogoSize, string> = {
  sm: 'text-[10px]',
  md: 'text-xs',
  lg: 'text-sm',
};

/**
 * `sizes` hint pour next/image — conteneur carré.
 *
 * ⚠️ **Valeur FIXE, pas responsive** — la prop `size` gère déjà la
 *    responsivité (le caller choisit la taille). Le `sizes` ne sert
 *    qu'à aider le navigateur à choisir le bon breakpoint srcset
 *    pour l'image.
 */
const SQUARE_IMAGE_SIZES: Record<SiteLogoSize, string> = {
  sm: '36px',
  md: '44px',
  lg: '56px',
};

/**
 * `sizes` hint pour next/image — conteneur wide (ratio ~4:1).
 */
const WIDE_IMAGE_SIZES: Record<SiteLogoSize, string> = {
  sm: '144px',
  md: '176px',
  lg: '224px',
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Logo identitaire GUC — image logo (avec fallback icon) + wordmark
 * + tag + sous-titre. **Image OU texte, jamais les deux.**
 *
 * @example Header public — logo image (light + dark), avec LCP prioritaire
 *   ```tsx
 *   <SiteLogo
 *     href="/"
 *     variant="default"
 *     size="md"
 *     logoSrc="/branding/guc-logo.svg"
 *     darkLogoSrc="/branding/guc-logo-dark.svg"
 *     priority
 *   />
 *   // → wide container 44×176, image seule, pas de texte
 *   ```
 *
 * @example Sidebar app — logo compact (image mark carré)
 *   ```tsx
 *   <SiteLogo
 *     variant="compact"
 *     size="sm"
 *     logoSrc="/branding/guc-mark.svg"
 *   />
 *   // → container 36×36, image seule, pas de texte
 *   ```
 *
 * @example Mode replié — logo mark-only (image)
 *   ```tsx
 *   <SiteLogo variant="mark-only" logoSrc="/branding/guc-mark.svg" />
 *   // → container 44×44, image seule, pas de texte
 *   ```
 *
 * @example Fallback icon (pas d'image fournie) — mode texte
 *   ```tsx
 *   <SiteLogo variant="compact" size="sm" logoSrc={undefined} />
 *   // → container 36×36, BankIcon + "GUC" (pas de tag ni sous-titre)
 *   ```
 *
 * @example Fallback icon default — mode texte complet
 *   ```tsx
 *   <SiteLogo variant="default" size="md" logoSrc={undefined} />
 *   // → BankIcon + "GUC" + tag MINFI/DGI + sous-titre
 *   ```
 *
 * @example Sheet mobile (fermer au clic)
 *   ```tsx
 *   <SiteLogo
 *     href="/"
 *     logoSrc="/branding/guc-logo.svg"
 *     onClick={() => setSheetOpen(false)}
 *   />
 *   ```
 *
 * @example Logo wide custom en mode compact (override dimensions)
 *   ```tsx
 *   <SiteLogo
 *     variant="compact"
 *     logoSrc="/branding/guc-wide.svg"
 *     markClassName="!h-11 !w-44"
 *   />
 *   ```
 */
export function SiteLogo({
  variant = 'mark-only',
  size = 'md',
  href = '/',
  logoSrc = '/icons/logo.png',
  darkLogoSrc = '/icons/logo-dark.png',
  alt,
  priority = false,
  showGovernmentTag = true,
  showSubtitle = true,
  authenticatedHome = false,
  onClick,
  className,
  markClassName,
}: SiteLogoProps) {
  const { organizations, session } = useAuth();
  const linkHref = authenticatedHome
    ? (currentOrganizationPath(organizations, session?.currentOrganizationId) ??
      dashboardPaths.home)
    : href;

  // ⚠️ **State local — fallback image cassée** — bascule sur BankIcon
  //    si l'image échoue. Ne réinitialise PAS si `logoSrc` change
  //    dynamiquement (comportement attendu — le caller fournit une
  //    URL stable).
  const [imgError, setImgError] = useState(false);

  const isDefault = variant === 'default';
  const isMarkOnly = variant === 'mark-only';

  // ── Décisions de rendu ─────────────────────────────────────────────

  /**
   * Faut-il afficher l'image logo (ou le fallback icon) ?
   * `true` = image affichée, `false` = fallback icon.
   */
  const showImage = Boolean(logoSrc) && !imgError;

  /**
   * Faut-il afficher le fond navy derrière la marque ?
   *   - Image logo → `false` (l'image a son propre fond) ;
   *   - Fallback icon → `true` (l'icône nécessite un contraste).
   */
  const showMarkBackground = !showImage;

  /**
   * Faut-il afficher le texte (wordmark + tag + sous-titre) ?
   *
   * ⚠️ **`true` UNIQUEMENT si fallback icon ET variant ≠ mark-only**
   *    — c'est-à-dire le mode dégradé (pas d'image configurée).
   *    Dès qu'une image est affichée, elle porte TOUT le branding :
   *    pas de wordmark, pas de tag, pas de sous-titre.
   */
  const showText = !showImage && !isMarkOnly;

  /**
   * Alt text — auto-détecté :
   *   - image affichée → le logo porte tout le sens, alt = "GUC" ;
   *   - mark-only (image OU icône) → idem, alt = "GUC" ;
   *   - icon fallback + texte → décoratif (le wordmark « GUC »
   *     porte le sens), alt = "".
   */
  const resolvedAlt = alt ?? (showImage || isMarkOnly ? 'GUC' : '');

  /**
   * Classes du conteneur — carré ou wide selon variant + présence
   * d'image.
   *
   *   - `default` + image → wide (`h-N w-N`, ratio 4:1)
   *   - `compact`/`mark-only` + image → carré (`size-N`)
   *   - fallback icon (tous variants) → carré (`size-N`)
   */
  const containerSizeClasses =
    showImage && isDefault ? WIDE_SIZE_CLASSES[size] : SQUARE_SIZE_CLASSES[size];

  /**
   * `sizes` hint pour `next/image` — aligné avec le conteneur.
   */
  const imageSizes = showImage && isDefault ? WIDE_IMAGE_SIZES[size] : SQUARE_IMAGE_SIZES[size];

  // ── Marque (image OU carré navy + icône) ──────────────────────────
  const mark = (
    <span
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg',
        showMarkBackground && 'bg-sidebar-primary text-sidebar-primary-foreground',
        containerSizeClasses,
        markClassName,
      )}
      data-slot="site-logo-mark"
    >
      {showImage ? (
        <>
          {/* Light mode — toujours rendu, caché en dark si darkLogoSrc fourni */}
          <Image
            src={logoSrc!}
            alt={resolvedAlt}
            fill
            sizes={imageSizes}
            className={cn('object-contain', darkLogoSrc && 'dark:hidden')}
            onError={() => setImgError(true)}
            preload={priority}
            data-slot="site-logo-img"
          />
          {/* Dark mode — uniquement si darkLogoSrc fourni */}
          {darkLogoSrc && (
            <Image
              src={darkLogoSrc}
              alt={resolvedAlt}
              fill
              sizes={imageSizes}
              className="hidden object-contain dark:block"
              onError={() => setImgError(true)}
              preload={priority}
              data-slot="site-logo-img-dark"
            />
          )}
        </>
      ) : (
        <HugeiconsIcon
          icon={BankIcon}
          className={MARK_ICON_SIZE_CLASSES[size]}
          aria-hidden="true"
          data-slot="site-logo-icon"
        />
      )}
    </span>
  );

  // ── Contenu (marque + texte optionnel) ────────────────────────────
  const content = (
    <span className="flex min-w-0 items-center gap-3">
      {mark}
      {showText && (
        <span className="min-w-0">
          {/* Wordmark « GUC » + tag gouvernemental */}
          <span
            className={cn(
              'text-foreground flex items-center gap-2 font-bold',
              WORDMARK_SIZE_CLASSES[size],
            )}
          >
            <span>GUC</span>
            {isDefault && showGovernmentTag && (
              <span className="bg-secondary text-secondary-foreground rounded px-1.5 py-0.5 text-[10px] font-medium">
                MINFI / DGI
              </span>
            )}
          </span>
          {/* Sous-titre (masqué en < sm) */}
          {isDefault && showSubtitle && (
            <span
              className={cn('text-muted-foreground hidden sm:block', SUBTITLE_SIZE_CLASSES[size])}
            >
              Guichet Unique du Contribuable · Cameroun
            </span>
          )}
        </span>
      )}
    </span>
  );

  // ── Wrapper : Link ou div ──────────────────────────────────────────
  if (linkHref === null) {
    return (
      <div className={cn('inline-flex items-center', className)} data-slot="site-logo">
        {content}
      </div>
    );
  }

  return (
    <Link
      href={linkHref}
      onClick={onClick}
      className={cn(
        'inline-flex items-center',
        'focus-visible:ring-ring rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        className,
      )}
      aria-label="GUC Cameroun, accueil"
      data-slot="site-logo"
    >
      {content}
    </Link>
  );
}

SiteLogo.displayName = 'SiteLogo';

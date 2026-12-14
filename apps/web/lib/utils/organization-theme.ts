/**
 * Rôle : **Dérivation intelligente du thème d'une organisation**.
 * Transforme les 3-5 couleurs brutes fournies par le tenant
 * (`primaryColor`, `secondaryColor`, `accentColor`, `fontFamily`,
 * `borderRadius`) en un **override complet des tokens de couleur,
 * typographie et ombres** du design system GUC, en préservant l'intensité
 * structurelle du thème
 * (contrastes, hiérarchie des surfaces, chromas relatifs).
 *
 * **Pourquoi ce fichier existe** — avant, `auth-split-layout.tsx`
 * faisait :
 *
 *   ```ts
 *   style={{ '--primary': '#511414', '--secondary': '#000000' }}
 *   ```
 *
 *   Résultat : un bouton `bg-primary` devenait rouge foncé, mais
 *   le background restait bleuté, le foreground restait bleu-nuit,
 *   les bordures restaient slate-blue. Thème cassé — un rouge sur
 *   fond bleu avec bordures bleues = dissonance visuelle.
 *
 * **La solution** — dériver la palette COMPLÈTE en partant du HUE du
 * tenant, mais en appliquant le profil **L/C structurel** du thème
 * GUC. C'est-à-dire :
 *
 *   - `--primary` : utilise le hue du tenant, mais clame son L dans
 *     la plage où un bouton reste lisible ([0.35, 0.65] light,
 *     [0.50, 0.72] dark) — un user qui pick `#000` obtient un
 *     primary "dark red" utilisable, pas un bouton invisible ;
 *   - `--foreground` : hue du tenant, L=0.20 (fixe — c'est le L du
 *     texte principal, invariant), C=brandC × 0.23 (ratio du thème
 *     actuel) ;
 *   - `--background` : hue du tenant, L=0.985, C=brandC × 0.06 ;
 *   - `--secondary`, `--accent` : hue du tenant (`accentColor` si
 *     chromatique, sinon primary), L/C dérivés du slot "surface
 *     secondaire" du thème actuel ;
 *   - `--muted`, `--border`, `--sidebar-*` : hue du tenant, L/C
 *     dérivés de leur slot respectif ;
 *   - `--card`, `--popover` : pure white (L=1, C=0) — invariant,
 *     les cards doivent toujours être neutres pour se détacher du
 *     fond tinté ;
 *   - `--destructive`, `--success`, `--warning`, `--info` :
 *     restent les couleurs sémantiques GUC, indépendantes de la
 *     marque. Elles sont néanmoins incluses dans le style scoped pour
 *     que les dialogs portalisés disposent du même jeu complet de tokens.
 *
 * **Intensité préservée** — le `brandChroma` est clampé dans
 * `[0.06, 0.18]` :
 *   - `< 0.06` (user pick `#E8D5C4` beige) → clampé à 0.06 : le
 *     thème reste **visiblement coloré**, pas quasi-gris ;
 *   - `> 0.18` (user pick `#FF0000` pur) → clampé à 0.18 : le thème
 *     reste **lisible**, pas neon-douloureux.
 *
 * Résultat : le thème final est **cohérent** (toutes les surfaces
 * partagent le hue du tenant) et **calibré** (contraste WCAG AA sur
 * les boutons, hiérarchie des surfaces préservée).
 *
 * **Fallbacks robustes** :
 *   - `theme` null → aucun override, le thème GUC par défaut joue ;
 *   - `primaryColor` invalide (`'garbage'`) → fallback au hue du
 *     thème (#2878b8 cobalt) ;
 *   - `primaryColor` absent mais `secondaryColor` présent → utilise
 *     `secondaryColor` comme source du brand hue ;
 *   - `secondaryColor`/`accentColor` achromatiques (`#000`) →
 *     ignorés, hue = brand hue.
 *
 * ⚠️ **Light + dark mode** — `deriveOrganizationThemeVars` produit les
 *    tokens d'un seul mode pour les aperçus statiques. Pour un portail
 *    rendu avec SSR, utiliser `deriveOrganizationThemeStyle` : il expose
 *    les deux palettes sous des variables privées, puis `globals.css`
 *    choisit la bonne selon `.dark`. Le rendu serveur et l'hydratation
 *    conservent ainsi exactement les mêmes attributs `style`.
 *
 * ⚠️ **Radius** — le token `borderRadius` du ThemeRequest est un
 *    enum sémantique (`'none'|'sm'|'md'|'lg'|'full'`), pas une
 *    valeur CSS. Mapping :
 *      - `'none'` → `0` ;
 *      - `'sm'`   → `0.25rem` ;
 *      - `'md'`   → `0.5rem` (défaut GUC) ;
 *      - `'lg'`   → `0.75rem` ;
 *      - `'full'` → `9999px` (pill).
 *    Les tokens `--radius-xs` à `--radius-4xl` sont calculés à partir
 *    du rayon de base avec les mêmes facteurs pour chaque variante.
 *
 * ⚠️ **Police** — `fontFamily` (enum `inter|manrope|geist|system-ui`)
 *    est mappé vers le stack CSS via `organizationFontFamilyStack()`.
 *    Le stack est défini sur `fontFamily`, `--font-sans` et
 *    `--font-heading`, afin de couvrir le texte hérité et les utilitaires
 *    Tailwind `font-sans` / `font-heading`.
 *
 * ⚠️ **Invariants sémantiques** — `--destructive`, `--success`,
le listing des orgnisation ,les card doivenet avori le *    `--warning`, `--info` sont inclus dans la sortie mais gardent
 *    les couleurs GUC standards. Un tenant ne contrôle pas ces couleurs :
 *    un état "error" doit rester rouge, quelle que soit sa marque.
 *
 * ⚠️ **Cache** — les fonctions sont pures. Le caller DOIT mémoïser
 *    (`useMemo`) sur `[theme]` pour le style dual-mode ou `[theme, mode]`
 *    pour un aperçu statique.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`ThemeRequest`)
 *   - `./oklch` (`hexToOklch`, `oklchToCss`, `isChromatic`, `clamp`)
 *   - `./organization-font-family` (`organizationFontFamilyStack`)
 *
 * Utilisé par :
 *   - `apps/web/components/auth/auth-split-layout.tsx`
 *   - `apps/web/features/me/organizations/organization-create-visual.tsx`
 *   - `apps/web/components/layout/org-themed-shell.tsx` (futur)
 */

import type { ThemeRequest } from '@workspace/contracts';

import { clamp, hexToOklch, isChromatic, oklchToCss, type Oklch } from './oklch';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES — profil structurel du thème GUC
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hue de fallback quand le user n'a pas fourni de couleur chromatique
 * (aucun primary, ou primary achromatique comme `#000`). Correspond
 * au cobalt GUC (H=245 du thème actuel).
 */
const FALLBACK_HUE = 245;

/**
 * Chroma de fallback. Utilisé si le user n'a fourni aucune couleur,
 * ou si sa couleur est trop achromatique pour piloter l'intensité.
 * Correspond au cobalt GUC (C=0.13).
 */
const FALLBACK_CHROMA = 0.13;

/**
 * Bornes du chroma de marque. Empêche deux extrêmes :
 *   - `< 0.06` → thème quasi-gris (un beige #E8D5C4 a C≈0.04, on
 *     remonte à 0.06 pour rester "visiblement coloré") ;
 *   - `> 0.18` → thème neon-douloureux (rouge pur #FF0000 a C≈0.25,
 *     on descend à 0.18 pour rester lisible).
 */
const BRAND_CHROMA_MIN = 0.06;
const BRAND_CHROMA_MAX = 0.18;

/**
 * Bornes de `L` pour le `--primary` **light mode**.
 *   - `< 0.35` → trop sombre, le bouton se noie sur un fond light ;
 *   - `> 0.65` → trop clair, le texte blanc dessus devient illisible.
 */
const PRIMARY_L_LIGHT_MIN = 0.35;
const PRIMARY_L_LIGHT_MAX = 0.65;

/**
 * Bornes de `L` pour le `--primary` **dark mode**.
 * En dark, un primary sombre (L=0.35) est invisible sur fond
 * L=0.17. On remonte le plancher à 0.50.
 */
const PRIMARY_L_DARK_MIN = 0.5;
const PRIMARY_L_DARK_MAX = 0.72;

/**
 * `L` du texte blanc dans `--primary-foreground` (light mode, quand
 * le primary est sombre). L=1.0 = blanc pur.
 */
const PRIMARY_FG_LIGHT_L = 1.0;

/**
 * `L` du texte sombre dans `--primary-foreground` (quand le primary
 * est clair). L=0.10 garantit un contraste WCAG AA.
 */
const PRIMARY_FG_DARK_L = 0.1;

/**
 * Seuil de bascule blanc ↔ sombre pour `--primary-foreground`.
 * En dessous : texte blanc (fond sombre). Au-dessus : texte sombre.
 * Calibré pour garantir ≥ 4.5:1 (AA) dans tous les cas.
 */
const PRIMARY_FG_LUMINOSITY_THRESHOLD = 0.55;

/**
 * Facteurs des rayons Tailwind. Ils sont appliqués au rayon de base
 * fourni par l'organisation, au lieu de remplacer celui-ci par des
 * valeurs fixes selon la classe utilisée.
 *
 * ⚠️ **`rounded-none` et `rounded-full` ne sont pas affectés** —
 *    dans Tailwind v4, `rounded-none` = `0` et `rounded-full` =
 *    `calc(infinity × 1px)` : aucun ne référence `--radius-*`. Un
 *    développeur qui écrit explicitement `rounded-none` ou
 *    `rounded-full` garde son comportement quel que soit le thème
 *    choisi par le tenant.
 */
const SCALED_RADIUS_TOKENS = {
  '--radius-xs': 'calc(var(--radius) * 0.4)',
  '--radius-sm': 'calc(var(--radius) * 0.6)',
  '--radius-md': 'calc(var(--radius) * 0.8)',
  '--radius-lg': 'var(--radius)',
  '--radius-xl': 'calc(var(--radius) * 1.4)',
  '--radius-2xl': 'calc(var(--radius) * 1.8)',
  '--radius-3xl': 'calc(var(--radius) * 2.2)',
  '--radius-4xl': 'calc(var(--radius) * 2.6)',
};

function radiusTokens(radius: string): Record<string, string> {
  return { '--radius': radius, ...SCALED_RADIUS_TOKENS };
}

const RADIUS_TOKENS_BY_VALUE: Record<
  NonNullable<ThemeRequest['borderRadius']>,
  Record<string, string>
> = {
  none: radiusTokens('0'),
  sm: radiusTokens('0.25rem'),
  md: radiusTokens('0.5rem'),
  lg: radiusTokens('0.75rem'),
  full: radiusTokens('1rem'),
};

// ════════════════════════════════════════════════════════════════════════════
// PROFIL STRUCTUREL DU THÈME (par mode)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Profil d'un token couleur : `L` fixe, `C` exprimé en **ratio** du
 * chroma de marque, et éventuellement une opacité en %.
 *
 * ⚠️ **L est fixe** — c'est ce qui garantit que l'utilisateur ne peut
 *    pas casser le thème en piochant une couleur trop sombre ou trop
 *    claire. Un token "background" est TOUJOURS L=0.985 en light mode,
 *    peu importe ce que le user a pické. Seul le HUE et l'INTENSITÉ
 *    (chroma) varient.
 *
 * ⚠️ **C-ratio** — le chroma du token est dérivé comme
 *    `brandChroma × cRatio`. Les ratios sont calibrés sur le thème
 *    GUC actuel :
 *      - primary : 1.0    (intensité max = signature de la marque)
 *      - foreground : 0.231  (léger tint — du bleu très sombre dans GUC)
 *      - background : 0.062  (à peine perceptible)
 *      - muted : 0.054       (borderline gris)
 *      - border : 0.054      (idem)
 *      - secondary : 0.115   (tint de surface, visible mais doux)
 */
export interface TokenProfile {
  l: number;
  cRatio: number;
  /** Opacité en % (0-100). Si absent → opaque. */
  alpha?: number;
}

/**
 * Profil des tokens pour le **light mode**.
 * Dérivé directement des valeurs OKLCH de `globals.css` (bloc
 * `:root`), en conservant les ratios chroma/primary actuels.
 */
const LIGHT_MODE_PROFILE = {
  foreground: { l: 0.2, cRatio: 0.231 } satisfies TokenProfile,
  background: { l: 0.985, cRatio: 0.062 } satisfies TokenProfile,
  card: { l: 1, cRatio: 0 } satisfies TokenProfile,
  popover: { l: 1, cRatio: 0 } satisfies TokenProfile,
  secondary: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  secondaryForeground: { l: 0.32, cRatio: 0.538 } satisfies TokenProfile,
  accent: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  accentForeground: { l: 0.32, cRatio: 0.538 } satisfies TokenProfile,
  muted: { l: 0.968, cRatio: 0.054 } satisfies TokenProfile,
  mutedForeground: { l: 0.554, cRatio: 0.177 } satisfies TokenProfile,
  border: { l: 0.929, cRatio: 0.054 } satisfies TokenProfile,
  input: { l: 0.929, cRatio: 0.054 } satisfies TokenProfile,
  sidebar: { l: 1, cRatio: 0 } satisfies TokenProfile,
  sidebarForeground: { l: 0.2, cRatio: 0.231 } satisfies TokenProfile,
  sidebarPrimary: { l: 0.32, cRatio: 0.538 } satisfies TokenProfile,
  sidebarPrimaryForeground: { l: 1, cRatio: 0 } satisfies TokenProfile,
  sidebarAccent: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  sidebarAccentForeground: { l: 0.32, cRatio: 0.538 } satisfies TokenProfile,
  sidebarBorder: { l: 0.929, cRatio: 0.054 } satisfies TokenProfile,
} as const;

/**
 * Profil des tokens pour le **dark mode**.
 * Dérivé du bloc `.dark` de `globals.css`. Notez que les ratios
 * chroma sont **plus élevés** qu'en light — la perception de la
 * saturation change sur fond sombre (un C=0.02 sur fond dark est
 * quasi-invisible, alors qu'il est perceptible sur fond light).
 */
const DARK_MODE_PROFILE = {
  foreground: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  background: { l: 0.17, cRatio: 0.154 } satisfies TokenProfile,
  card: { l: 0.26, cRatio: 0.108 } satisfies TokenProfile,
  popover: { l: 0.17, cRatio: 0.154 } satisfies TokenProfile,
  secondary: { l: 0.33, cRatio: 0.192 } satisfies TokenProfile,
  secondaryForeground: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  accent: { l: 0.33, cRatio: 0.192 } satisfies TokenProfile,
  accentForeground: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  muted: { l: 0.33, cRatio: 0.192 } satisfies TokenProfile,
  mutedForeground: { l: 0.83, cRatio: 0.5 } satisfies TokenProfile,
  border: { l: 0.96, cRatio: 0.115, alpha: 16 } satisfies TokenProfile,
  input: { l: 0.96, cRatio: 0.154, alpha: 20 } satisfies TokenProfile,
  sidebar: { l: 0.27, cRatio: 0.385 } satisfies TokenProfile,
  sidebarForeground: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  sidebarPrimary: { l: 0.67, cRatio: 0.923 } satisfies TokenProfile,
  sidebarPrimaryForeground: { l: 0.18, cRatio: 0.269 } satisfies TokenProfile,
  sidebarAccent: { l: 0.33, cRatio: 0.192 } satisfies TokenProfile,
  sidebarAccentForeground: { l: 0.96, cRatio: 0.115 } satisfies TokenProfile,
  sidebarBorder: { l: 0.96, cRatio: 0.115, alpha: 16 } satisfies TokenProfile,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode de couleur actif. Détermine quel profil (light/dark) est
 * appliqué. Le caller doit résoudre `'system'` via
 * `next-themes.resolvedTheme` avant d'appeler cette fonction.
 */
export type ThemeMode = 'light' | 'dark';

/**
 * Sortie de la dérivation.
 *
 *   - `style` : objet `React.CSSProperties` avec les ~25 tokens
 *     override, à passer directement à `style={}` d'un élément React.
 *   - `isCustom` : `true` si au moins un token a été dérivé (permet
 *     au caller de skip les overrides si `false`, ce qui évite un
 *     re-render pour rien quand le tenant n'a pas de thème custom).
 */
export interface DerivedOrganizationTheme {
  style: React.CSSProperties;
  isCustom: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Vérifie si un ThemeRequest contient au moins UNE personnalisation.
 * Si `false`, on retourne `{ style: {}, isCustom: false }` — aucun
 * override CSS n'est produit, le thème GUC par défaut reste actif.
 */
function hasAnyCustomization(theme: ThemeRequest): boolean {
  return Boolean(
    theme.primaryColor ||
    theme.secondaryColor ||
    theme.accentColor ||
    theme.fontFamily ||
    theme.borderRadius,
  );
}

/**
 * Extrait le "brand hue" et le "brand chroma" du thème fourni par le
 * tenant.
 *
 * **Priorité de la source** :
 *   1. `primaryColor` — le hue le plus important (marque) ;
 *   2. `secondaryColor` — si pas de primary ;
 *   3. `accentColor` — si ni primary ni secondary ;
 *   4. Fallback GUC (H=245, C=0.13).
 *
 * **Règles de validité** :
 *   - hex invalide → skippé, fallback au suivant ;
 *   - achromatique (C < 0.015) → skippé, fallback au suivant ;
 *   - après résolution : `brandC` clampé dans `[0.06, 0.18]`.
 *
 * @internal
 */
function resolveBrandColor(theme: ThemeRequest): {
  hue: number;
  chroma: number;
} {
  // Ordre de priorité pour le hue de marque
  const sourceHex = theme.primaryColor || theme.secondaryColor || theme.accentColor || null;

  if (!sourceHex) {
    return { hue: FALLBACK_HUE, chroma: FALLBACK_CHROMA };
  }

  const oklch = hexToOklch(sourceHex);
  if (!isChromatic(oklch)) {
    return { hue: FALLBACK_HUE, chroma: FALLBACK_CHROMA };
  }

  return {
    hue: oklch.h,
    chroma: clamp(oklch.c, BRAND_CHROMA_MIN, BRAND_CHROMA_MAX),
  };
}

/**
 * Extrait un hue d'accent (pour `--secondary`, `--accent`) à partir
 * d'une couleur du tenant. Fallback au brand hue si la couleur est
 * absente ou achromatique.
 *
 * @internal
 */
function resolveSecondaryHue(hex: string | undefined, fallbackHue: number): number {
  if (!hex) return fallbackHue;
  const oklch = hexToOklch(hex);
  return isChromatic(oklch) ? oklch.h : fallbackHue;
}

/**
 * Calcule le `L` du `--primary-foreground` (texte sur les boutons
 * primary), en garantissant un contraste WCAG AA.
 *
 * Règle : si le primary a un L < seuil (donc sombre), on met du
 * blanc. Sinon, on met un texte très sombre (L=0.10). Le seuil 0.55
 * est calibré pour garantir ≥ 4.5:1 dans les deux sens.
 *
 * @internal
 */
function computePrimaryForegroundL(primaryL: number): number {
  return primaryL < PRIMARY_FG_LUMINOSITY_THRESHOLD ? PRIMARY_FG_LIGHT_L : PRIMARY_FG_DARK_L;
}

/**
 * Convertit un `TokenProfile` en `Oklch` concret, en résolvant le
 * hue et le chroma depuis le brand hue et le brand chroma.
 *
 * @internal
 */
function resolveToken(profile: TokenProfile, brandHue: number, brandChroma: number): Oklch {
  return {
    l: profile.l,
    c: brandChroma * profile.cRatio,
    h: brandHue,
  };
}

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Dérive l'override complet du thème GUC à partir des couleurs du
 * tenant.
 *
 * @param theme   Le `ThemeRequest` stocké côté backend
 *                (`organizations.theme` JSONB). `null`/`undefined`
 *                accepté → aucun override.
 * @param mode    Mode actif (`'light'` ou `'dark'`). Le caller DOIT
 *                résoudre `'system'` avant l'appel (via
 *                `next-themes.resolvedTheme` par exemple).
 * @returns       `{ style, isCustom }`. `style` est un
 *                `React.CSSProperties` prêt à passer à `style={}`.
 *
 * @example Aucun thème custom — pas d'override
 *   ```ts
 *   deriveOrganizationThemeVars(null, 'light')
 *   // → { style: {}, isCustom: false }
 *   ```
 *
 * @example Thème du user (rouge + tan + noir + manrope + full)
 *   ```ts
 *   const theme = {
 *     primaryColor: '#511414',
 *     secondaryColor: '#000000',
 *     accentColor: '#CDAB8F',
 *     fontFamily: 'manrope',
 *     borderRadius: 'full',
 *   };
 *   deriveOrganizationThemeVars(theme, 'light')
 *   // → {
 *   //     '--primary': 'oklch(0.5500 0.1300 22.15)',
 *   //     '--primary-foreground': 'oklch(1.0000 0.0000 22.15)',
 *   //     '--background': 'oklch(0.9850 0.0081 22.15)',
 *   //     '--foreground': 'oklch(0.2000 0.0300 22.15)',
 *   //     '--secondary': 'oklch(0.9600 0.0150 65.32)',  // accent hue
 *   //     '--accent': 'oklch(0.9600 0.0150 65.32)',
 *   //     '--muted': 'oklch(0.9680 0.0070 22.15)',
 *   //     '--border': 'oklch(0.9290 0.0070 22.15)',
 *   //     '--radius': '9999px',
 *   //     '--radius-xs': 'calc(var(--radius) * 0.4)',
 *   //     '--radius-sm': 'calc(var(--radius) * 0.6)',
 *   //     '--radius-md': 'calc(var(--radius) * 0.8)',
 *   //     '--radius-lg': 'var(--radius)',
 *   //     '--radius-xl': 'calc(var(--radius) * 1.4)',
 *   //     // ...
 *   //     fontFamily: 'var(--font-organization-manrope), sans-serif',
 *   //   }
 *   ```
 *
 * ⚠️ **Pure function** — aucun side-effect, aucun `window`, aucun
 *    async. Peut être appelée côté serveur (pour SSR du HTML avec
 *    les styles inline). DOIT être mémoïsée côté caller React via
 *    `useMemo(() => derive(...), [theme, mode])`.
 *
 * ⚠️ **Les couleurs sémantiques ne sont pas dérivées de la marque** —
 *    `--destructive`, `--success`, `--warning`, `--info` restent leurs
 *    valeurs GUC par défaut et sont incluses dans le jeu de tokens.
 */
export function deriveOrganizationThemeVars(
  theme: ThemeRequest | null | undefined,
  mode: ThemeMode,
): DerivedOrganizationTheme {
  // ── Cas 1 : aucun thème custom ─────────────────────────────────────
  if (!theme || !hasAnyCustomization(theme)) {
    return { style: {}, isCustom: false };
  }

  // ── Cas 2 : résoudre le brand hue + chroma ─────────────────────────
  const brand = resolveBrandColor(theme);
  const profile: Record<keyof typeof LIGHT_MODE_PROFILE, TokenProfile> =
    mode === 'light' ? LIGHT_MODE_PROFILE : DARK_MODE_PROFILE;

  // ── Cas 3 : calculer le `--primary` ────────────────────────────────
  // Le primary a un L qui dépend du user (clampé pour rester lisible),
  // contrairement aux autres tokens qui ont un L fixe du profil.
  const rawPrimaryOklch = theme.primaryColor ? hexToOklch(theme.primaryColor) : null;
  const userPrimaryL = rawPrimaryOklch?.l ?? 0.55; // fallback si invalide

  const [primaryLMin, primaryLMax] =
    mode === 'light'
      ? [PRIMARY_L_LIGHT_MIN, PRIMARY_L_LIGHT_MAX]
      : [PRIMARY_L_DARK_MIN, PRIMARY_L_DARK_MAX];
  const primaryL = clamp(userPrimaryL, primaryLMin, primaryLMax);
  const primaryC = brand.chroma;
  const primaryH = brand.hue;
  const primaryForegroundL = computePrimaryForegroundL(primaryL);
  const primaryColor = oklchToCss({ l: primaryL, c: primaryC, h: primaryH });
  const semanticColors =
    mode === 'light'
      ? {
          '--destructive': 'oklch(0.577 0.245 27.325)',
          '--destructive-foreground': 'oklch(0.97 0.014 254.6)',
          '--success': 'oklch(0.596 0.145 163.225)',
          '--success-foreground': 'oklch(0.97 0.014 254.6)',
          '--warning': 'oklch(0.666 0.179 58.318)',
          '--warning-foreground': 'oklch(0.97 0.014 254.6)',
          '--info': 'oklch(0.685 0.169 237.323)',
          '--info-foreground': 'oklch(0.97 0.014 254.6)',
        }
      : {
          '--destructive': 'oklch(0.66 0.16 27)',
          '--destructive-foreground': 'oklch(0.97 0.014 254.6)',
          '--success': 'oklch(0.696 0.17 162.48)',
          '--success-foreground': 'oklch(0.97 0.014 254.6)',
          '--warning': 'oklch(0.828 0.189 84.429)',
          '--warning-foreground': 'oklch(0.2 0.03 250)',
          '--info': 'oklch(0.746 0.16 232.661)',
          '--info-foreground': 'oklch(0.97 0.014 254.6)',
        };

  // ── Cas 4 : résoudre les hues secondaires ──────────────────────────
  // Secondary : si le user a fourni `secondaryColor` chromatique, on
  // utilise son hue. Sinon fallback au brand hue.
  // Accent : idem avec `accentColor`.
  const secondaryH = resolveSecondaryHue(theme.secondaryColor, brand.hue);
  const accentH = resolveSecondaryHue(theme.accentColor, brand.hue);

  // ── Cas 5 : dériver chaque token ───────────────────────────────────
  const vars: Record<string, string> = {
    // ── Primary (L honoré + clampé, hue/chroma du user) ─────────────
    '--primary': primaryColor,
    '--primary-foreground': oklchToCss({
      l: primaryForegroundL,
      c: 0,
      h: primaryH,
    }),

    // ── Foreground / background ─────────────────────────────────────
    '--foreground': oklchToCss(resolveToken(profile.foreground, brand.hue, brand.chroma)),
    '--background': oklchToCss(resolveToken(profile.background, brand.hue, brand.chroma)),

    // ── Cards / popovers (L=1 C=0 → toujours neutre) ────────────────
    '--card': oklchToCss(resolveToken(profile.card, brand.hue, brand.chroma)),
    '--card-foreground': oklchToCss(resolveToken(profile.foreground, brand.hue, brand.chroma)),
    '--popover': oklchToCss(resolveToken(profile.popover, brand.hue, brand.chroma)),
    '--popover-foreground': oklchToCss(resolveToken(profile.foreground, brand.hue, brand.chroma)),

    // ── Secondary (hue secondary si chromatique, sinon brand) ───────
    '--secondary': oklchToCss(resolveToken(profile.secondary, secondaryH, brand.chroma)),
    '--secondary-foreground': oklchToCss(
      resolveToken(profile.secondaryForeground, secondaryH, brand.chroma),
    ),

    // ── Accent (hue accent si chromatique, sinon brand) ─────────────
    '--accent': oklchToCss(resolveToken(profile.accent, accentH, brand.chroma)),
    '--accent-foreground': oklchToCss(
      resolveToken(profile.accentForeground, accentH, brand.chroma),
    ),

    // ── Muted ──────────────────────────────────────────────────────
    '--muted': oklchToCss(resolveToken(profile.muted, brand.hue, brand.chroma)),
    '--muted-foreground': oklchToCss(
      resolveToken(profile.mutedForeground, brand.hue, brand.chroma),
    ),

    // ── Borders & inputs (alpha supporté en dark mode) ──────────────
    '--border': oklchToCss(
      resolveToken(profile.border, brand.hue, brand.chroma),
      profile.border.alpha,
    ),
    '--input': oklchToCss(
      resolveToken(profile.input, brand.hue, brand.chroma),
      profile.input.alpha,
    ),

    // ── Ring = primary (focus visible cohérent avec la marque) ─────
    '--ring': oklchToCss({ l: primaryL, c: primaryC, h: primaryH }),

    ...semanticColors,

    // ── Charts (brand for chart 1, semantic GUC colors for the rest) ──
    '--chart-1': primaryColor,
    '--chart-2': semanticColors['--success'],
    '--chart-3': semanticColors['--warning'],
    '--chart-4': mode === 'light' ? semanticColors['--destructive'] : 'oklch(0.704 0.191 22.216)',
    '--chart-5': oklchToCss({
      l: mode === 'light' ? 0.554 : 0.83,
      c: brand.chroma * (mode === 'light' ? 0.177 : 0.5),
      h: brand.hue,
    }),

    // ── Sidebar (dark : primary légèrement éclairci pour visibilité)
    '--sidebar': oklchToCss(resolveToken(profile.sidebar, brand.hue, brand.chroma)),
    '--sidebar-foreground': oklchToCss(
      resolveToken(profile.sidebarForeground, brand.hue, brand.chroma),
    ),
    '--sidebar-primary': oklchToCss(resolveToken(profile.sidebarPrimary, brand.hue, brand.chroma)),
    '--sidebar-primary-foreground': oklchToCss(
      resolveToken(profile.sidebarPrimaryForeground, brand.hue, brand.chroma),
    ),
    '--sidebar-accent': oklchToCss(resolveToken(profile.sidebarAccent, secondaryH, brand.chroma)),
    '--sidebar-accent-foreground': oklchToCss(
      resolveToken(profile.sidebarAccentForeground, secondaryH, brand.chroma),
    ),
    '--sidebar-border': oklchToCss(
      resolveToken(profile.sidebarBorder, brand.hue, brand.chroma),
      profile.sidebarBorder.alpha,
    ),
    '--sidebar-ring': oklchToCss({ l: primaryL, c: primaryC, h: primaryH }),

    // ── Shadows (brand-tinted in light mode, neutral in dark mode) ──
    '--shadow-color':
      mode === 'light'
        ? `color-mix(in srgb, ${primaryColor} 8%, transparent)`
        : 'rgba(0, 0, 0, 0.5)',
    '--shadow-sm':
      mode === 'light'
        ? `0 1px 3px color-mix(in srgb, ${primaryColor} 8%, transparent)`
        : '0 1px 3px rgba(0, 0, 0, 0.4)',
    '--shadow-md':
      mode === 'light'
        ? `0 4px 12px color-mix(in srgb, ${primaryColor} 12%, transparent)`
        : '0 4px 12px rgba(0, 0, 0, 0.5)',
    '--shadow-card': '0 4px 6px -1px var(--shadow-color), 0 2px 4px -1px var(--shadow-color)',
    '--shadow-card-hover':
      '0 10px 15px -3px var(--shadow-color), 0 4px 6px -2px var(--shadow-color)',
  };

  // ── Cas 6 : radius override ────────────────────────────────────────
  if (theme.borderRadius) {
    Object.assign(vars, RADIUS_TOKENS_BY_VALUE[theme.borderRadius]);
  }

  // ── Cas 7 : police override ────────────────────────────────────────
  const fontFamilyStack = theme.fontFamily
    ? organizationFontFamilyStack(theme.fontFamily)
    : undefined;
  if (fontFamilyStack) {
    vars.fontFamily = fontFamilyStack;
    vars['--font-sans'] = fontFamilyStack;
    vars['--font-heading'] = fontFamilyStack;
  }

  // ── Cas 8 : retour (cast safe — les clés CSS custom sont des
  // strings, React les accepte via style={{}}) ──────────────────────
  return {
    style: vars as React.CSSProperties,
    isCustom: true,
  };
}

/**
 * Dérive un style indépendant du thème actif pour un portail SSR.
 *
 * Les couleurs sont exposées comme variables privées `--org-light-*` et
 * `--org-dark-*`; `globals.css` les relie aux tokens sémantiques selon la
 * classe `.dark`. Les dimensions et les tokens de police, communs aux deux
 * modes, restent des overrides directs seulement si l'organisation les définit.
 *
 * @param theme Thème de l'organisation issu du backend.
 * @returns Le style stable à l'hydratation et son indicateur de personnalisation.
 */
export function deriveOrganizationThemeStyle(
  theme: ThemeRequest | null | undefined,
): DerivedOrganizationTheme {
  const light = deriveOrganizationThemeVars(theme, 'light');
  if (!light.isCustom) return light;

  const dark = deriveOrganizationThemeVars(theme, 'dark');
  const style: Record<string, string> = {};

  for (const [property, value] of Object.entries(light.style)) {
    if (
      property === 'fontFamily' ||
      property.startsWith('--font-') ||
      property.startsWith('--radius')
    ) {
      style[property] = value;
      continue;
    }

    style[`--org-light-${property.slice(2)}`] = value;
  }

  for (const [property, value] of Object.entries(dark.style)) {
    if (
      property === 'fontFamily' ||
      property.startsWith('--font-') ||
      property.startsWith('--radius')
    ) {
      continue;
    }
    style[`--org-dark-${property.slice(2)}`] = value;
  }

  return {
    style: style as React.CSSProperties,
    isCustom: true,
  };
}

/** Returns the system font stack for a supported organization theme font. */
export function organizationFontFamilyStack(
  fontFamily: string | null | undefined,
): string | undefined {
  switch (fontFamily) {
    case 'inter':
      return 'var(--font-organization-inter), sans-serif';
    case 'manrope':
      return 'var(--font-organization-manrope), sans-serif';
    case 'geist':
      return 'var(--font-organization-geist), sans-serif';
    case 'system-ui':
      return 'system-ui, sans-serif';
    default:
      return undefined;
  }
}

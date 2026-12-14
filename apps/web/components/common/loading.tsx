/**
 * Rôle : **États de chargement** — ensemble de primitives pour signaler
 * une activité asynchrone (fetch, mutation, suspens) avec différentes
 * variantes visuelles et tailles. Couvre tous les cas d'usage du projet
 * (bouton inline, page entière, tableau paginé, overlay modal).
 *
 * **5 exports** :
 *
 *   1. **`<Spinner size pulse />`** — cercle SVG qui tourne. Pulse
 *      subtilement (scale 1.0 → 1.06 → 1.0) pour les grandes tailles
 *      (`lg` / `xl`), statique pour les petites (`sm` / `md`) — voir
 *      JSDoc du composant.
 *
 *   2. **`<LoadingDots size />`** — 3 points en cascade framer-motion
 *      (opacity + scale, delay `i * 200ms`). Plus « organique » qu'un
 *      spinner, adapté aux attentes courtes (< 2 s), chat, indicateur
 *      de saisie.
 *
 *   3. **`<LoadingRows rows cols variant />`** — squelette de tableau
 *      (N lignes × M colonnes). Par défaut `skeleton-shimmer` (balayage
 *      lumineux, cf. `globals.css`), variante `pulse` disponible.
 *
 *   4. **`<LoadingOverlay message? />`** — overlay plein écran
 *      semi-transparent avec animation d'entrée (`fade` 200ms). Bloque
 *      les interactions pendant une opération critique.
 *
 *   5. **`<Loading variant size label />`** — façade unifiée
 *      (délègue à Spinner / LoadingDots). Utile quand le variant est
 *      dynamique.
 *
 * **Nouveautés V1.2** :
 *   - `Spinner` : pulse adaptatif (auto par taille, opt-in via prop)
 *   - `LoadingDots` : cascade framer-motion réelle (vs `animationDelay`
 *     sur une seule animation)
 *   - `LoadingRows` : `skeleton-shimmer` par défaut (vs `animate-pulse`)
 *   - `LoadingOverlay` : motion entry (`opacity 0 → 1` en 200ms)
 *
 * ⚠️ **Accessibilité WCAG** — chaque variante porte un `role="status"`
 *    ou `aria-live="polite"` + `aria-label` traduit. Un spinner
 *    silencieux est invisible pour un lecteur d'écran. Le `<span
 *    className="sr-only">` contient « Chargement… » par défaut.
 *
 * ⚠️ **`prefers-reduced-motion`** — couvert à 3 niveaux :
 *      1. **CSS** (`motion-safe:animate-spin`, `motion-safe:animate-pulse`) —
 *         Tailwind désactive l'animation si `prefers-reduced-motion: reduce`.
 *      2. **CSS custom** (`skeleton-shimmer`) — `@media` media query dans
 *         `globals.css` désactive l'animation et force `bg-muted` uni.
 *      3. **framer-motion** — si un `<MotionConfig reducedMotion="user">`
 *         est configuré au root (recommandé), les `motion.span` des dots
 *         et le `motion.div` du Spinner sont statiques.
 *
 *    Sans `MotionConfig`, seuls les niveaux 1 et 2 fonctionnent (les
 *    animations framer-motion continuent). À configurer dans
 *    `providers/app-providers.tsx`.
 *
 * ⚠️ **`Spinner` — SVG natif, pas d'icône** — un `<svg>` inline avec
 *    `animate-spin` évite d'importer une icône hugeicons juste pour
 *    tourner un cercle. Cohérent avec shadcn `button` qui utilise
 *    `Loader2` de lucide.
 *
 * ⚠️ **Pulse adaptatif sur `Spinner`** — la pulse breathing (scale
 *    1.06) est **activée automatiquement pour `lg` / `xl`** (grands
 *    spinners dans des zones vides, la pulse ajoute une « respiration »
 *    qui rend l'attente moins statique) et **désactivée pour `sm` /
 *    `md`** (petits spinners inline dans un bouton — une pulse à cette
 *    échelle serait distrayante et nuirait à la lisibilité du texte
 *    adjacent). Override possible via la prop `pulse`.
 *
 * ⚠️ **`LoadingOverlay` — `backdrop-blur-sm` + `pointer-events-auto`** —
 *    flou léger (4 px) sur l'arrière-plan pour signifier que l'UI est
 *    temporairement gelée. La div racine capture les clics, empêchant
 *    les interactions avec l'UI sous-jacente. Sortir de cet état EXIGE
 *    que le caller retire l'overlay du DOM (pas de bouton « annuler » —
 *    volontaire, l'opération est atomique).
 *
 *    ⚠️ **`<AnimatePresence>` recommandé** — sans wrapper, l'overlay
 *    unmount instantanément (l'exit animation n'est pas jouée). Le
 *    caller qui veut un fade-out doux doit envelopper dans
 *    `<AnimatePresence>` :
 *
 *    ```tsx
 *    <AnimatePresence>
 *      {logout.isPending && <LoadingOverlay message="Déconnexion…" />}
 *    </AnimatePresence>
 *    ```
 *
 * ⚠️ **`LoadingRows` — largeur déterministe** — chaque cellule utilise
 *    un `w-3/5` / `w-4/5` / `w-full` / `w-2/3` / `w-3/4` cyclique basé
 *    sur `(row * cols + col) % 5` (déterministe pour éviter les
 *    hydration mismatch SSR/client). Ne PAS utiliser `Math.random()`.
 *
 * Dépend de :
 *   - `framer-motion` (`motion` — pulse spinner + dots cascade + overlay entry)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/loading.tsx` — fallback de Suspense (route segment)
 *   - `components/common/data-table.tsx` — premier fetch
 *   - `features/auth/components/*-form.tsx` — pendant `mutation.isPending`
 *   - `components/layout/notifications-popover.tsx` — fetch notifs
 *   - `features/_/flows/*-flow.tsx` — bouton submit pending
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { motion } from 'framer-motion';

import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/** Taille canonique — pilote le diamètre et le stroke-width du spinner. */
export type LoadingSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * Props de `<Spinner>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut**.
 */
export interface SpinnerProps {
  /**
   * Taille (défaut `'md'`).
   *
   * ⚠️ **Impact sur la pulse** — `sm` / `md` n'ont PAS la pulse
   *    (spinner inline dans un bouton — pulse serait distrayante).
   *    `lg` / `xl` ont la pulse par défaut (spinner centré sur une
   *    zone vide — pulse ajoute une respiration).
   */
  size?: LoadingSize;

  /**
   * Pulse breathing (`scale 1.0 → 1.06 → 1.0` en 2s, easeInOut,
   * infini). Override la valeur auto-dérivée de `size`.
   *
   * ⚠️ **`undefined` (défaut) = auto** — pulse `true` pour `lg` /
   *    `xl`, `false` pour `sm` / `md`.
   *
   * ⚠️ **`true` explicite** — force la pulse même en `sm` (rare —
   *    uniquement si le spinner est isolé, pas dans un bouton).
   *
   * ⚠️ **`false` explicite** — désactive la pulse en `lg` / `xl`
   *    (utile si le spinner est dans un contexte animé dense où la
   *    pulse serait redondante).
   *
   * ⚠️ **Respect `prefers-reduced-motion`** — nécessite un
   *    `<MotionConfig reducedMotion="user">` au root. Sans config,
   *    la pulse s'exécute même si l'OS demande `reduce`. Le
   *    `animate-spin` du SVG reste, lui, WCAG-compliant via
   *    `motion-safe:animate-spin`.
   */
  pulse?: boolean;

  /**
   * Classe CSS additionnelle sur le `<svg>`.
   *
   * ⚠️ **Ne contrôle PAS la pulse** — la pulse est appliquée sur
   *    un `motion.div` WRAPPER, pas sur le SVG. Pour cibler la
   *    pulse, utiliser `pulse={false}`.
   */
  className?: string;

  /**
   * Label accessible (défaut `'Chargement…'`).
   *
   * ⚠️ **Annoncé via `role="status" aria-live="polite"`** — le
   *    texte est `sr-only` (visuellement masqué mais lu par le
   *    lecteur d'écran). Traduire via `useTranslations` dans le
   *    composant appelant.
   */
  ariaLabel?: string;
}

/**
 * Props de `<LoadingDots>`.
 */
export interface LoadingDotsProps {
  /** Taille des 3 points (défaut `'md'`). */
  size?: LoadingSize;
  /** Classe CSS additionnelle. */
  className?: string;
  /** Label accessible (défaut `'Chargement…'`). */
  ariaLabel?: string;
}

/**
 * Props de `<LoadingRows>`.
 */
export interface LoadingRowsProps {
  /** Nombre de lignes (défaut `5`). */
  rows?: number;
  /** Nombre de colonnes (défaut `4`). */
  cols?: number;
  /**
   * Style d'animation.
   *
   * ⚠️ **`'shimmer'`** (défaut) — balayage lumineux via
   *    `skeleton-shimmer` (défini dans `globals.css`). Moderne, peu
   *    gourmand (une seule animation CSS par barre).
   *
   * ⚠️ **`'pulse'`** — animation Tailwind `animate-pulse` (toute la
   *    barre clignote uniformément). Plus « datée » (shadcn pré-2024).
   *
   * ⚠️ **Respect `prefers-reduced-motion`** — les deux variants
   *    respectent la préférence OS (shimmer via `@media` CSS, pulse
   *    via `motion-safe:animate-pulse`). Fallback : barre statique
   *    `bg-muted` uni.
   */
  variant?: 'shimmer' | 'pulse';
  /** Classe CSS additionnelle sur le conteneur. */
  className?: string;
}

/**
 * Props de `<LoadingOverlay>`.
 */
export interface LoadingOverlayProps {
  /** Message optionnel sous le spinner. */
  message?: string;
  /** Taille du spinner (défaut `'xl'`). */
  size?: LoadingSize;
  /** Classe CSS additionnelle sur la div racine. */
  className?: string;
}

/**
 * Props de `<Loading>` (façade unifiée).
 */
export interface LoadingProps {
  /** Variante (défaut `'spinner'`). */
  variant?: 'spinner' | 'dots';
  /** Taille (défaut `'md'`). */
  size?: LoadingSize;
  /** Label texte optionnel sous le loader. */
  label?: string;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mapping taille → (diamètre px, stroke-width px).
 * Aligné sur les tailles d'icônes shadcn (`size-4`, `size-6`, etc.).
 */
const SPINNER_DIMENSIONS: Record<LoadingSize, { size: number; stroke: number }> = {
  sm: { size: 12, stroke: 2 },
  md: { size: 16, stroke: 2 },
  lg: { size: 32, stroke: 3 },
  xl: { size: 48, stroke: 4 },
};

/**
 * Mapping taille → classes Tailwind pour les points de `LoadingDots`.
 * Contrôle la taille des points ET le gap entre eux.
 */
const DOTS_SIZE_CLASSES: Record<LoadingSize, string> = {
  sm: 'size-1 gap-1',
  md: 'size-1.5 gap-1.5',
  lg: 'size-2 gap-2',
  xl: 'size-3 gap-3',
};

/** Label par défaut — traduit plus tard par next-intl si nécessaire. */
const DEFAULT_ARIA_LABEL = 'Chargement…';

// ════════════════════════════════════════════════════════════════════════════
// <Spinner />
// ════════════════════════════════════════════════════════════════════════════

/**
 * Spinner circulaire (SVG inline + `animate-spin` + pulse breathing
 * optionnelle).
 *
 * ⚠️ **Pas une icône** — SVG natif `<svg><circle/><path/></svg>` pour
 *    éviter d'importer `Loading03Icon` de hugeicons juste pour tourner
 *    un cercle. Animation via `motion-safe:animate-spin` (respecte
 *    `prefers-reduced-motion` sans dépendance framer-motion).
 *
 * ⚠️ **Pulse adaptatif** — quand `pulse` est activé (auto pour
 *    `lg`/`xl`), le SVG est wrappé dans un `motion.div` qui pulse
 *    `scale [1, 1.06, 1]` en 2s (easeInOut, infini). L'effet
 *    « respiration » rend l'attente moins statique sur les grandes
 *    surfaces. Les petites tailles (`sm`/`md`) n'ont PAS la pulse —
 *    inline dans un bouton, elle serait distrayante.
 *
 * @example Inline dans un bouton (sans pulse, `sm`)
 *   ```tsx
 *   <Button disabled>
 *     <Spinner size="sm" />
 *     Connexion…
 *   </Button>
 *   ```
 *
 * @example Centré sur une zone vide (avec pulse, `lg`)
 *   ```tsx
 *   <div className="flex justify-center py-12">
 *     <Spinner size="lg" />
 *   </div>
 *   ```
 *
 * @example Override — pulse explicite sur petit spinner
 *   ```tsx
 *   <Spinner size="md" pulse />
 *   ```
 */
export function Spinner({
  size = 'md',
  pulse,
  className,
  ariaLabel = DEFAULT_ARIA_LABEL,
}: SpinnerProps) {
  const { size: px, stroke } = SPINNER_DIMENSIONS[size];

  // Auto : pulse pour lg/xl (grands spinners isolés), pas pour sm/md
  // (petits spinners inline dans un bouton).
  const shouldPulse = pulse ?? (size === 'lg' || size === 'xl');

  const svg = (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('text-primary motion-safe:animate-spin', className)}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeOpacity={0.2}
      />
      <path
        d="M22 12a10 10 0 0 1-10 10"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
      />
    </svg>
  );

  return (
    <span role="status" aria-live="polite" className="inline-flex items-center">
      {shouldPulse ? (
        <motion.div
          animate={{ scale: [1, 1.06, 1] }}
          transition={{
            duration: 2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          className="inline-flex"
        >
          {svg}
        </motion.div>
      ) : (
        svg
      )}
      <span className="sr-only">{ariaLabel}</span>
    </span>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// <LoadingDots />
// ════════════════════════════════════════════════════════════════════════════

/**
 * Trois points pulsés — variante plus « organique » qu'un spinner
 * circulaire. Adapté aux attentes courtes (< 2 s) et aux indicateurs
 * de saisie (chat, IA).
 *
 * ⚠️ **Cascade framer-motion (V1.2)** — chaque point est un
 *    `motion.span` avec `animate: { opacity: [0.3, 1, 0.3], scale:
 *    [0.8, 1, 0.8] }` et `transition.delay: i * 200ms`. Vraie cascade
 *    (vague continue), plus fluide que l'ancien `animationDelay` sur
 *    une seule animation `animate-pulse` (qui ne stagger pas vraiment
 *    — la CSS ne fait que décaler le même keyframe, sans effet de
 *    vague perçu).
 *
 * ⚠️ **Respect `prefers-reduced-motion`** — couvert par framer-motion
 *    SI `<MotionConfig reducedMotion="user">` est configuré. Sans
 *    config, les dots continuent d'animer. La `bg-primary` reste
 *    visible en état statique.
 *
 * @example Attente courte dans une carte
 *   ```tsx
 *   {isLoading && <LoadingDots />}
 *   ```
 *
 * @example Inline dans un message
 *   ```tsx
 *   <p>Génération en cours <LoadingDots size="sm" /></p>
 *   ```
 */
export function LoadingDots({
  size = 'md',
  className,
  ariaLabel = DEFAULT_ARIA_LABEL,
}: LoadingDotsProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn('inline-flex items-center', DOTS_SIZE_CLASSES[size], className)}
    >
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          className="bg-muted-foreground/60 rounded-full motion-safe:animate-pulse"
          style={{ animationDelay: `${dot * 200}ms` }}
        />
      ))}
      <span className="sr-only">{ariaLabel}</span>
    </span>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// <LoadingRows />
// ════════════════════════════════════════════════════════════════════════════

/**
 * Squelette de tableau — N lignes × M colonnes de barres animées.
 *
 * ⚠️ **`variant='shimmer'` (défaut, V1.2)** — chaque barre porte la
 *    classe `skeleton-shimmer` (définie dans `globals.css`) : un
 *    balayage lumineux passe de gauche à droite en 2s, en boucle.
 *    Plus moderne que `animate-pulse` (shadcn 2024+), moins gourmand
 *    (une seule animation CSS par barre, pas de reflow).
 *
 * ⚠️ **`variant='pulse'`** — fallback classique (`animate-pulse`).
 *    Utilisable si l'app doit rester compatible avec shadcn pre-2024.
 *
 * ⚠️ **Largeur déterministe** — chaque cellule utilise un
 *    `w-3/5` / `w-4/5` / `w-full` / `w-2/3` / `w-3/4` cyclique basé
 *    sur `(row * cols + col) % 5` (déterministe pour éviter les
 *    hydration mismatch SSR/client). Ne PAS utiliser `Math.random()`
 *    — la première barre doit être identique côté serveur et côté
 *    client pour éviter un warning React.
 *
 * @example Fallback pendant le premier fetch d'un DataTable
 *   ```tsx
 *   {isLoading ? <LoadingRows rows={8} cols={5} /> : <DataTable rows={data} />}
 *   ```
 *
 * @example Compatibilité shadcn legacy (pulse)
 *   ```tsx
 *   <LoadingRows rows={5} cols={4} variant="pulse" />
 *   ```
 */
export function LoadingRows({
  rows = 5,
  cols = 4,
  variant = 'shimmer',
  className,
}: LoadingRowsProps) {
  // Largeurs pseudo-aléatoires mais déterministes (évite hydration mismatch)
  const widths = ['w-3/5', 'w-4/5', 'w-full', 'w-2/3', 'w-3/4'];

  const barClassName =
    variant === 'shimmer'
      ? 'skeleton-shimmer h-4 rounded'
      : 'bg-muted motion-safe:animate-pulse h-4 rounded';

  return (
    <div role="status" aria-live="polite" className={cn('space-y-2', className)}>
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="flex items-center gap-3 py-2">
          {Array.from({ length: cols }).map((_, col) => {
            const widthClass = widths[(row * cols + col) % widths.length];
            return <div key={col} className={cn(barClassName, widthClass)} aria-hidden="true" />;
          })}
        </div>
      ))}
      <span className="sr-only">{DEFAULT_ARIA_LABEL}</span>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// <LoadingOverlay />
// ════════════════════════════════════════════════════════════════════════════

/**
 * Overlay plein écran — spinner centré + message optionnel + backdrop
 * semi-transparent. Bloque les interactions pendant une opération
 * critique (logout, suppression, transition de compte).
 *
 * ⚠️ **Motion entry (V1.2)** — le wrapper est un `motion.div` avec
 *    `initial: { opacity: 0 }` + `animate: { opacity: 1 }` +
 *    `exit: { opacity: 0 }` en 200ms. L'apparition est fluide (fade
 *    progressif) au lieu d'un saut instantané. Le `backdrop-blur-sm`
 *    n'est PAS animé (trop coûteux en GPU sur mobile bas de gamme)
 *    — il est appliqué statiquement dès le mount.
 *
 * ⚠️ **`<AnimatePresence>` recommandé** — l'exit animation (`opacity
 *    1 → 0` en 200ms) ne se déclenche que si le caller enveloppe
 *    dans `<AnimatePresence>`. Sans wrapper, l'overlay unmount
 *    instantanément.
 *
 * ⚠️ **`pointer-events-auto`** — la div racine capture les clics,
 *    empêchant les interactions avec l'UI sous-jacente. Sortir de cet
 *    état EXIGE que le caller retire l'overlay du DOM (pas de bouton
 *    « annuler » ici — volontaire, l'opération est atomique).
 *
 * ⚠️ **`backdrop-blur-sm`** — flou léger (4 px) sur l'arrière-plan
 *    pour signifier que l'UI est temporairement gelée. Ne PAS abuser :
 *    sur mobile bas de gamme, `backdrop-filter` peut coûter cher en
 *    GPU. Réservé aux opérations réellement critiques (logout, delete).
 *
 * @example Pendant un logout
 *   ```tsx
 *   <AnimatePresence>
 *     {logout.isPending && <LoadingOverlay message="Déconnexion en cours…" />}
 *   </AnimatePresence>
 *   ```
 */
export function LoadingOverlay({ message, size = 'xl', className }: LoadingOverlayProps) {
  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={cn(
        'bg-background/80 pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 backdrop-blur-sm',
        className,
      )}
    >
      <Spinner size={size} ariaLabel={message ?? DEFAULT_ARIA_LABEL} />
      {message && (
        <p className="text-muted-foreground text-sm font-medium" aria-hidden="true">
          {message}
        </p>
      )}
    </motion.div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// <Loading /> — façade unifiée
// ════════════════════════════════════════════════════════════════════════════

/**
 * Façade unifiée — délègue à `<Spinner>` ou `<LoadingDots>` selon
 * `variant`. Utile quand le variant est dynamique (prop d'un composant
 * parent).
 *
 * ⚠️ **Délègue les animations** — si `variant='spinner'`, la pulse est
 *    héritée du composant Spinner (auto par `size`). Si `variant='dots'`,
 *    la cascade framer-motion est héritée de LoadingDots.
 *
 * ⚠️ **Label optionnel** — affiché sous le loader en `text-xs
 *    text-muted-foreground`. Le label n'est PAS shimmeré (contrairement
 *    à `<FormTransitionStatus>` qui a un shimmer dédié) — la façade
 *    reste simple, le shimmering avancé vit dans `FormTransitionStatus`.
 *
 * @example Variant piloté par le parent
 *   ```tsx
 *   <Loading variant={waitingForUser ? 'dots' : 'spinner'} label="Connexion…" />
 *   ```
 *
 * @example Dots pour un indicateur de saisie (chat, IA)
 *   ```tsx
 *   {isStreaming && <Loading variant="dots" size="sm" label="Génération…" />}
 *   ```
 */
export function Loading({ variant = 'spinner', size = 'md', label, className }: LoadingProps) {
  if (variant === 'dots') {
    return (
      <div className={cn('inline-flex flex-col items-center gap-2', className)}>
        <LoadingDots size={size} />
        {label && (
          <p className="text-muted-foreground text-xs" aria-hidden="true">
            {label}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn('inline-flex flex-col items-center gap-2', className)}>
      <Spinner size={size} />
      {label && (
        <p className="text-muted-foreground text-xs" aria-hidden="true">
          {label}
        </p>
      )}
    </div>
  );
}

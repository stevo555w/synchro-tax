/**
 * Rôle : **Sélecteur de thème standalone** — 4 variants pour tous les
 * contextes d'UI (header, footer, settings, sidebar). **La navigation
 * inline du menu utilisateur est gérée dans `<UserMenu>`** — ce
 * composant ne porte PAS de `ThemeSwitcherMenuItem` (supprimé, voir
 * `<UserMenu>` pour le pattern click-to-replace-content).
 *
 * **4 variants** :
 *
 *   1. **`dropdown`** (défaut) — trigger `icône + label + chevron`,
 *      ouvre un menu à 3 items (icône encadrée + label + checkmark
 *      neutre). Items `h-10`, hover neutre (`bg-muted`, pas bleu).
 *
 *   2. **`icon`** — bouton icône seul, cycle au clic :
 *      `light → dark → system → light`. `aria-label` annonce la
 *      PROCHAINE valeur.
 *
 *   3. **`segmented`** — `<ToggleGroup>` 3 boutons (icône + label).
 *      Onglet actif `bg-background shadow-sm` (pas `bg-primary`).
 *
 *   4. **`switch`** — `<Switch>` binaire `light ↔ dark` avec icônes
 *      soleil/lune. `system` masqué (traité comme `light`).
 *
 * ⚠️ **Distinct de `<UserMenu>`'s inline theme navigation** — ce
 *    composant est pour un accès RAPIDE (header) et self-contained.
 *    `<UserMenu>` fait sa propre navigation pour rester DANS le menu
 *    ouvert. Les deux coexistent (accessibilité + ergonomie).
 *
 * ⚠️ **`prefers-reduced-motion`** — aucune animation framer-motion
 *    (que des classes Tailwind `motion-safe:*`). Le composant est
 *    WCAG-compliant par défaut.
 *
 * ⚠️ **Hydratation `next-themes`** — `useTheme().theme` est
 *    `undefined` au premier render SSR. `useSyncExternalStore` renvoie
 *    `false` pendant SSR/hydratation puis `true` côté client, évitant
 *    le mismatch. Pendant `!mounted`, le bouton reste désactivé.
 *
 * ⚠️ **Icons hugeicons** — `Sun03Icon` / `Moon02Icon` /
 *    `ComputerIcon` (équivalents lucide). `ComputerIcon` pour
 *    `system` (visible comme « Système »).
 *
 * ⚠️ **`resolvedTheme` vs `theme`** — `theme` = préférence
 *    (`'light' | 'dark' | 'system'`). `resolvedTheme` = effectif
 *    (`'light' | 'dark'`). Trigger + labels utilisent `theme`.
 *    Variant `switch` utilise `resolvedTheme` (binaire effectif).
 *
 * ⚠️ **Neutralisation shadcn bleu** — `focus:bg-accent` sur les
 *    `DropdownMenuItem` / `Button ghost` rend le hover bleu dans
 *    les thèmes par défaut. `NEUTRAL_FOCUS_CLASSES` force
 *    `bg-muted text-foreground` — hover cohérent dans TOUS les
 *    thèmes.
 *
 * Dépend de :
 *   - `next-themes` (`useTheme`)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useSyncExternalStore`)
 *   - `@workspace/ui/components/{button,dropdown-menu,switch,toggle-group}`
 *   - `@hugeicons/core-free-icons` (`Sun03Icon`, `Moon02Icon`,
 *     `ComputerIcon`, `ChevronDownIcon`, `CheckIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-header.tsx` — `<ThemeToggle variant="dropdown" />`
 *   - `components/layout/public-site-header.tsx` — `<ThemeToggle variant="icon" />`
 *   - `app/[locale]/(app)/me/preferences/page.tsx` — `<ThemeToggle variant="segmented" />`
 *   - `app/[locale]/(app)/admin/settings/page.tsx` — `<ThemeToggle variant="dropdown" />`
 *   - `components/layout/app-footer.tsx` — `<ThemeToggle variant="switch" />`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import { useTranslations } from 'next-intl';

import {
  CheckIcon,
  ChevronDownIcon,
  ComputerIcon,
  Moon02Icon,
  Sun03Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@workspace/ui/components/dropdown-menu';
import { Switch } from '@workspace/ui/components/switch';
import { ToggleGroup, ToggleGroupItem } from '@workspace/ui/components/toggle-group';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du sélecteur de thème.
 *
 *   - `'dropdown'` — icône + label + chevron, menu à 3 items ;
 *   - `'icon'` — bouton icône seul, cycle au clic ;
 *   - `'segmented'` — ToggleGroup 3 boutons ;
 *   - `'switch'` — Switch binaire light ↔ dark.
 */
export type ThemeToggleVariant = 'dropdown' | 'icon' | 'segmented' | 'switch';

/**
 * Taille du trigger (variants `dropdown` et `icon`).
 */
export type ThemeToggleSize = 'sm' | 'md' | 'lg';

/**
 * Props du `<ThemeToggle>`.
 */
export interface ThemeToggleProps {
  /** Variante visuelle (défaut `'dropdown'`). */
  variant?: ThemeToggleVariant;

  /** Taille du trigger (défaut `'md'`). Ignorée pour `segmented` / `switch`. */
  size?: ThemeToggleSize;

  /** Afficher le label à côté de l'icône (variant `dropdown`). Défaut `true`. */
  showLabel?: boolean;

  /** Alignement du menu (variant `dropdown`). Défaut `'end'`. */
  align?: 'start' | 'center' | 'end';

  /** Classe CSS additionnelle sur le conteneur racine. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/** Modes de thème (ordre stable). */
const THEMES = ['light', 'dark', 'system'] as const;
type ThemeMode = (typeof THEMES)[number];

/** Ordre de cycle pour la variante `icon`. */
const THEME_CYCLE: readonly ThemeMode[] = ['light', 'dark', 'system'];

/** Mapping icône par mode. */
const THEME_ICONS: Record<ThemeMode, IconSvgElement> = {
  light: Sun03Icon,
  dark: Moon02Icon,
  system: ComputerIcon,
};

/** Classes trigger (variant `dropdown`). */
const TRIGGER_SIZE_CLASSES: Record<ThemeToggleSize, string> = {
  sm: 'h-8 gap-1 rounded-md px-2 text-xs',
  md: 'h-9 gap-1.5 rounded-md px-3 text-sm',
  lg: 'h-10 gap-2 rounded-md px-4 text-sm',
};

/** Classes bouton icône (variant `icon`). */
const ICON_BUTTON_SIZE_CLASSES: Record<ThemeToggleSize, string> = {
  sm: 'size-8',
  md: 'size-9',
  lg: 'size-10',
};

/**
 * Neutralisation du bleu shadcn.
 *
 * ⚠️ `focus:bg-accent` shadcn est bleu dans les thèmes par défaut.
 *    Override par `bg-muted` (neutre, universel).
 */
const NEUTRAL_FOCUS_CLASSES =
  'focus:bg-muted focus:text-foreground focus-visible:bg-muted focus-visible:text-foreground';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/** Type guard `ThemeMode`. */
function isThemeMode(value: string | undefined): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sélecteur de thème — 4 variants.
 *
 * @example Header (icon only, cycle au clic)
 *   ```tsx
 *   <ThemeToggle variant="icon" />
 *   ```
 *
 * @example Settings (segmented 3-way avec labels)
 *   ```tsx
 *   <ThemeToggle variant="segmented" />
 *   ```
 *
 * @example Platform settings (dropdown avec label)
 *   ```tsx
 *   <ThemeToggle variant="dropdown" showLabel />
 *   ```
 *
 * @example Footer (switch binaire)
 *   ```tsx
 *   <ThemeToggle variant="switch" />
 *   ```
 */
export function ThemeToggle({
  variant = 'dropdown',
  size = 'md',
  showLabel = true,
  align = 'end',
  className,
}: ThemeToggleProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const t = useTranslations('common.theme');
  const mounted = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);

  const currentMode: ThemeMode = mounted && isThemeMode(theme) ? theme : 'system';
  const CurrentIcon = THEME_ICONS[currentMode];

  // ── Variant ICON ───────────────────────────────────────────────────
  if (variant === 'icon') {
    const currentIndex = THEME_CYCLE.indexOf(currentMode);
    const nextMode = THEME_CYCLE[(currentIndex + 1) % THEME_CYCLE.length] ?? 'light';
    const nextLabel = t(nextMode);
    const currentLabel = t(currentMode);

    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setTheme(nextMode)}
        disabled={!mounted}
        aria-label={`Thème : ${currentLabel}. Cliquer pour passer à ${nextLabel}.`}
        title={`Passer à ${nextLabel}`}
        className={cn(ICON_BUTTON_SIZE_CLASSES[size], NEUTRAL_FOCUS_CLASSES, className)}
      >
        {mounted ? (
          <HugeiconsIcon icon={CurrentIcon} className="size-4.5" aria-hidden />
        ) : (
          <span className="size-4.5" aria-hidden />
        )}
      </Button>
    );
  }

  // ── Variant SWITCH ─────────────────────────────────────────────────
  if (variant === 'switch') {
    const isDark = mounted && resolvedTheme === 'dark';

    return (
      <div className={cn('inline-flex items-center gap-2', className)}>
        <HugeiconsIcon icon={Sun03Icon} className="text-muted-foreground size-4" aria-hidden />
        <Switch
          checked={isDark}
          onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')}
          disabled={!mounted}
          aria-label={`Thème ${isDark ? 'sombre' : 'clair'}`}
        />
        <HugeiconsIcon icon={Moon02Icon} className="text-muted-foreground size-4" aria-hidden />
      </div>
    );
  }

  // ── Variant SEGMENTED ──────────────────────────────────────────────
  if (variant === 'segmented') {
    return (
      <ToggleGroup
        value={[currentMode]}
        onValueChange={(values) => {
          const value = values[0];
          if (isThemeMode(value)) setTheme(value);
        }}
        className={cn('bg-muted inline-flex items-center gap-0.5 rounded-lg p-1', className)}
        aria-label="Choix du thème"
      >
        {THEMES.map((mode) => {
          const Icon = THEME_ICONS[mode];
          const label = t(mode);
          return (
            <ToggleGroupItem
              key={mode}
              value={mode}
              aria-label={label}
              title={label}
              disabled={!mounted}
              className={cn(
                'text-muted-foreground inline-flex h-9 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-all',
                'hover:text-foreground hover:bg-transparent',
                'data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm',
              )}
            >
              <HugeiconsIcon icon={Icon} className="size-4" aria-hidden />
              <span className="hidden sm:inline">{label}</span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    );
  }

  // ── Variant DROPDOWN (défaut) ──────────────────────────────────────
  const currentLabel = t(currentMode);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!mounted}
            aria-label={`Thème : ${currentLabel}`}
            className={cn(
              TRIGGER_SIZE_CLASSES[size],
              'rounded-full font-medium',
              NEUTRAL_FOCUS_CLASSES,
              className,
            )}
          >
            {mounted ? (
              <HugeiconsIcon icon={CurrentIcon} className="size-4" aria-hidden />
            ) : (
              <span className="size-4" aria-hidden />
            )}
            {showLabel && <span>{currentLabel}</span>}
            <HugeiconsIcon icon={ChevronDownIcon} className="size-3 opacity-60" aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent align={align} className="w-56 gap-1 space-y-1 rounded-md p-1.5">
        {THEMES.map((mode) => {
          const Icon = THEME_ICONS[mode];
          const isActive = mode === currentMode;
          return (
            <DropdownMenuItem
              key={mode}
              onClick={() => setTheme(mode)}
              aria-current={isActive ? 'true' : undefined}
              className={cn(
                'cursor-pointer gap-3 rounded-md px-2.5 py-2.5',
                NEUTRAL_FOCUS_CLASSES,
                isActive && 'bg-muted/50',
              )}
            >
              <span
                className="bg-muted/70 flex size-8 shrink-0 items-center justify-center rounded-lg"
                aria-hidden="true"
              >
                <HugeiconsIcon icon={Icon} className="text-muted-foreground size-4.5" />
              </span>
              <span className="flex-1 text-left text-sm font-medium">{t(mode)}</span>
              {isActive && (
                <HugeiconsIcon icon={CheckIcon} className="text-foreground size-4" aria-hidden />
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

ThemeToggle.displayName = 'ThemeToggle';

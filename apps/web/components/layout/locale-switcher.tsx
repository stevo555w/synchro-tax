/**
 * Rôle : **Sélecteur de langue standalone** — 4 variants pour tous
 * les contextes UI (header, footer, settings). **La navigation
 * inline du menu utilisateur est gérée dans `<UserMenu>`**
 *
 * **4 variants** :
 *
 *   1. **`dropdown`** (défaut) — trigger `flag + CODE + chevron`,
 *      ouvre un `<Popover>` avec `<Command>` (recherche + liste).
 *      Option active avec checkmark.
 *
 *   2. **`compact`** — trigger `flag + chevron` (dense). Usage :
 *      sidebar repliée, header dense.
 *
 *   3. **`inline`** — chips `FR | EN | ES | …` en ligne, `<Link>`
 *      directs. Chips actifs `bg-primary text-primary-foreground`.
 *
 *   4. **`pills`** — pills `flag + label natif` en ligne. Même
 *      principe que `inline` mais plus expressif (footer, settings).
 *
 * ⚠️ **Distinct de `<UserMenu>`'s inline locale navigation** — ce
 *    composant est pour un accès RAPIDE (header, footer). `<UserMenu>`
 *    fait sa propre navigation pour rester DANS le menu ouvert. Les
 *    deux coexistent (accessibilité + ergonomie).
 *
 *    ⚠️ **Recommandation header** — retirer `<LocaleSwitcher>` du
 *    header (déjà dans `<UserMenu>`). Garder `<ThemeToggle>` du
 *    header pour l'accessibilité rapide.
 *
 * ⚠️ **Switch locale = `<Link locale={code}>`** — `usePathname()`
 *    (next-intl) retourne le path SANS préfixe locale, donc
 *    `<Link locale="en">` navigue vers `/en/...` sans perdre la
 *    page. Un `router.replace(pathname)` brut atterrirait sur 404
 *    (préfixe locale absent).
 *
 * ⚠️ **Preserve query string** — les pages auth portent parfois
 *    `?error=`, `?token=`, `?email=`. Le changement de langue
 *    préserve ces paramètres (`router.replace(`${pathname}${search}`)`).
 *
 * ⚠️ **Drapeaux emoji** — `LOCALES[locale].flag` = emoji (`'🇫🇷'`).
 *    Aucun asset SVG, aucune requête réseau. Rendu `<span aria-hidden>`
 *    — le label natif porte l'information accessible.
 *
 * ⚠️ **Recherche `Command`** — filtre client fuzzy sur
 *    `value={`${code} ${label} ${nativeLabel}`}` (taper « arabe »
 *    trouve `العربية`).
 *
 * ⚠️ **SSR-safe** — `useLocale()` + `usePathname()` disponibles au
 *    premier render (pas de mismatch). `window.location.search` lu
 *    uniquement dans le handler de clic (client).
 *
 * Dépend de :
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `react` (`useState`, `MouseEvent`)
 *   - `@/i18n/navigation` (`Link`, `usePathname`, `useRouter`)
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@/lib/constants/config` (`LOCALES`)
 *   - `@workspace/ui/components/{button,command,popover}`
 *   - `@hugeicons/core-free-icons` (`Checkmark`, `ChevronDownIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/public-site-header.tsx` — `<LocaleSwitcher variant="dropdown" />`
 *   - `components/layout/app-footer.tsx` — `<LocaleSwitcher variant="pills" />`
 *   - `app/[locale]/(app)/me/preferences/page.tsx` — `<LocaleSwitcher variant="pills" />`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { useState, type MouseEvent } from 'react';
import { useLocale } from 'next-intl';

import { Checkmark, ChevronDownIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { LOCALES } from '@/lib/constants/config';
import { Button } from '@workspace/ui/components/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@workspace/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du sélecteur de langue.
 *
 *   - `'dropdown'` — trigger `flag + CODE + chevron` + Popover/Command ;
 *   - `'compact'` — trigger `flag + chevron` (dense) ;
 *   - `'inline'` — chips `FR | EN | …` en ligne ;
 *   - `'pills'` — pills `flag + label natif` en ligne.
 */
export type LocaleSwitcherVariant = 'dropdown' | 'compact' | 'inline' | 'pills';

/**
 * Taille du trigger (variants `dropdown` et `compact`).
 */
export type LocaleSwitcherSize = 'sm' | 'md' | 'lg';

/**
 * Props du `<LocaleSwitcher>`.
 */
export interface LocaleSwitcherProps {
  /** Variante visuelle (défaut `'dropdown'`). */
  variant?: LocaleSwitcherVariant;

  /** Taille (défaut `'md'`). Ignorée pour `inline` / `pills`. */
  size?: LocaleSwitcherSize;

  /** Alignement du Popover (défaut `'end'`). */
  align?: 'start' | 'center' | 'end';

  /** Côté d'ouverture (défaut `'bottom'`). */
  side?: 'top' | 'bottom' | 'left' | 'right';

  /** Activer la recherche `Command` (défaut `true`). */
  showSearch?: boolean;

  /** Afficher le drapeau emoji (défaut `true`). */
  showFlag?: boolean;

  /** Afficher le nom natif (défaut `true`). */
  showNativeLabel?: boolean;

  /** Callback après changement de locale. */
  onLocaleChange?: (next: Locale) => void;

  /** Classe CSS additionnelle sur le conteneur. */
  className?: string;

  /** Classe CSS additionnelle sur le trigger. */
  triggerClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/** Classes trigger (variants `dropdown` / `compact`). */
const TRIGGER_SIZE_CLASSES: Record<LocaleSwitcherSize, string> = {
  sm: 'h-8 gap-1 rounded-md px-2 text-xs',
  md: 'h-9 gap-1.5 rounded-md px-3 text-sm',
  lg: 'h-10 gap-2 rounded-md px-4 text-sm',
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sélecteur de langue standalone — 4 variants.
 *
 * @example Header desktop (dropdown)
 *   ```tsx
 *   <LocaleSwitcher variant="dropdown" align="end" />
 *   ```
 *
 * @example Sidebar compact
 *   ```tsx
 *   <LocaleSwitcher variant="compact" size="sm" />
 *   ```
 *
 * @example Footer (pills)
 *   ```tsx
 *   <LocaleSwitcher variant="pills" />
 *   ```
 *
 * @example Chips inline
 *   ```tsx
 *   <LocaleSwitcher variant="inline" />
 *   ```
 */
export function LocaleSwitcher({
  variant = 'dropdown',
  size = 'md',
  align = 'end',
  side = 'bottom',
  showSearch = true,
  showFlag = true,
  showNativeLabel = true,
  onLocaleChange,
  className,
  triggerClassName,
}: LocaleSwitcherProps) {
  const currentLocale = useLocale() as Locale;
  const current = LOCALES[currentLocale];
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const handleLocaleLinkClick = (event: MouseEvent<HTMLAnchorElement>, code: Locale) => {
    onLocaleChange?.(code);
    const search = window.location.search;
    if (!search) return;

    event.preventDefault();
    router.replace(`${pathname}${search}`, { locale: code });
  };

  // ── Variants inline / pills — Link directs ─────────────────────────
  if (variant === 'inline' || variant === 'pills') {
    const isPills = variant === 'pills';
    return (
      <div
        className={cn('inline-flex items-center gap-1', isPills && 'flex-wrap gap-2', className)}
        role="group"
        aria-label="Sélection de langue"
      >
        {routing.locales.map((code) => {
          const info = LOCALES[code];
          const isActive = code === currentLocale;
          return (
            <Link
              key={code}
              href={pathname}
              locale={code}
              onClick={(event) => handleLocaleLinkClick(event, code)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 transition-colors',
                isPills
                  ? 'rounded-full border px-3 py-1.5 text-xs font-medium'
                  : 'rounded px-2 py-1 text-xs font-medium',
                isActive
                  ? isPills
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-primary text-primary-foreground'
                  : isPills
                    ? 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {isPills && showFlag && <span aria-hidden>{info.flag}</span>}
              <span>{isPills ? info.nativeLabel : code.toUpperCase()}</span>
            </Link>
          );
        })}
      </div>
    );
  }

  // ── Variants dropdown / compact — Popover + Command ────────────────
  const isCompact = variant === 'compact';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Changer de langue (actuelle : ${current.nativeLabel})`}
            className={cn(TRIGGER_SIZE_CLASSES[size], 'rounded-full font-medium', triggerClassName)}
          />
        }
      >
        {showFlag && <span aria-hidden>{current.flag}</span>}
        {!isCompact && <span className="font-mono text-xs">{currentLocale.toUpperCase()}</span>}
        <HugeiconsIcon icon={ChevronDownIcon} className="size-3 opacity-60" aria-hidden />
      </PopoverTrigger>

      <PopoverContent align={align} side={side} className="w-64 p-0">
        <Command>
          {showSearch && <CommandInput placeholder="Rechercher une langue…" />}
          <CommandList>
            <CommandEmpty>Aucune langue trouvée.</CommandEmpty>
            <CommandGroup>
              {routing.locales.map((code) => {
                const info = LOCALES[code];
                const isActive = code === currentLocale;
                return (
                  <CommandItem
                    key={code}
                    value={`${code} ${info.label} ${info.nativeLabel}`}
                    onSelect={() => setOpen(false)}
                    asChild
                  >
                    <Link
                      href={pathname}
                      locale={code}
                      onClick={(event) => handleLocaleLinkClick(event, code)}
                      className="cursor-pointer"
                    >
                      {showFlag && (
                        <span aria-hidden className="text-base leading-none">
                          {info.flag}
                        </span>
                      )}
                      <span className="flex-1 truncate">
                        {showNativeLabel ? info.nativeLabel : info.label}
                      </span>
                      <span className="text-muted-foreground font-mono text-xs">
                        {code.toUpperCase()}
                      </span>
                      {isActive && (
                        <HugeiconsIcon
                          icon={Checkmark}
                          className="text-primary size-4 shrink-0"
                          aria-hidden
                        />
                      )}
                    </Link>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

LocaleSwitcher.displayName = 'LocaleSwitcher';

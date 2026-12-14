/**
 * Rôle : **Header du site public (GUC)** — navigation institutionnelle
 * complète, responsive, accessible, unifiée pour toutes les pages publiques
 * (`/`, `/about`, `/features`, `/marketplace`, `/support`).
 *
 * **Composants intégrés** :
 *   - Logo institutionnel GUC (`SiteLogo`) avec badge MINFI / DGI ;
 *   - Liens de navigation avec détection de la route active ;
 *   - Sélecteur de langue (`LocaleSwitcher`) ;
 *   - Sélecteur de thème dynamique (`ThemeToggle`) pour basculer
 *     harmonieusement entre le mode clair (blanc institutionnel) et
 *     le mode sombre (navy enterprise) ;
 *   - Boutons d'action : « Se connecter » et « Créer un compte » ;
 *   - Menu mobile fluide et accessible avec drawer responsive.
 *
 * ⚠️ **Zéro hexadécimal codé en dur** — respect strict des tokens
 *    Tailwind / CSS variables (`bg-background`, `border-border`,
 *    `bg-secondary`, `text-foreground`, `text-muted-foreground`).
 */

'use client';

import { useEffect, useState } from 'react';
import { LockKeyhole, Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { SiteLogo } from '@/components/layout/site-logo';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { cn } from '@workspace/ui/lib/utils';

export interface PublicSiteHeaderProps {
  currentPath?: string;
  className?: string;
}

export function PublicSiteHeader({ currentPath, className }: PublicSiteHeaderProps) {
  const t = useTranslations('navigation');
  const accessibility = useTranslations('common.accessibility');
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const activePath = currentPath ?? pathname ?? '/';

  // Ferme le menu mobile lors d'un changement de route
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  // Ferme le menu mobile avec la touche Echap
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    };

    if (isMobileMenuOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileMenuOpen]);

  const navLinks = [
    { href: '/', label: t('home') },
    { href: '/about', label: t('about') },
    { href: '/features', label: t('features') },
    { href: '/marketplace', label: t('marketplace') },
    { href: '/support', label: t('support') },
  ];

  const isLinkActive = (href: string) => {
    if (href === '/') {
      return activePath === '/' || activePath === '';
    }
    return activePath.startsWith(href);
  };

  return (
    <header
      className={cn(
        'border-border bg-background/95 sticky top-0 z-40 w-full border-b backdrop-blur-md transition-colors',
        className,
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Identité GUC */}
        <SiteLogo variant="default" size="md" priority />

        {/* Navigation principale Desktop */}
        <nav
          aria-label={accessibility('mainNavigation')}
          className="hidden items-center gap-1 lg:flex xl:gap-2"
        >
          {navLinks.map((item) => {
            const active = isLinkActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-secondary text-secondary-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Actions Desktop */}
        <div className="hidden items-center gap-2 lg:flex">
          <LocaleSwitcher variant="compact" size="sm" />
          <ThemeToggle variant="icon" />
          <Link
            href="/login"
            className="border-border bg-card text-foreground shadow-xs hover:bg-muted inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors"
          >
            <LockKeyhole className="text-muted-foreground size-4" aria-hidden="true" />
            <span>{t('signIn')}</span>
          </Link>
          <Link
            href="/register"
            className="bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors"
          >
            <span>{t('register')}</span>
          </Link>
        </div>

        {/* Contrôles & Hamburger Mobile */}
        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle variant="icon" />
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            aria-expanded={isMobileMenuOpen}
            aria-label={isMobileMenuOpen ? accessibility('close') : accessibility('openMenu')}
            className="border-border text-foreground hover:bg-muted focus-visible:ring-ring inline-flex size-10 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2"
          >
            {isMobileMenuOpen ? (
              <X className="size-5" aria-hidden="true" />
            ) : (
              <Menu className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Menu Mobile interactif */}
      {isMobileMenuOpen && (
        <div className="border-border bg-background/98 animate-in fade-in slide-in-from-top-2 border-b p-4 shadow-xl backdrop-blur-xl duration-150 lg:hidden">
          <nav aria-label={accessibility('mainNavigation')} className="flex flex-col gap-1">
            {navLinks.map((item) => {
              const active = isLinkActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm transition-colors',
                    active
                      ? 'bg-secondary text-secondary-foreground font-semibold'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <span>{item.label}</span>
                  {active && <span className="bg-primary size-1.5 rounded-full" />}
                </Link>
              );
            })}
          </nav>

          <div className="border-border my-3 border-t" />

          <div className="flex items-center justify-between gap-3 px-1 py-1">
            <span className="text-muted-foreground text-xs font-medium">{t('language')}</span>
            <LocaleSwitcher variant="compact" size="sm" />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link
              href="/login"
              onClick={() => setIsMobileMenuOpen(false)}
              className="border-border bg-card text-foreground shadow-xs hover:bg-muted flex items-center justify-center gap-2 rounded-lg border py-2.5 text-sm font-medium transition-colors"
            >
              <LockKeyhole className="text-muted-foreground size-4" aria-hidden="true" />
              <span>{t('signIn')}</span>
            </Link>
            <Link
              href="/register"
              onClick={() => setIsMobileMenuOpen(false)}
              className="bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 flex items-center justify-center rounded-lg py-2.5 text-sm font-semibold transition-colors"
            >
              <span>{t('register')}</span>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

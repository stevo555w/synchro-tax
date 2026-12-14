/**
 * Rôle : **Contenu client de la 404 globale** — rendu par
 * `app/global-not-found.tsx` (Server shell). Reproduit à l'identique
 * le design de `app/[locale]/not-found.tsx` (illustration, code 404,
 * titre, description, 3 CTAs, hint d'aide, footer) MAIS **sans
 * `NextIntlClientProvider`** : les strings sont hardcodées FR/EN,
 * sélectionnées via la prop `lang`.
 *
 * **Parité visuelle stricte avec `[locale]/not-found.tsx`** :
 *   - Illustration d’introuvable réutilisée depuis `OrganizationNotFound` ;
 *   - Code 404 en `text-5xl font-mono text-primary` ;
 *   - Titre `text-2xl font-semibold` + `role="alert"` ;
 *   - Description `text-sm text-muted-foreground` ;
 *   - **3 CTAs** — « Page précédente » (ghost) + « Retour à
 *     l'accueil » (primary) + « Contacter le support » (outline) ;
 *   - **Hint d'aide** — ligne muted sous les CTAs ;
 *   - **Motion framer-motion** : stagger 80ms, scale-in spring,
 *     fade + slide up ;
 *   - **`useReducedMotion()`** — désactive les animations si l'OS
 *     demande `reduce`.
 *
 * **Différences assumées avec `[locale]/not-found.tsx`** :
 *
 *   1. **`next/navigation` — `useRouter().back()`** (au lieu de
 *      `@/i18n/navigation`). Raison : le root layout n'a PAS de
 *      `NextIntlClientProvider`, donc le router locale-aware de
 *      next-intl throw. `next/navigation`'s `useRouter().back()`
 *      fonctionne à n'importe quel niveau de l'arbre React (client
 *      component, pas de provider requis). Le comportement est
 *      identique : retour dans l'historique navigateur.
 *
 *   2. **`<a>` natif au lieu de `<Link>`** — pas de contexte locale
 *      pour `@/i18n/navigation`. Les href sont hardcodés
 *      `/${lang}/...` (lang fourni par le Server parent via
 *      `detectLocale()`).
 *
 *   3. **Pas de `<AppFooter variant="compact" />`** —
 *      `CompactFooter`/`AppFooter` appellent `useTranslations` qui
 *      throw sans provider. Un mini-footer inline hardcodé le
 *      remplace (parité visuelle suffisante — 2 lignes vs un
 *      footer complet, mais aucune dépendance i18n).
 *
 *   4. **Strings hardcodées FR/EN** — pas d'i18n dynamique. Voir
 *      `STRINGS` ci-dessous. Si les clés changent dans
 *      `messages/{fr,en}.json` (`common.notFound.*`), mettre à jour
 *      ICI aussi pour préserver la parité textuelle.
 *
 * ⚠️ **`'use client'` obligatoire** — `framer-motion` (`motion`,
 *    `useReducedMotion`) + `next/navigation` (`useRouter`) sont
 *    client-only. Le composant est délégué par le Server shell
 *    `global-not-found.tsx`.
 *
 * ⚠️ **Le composant remplit `<html>` body** — il utilise
 *    `min-h-svh flex-col`, cohérent avec le layout de
 *    `[locale]/not-found.tsx`.
 *
 * ⚠️ **`aria-labelledby` — préfixe `global-`** — évite le conflit
 *    d'ID si une page rendue dans `[locale]/not-found.tsx` ET ce
 *    composant coexistent (cas rare mais possible pendant une
 *    navigation avec des erreurs imbriquées). `not-found-title` vs
 *    `global-not-found-title`.
 *
 * ⚠️ **Back button — comportement identique au locale** :
 *      - si `history.length > 1` → `history.back()` (retour réel) ;
 *      - si pas d'historique (URL directe, bookmark) → no-op
 *        silencieux. L'utilisateur a toujours « Accueil » et
 *        « Support » à côté — pas d'impasse UX.
 *
 * ⚠️ **Icon package** — `CustomerSupportFreeIcons` (support) est
 *    utilisé dans le fichier actuel et fonctionne. `[locale]/
 *    not-found.tsx` utilise `LifeBuoy` (peut ne pas exister dans le
 *    package). Si tu veux une parité visuelle stricte entre les 2
 *    fichiers, utilise le MÊME nom dans les deux — le plus sûr est
 *    `CustomerSupportFreeIcons` (vérifié).
 *
 * Dépend de :
 *   - `next/navigation` (`useRouter` — back button)
 *   - `framer-motion` (`motion`, `useReducedMotion`)
 *   - `next/image` (`Image`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@hugeicons/core-free-icons` (`ArrowLeft01Icon`,
 *     `CustomerSupportFreeIcons`, `Home01Icon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/global-not-found.tsx`
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import Image from 'next/image';

import { ArrowLeft01Icon, CustomerSupportFreeIcons, Home01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<GlobalNotFoundContent>`.
 */
export interface GlobalNotFoundContentProps {
  /**
   * Locale détectée par le Server parent (`detectLocale()`).
   * Utilisée pour :
   *   - choisir les strings (`FR` vs `EN`) ;
   *   - construire le lien localisé du support.
   */
  lang: 'fr' | 'en';
  /** URL localisée correspondant à l’accueil de la session active. */
  homeHref: string;
}

// ════════════════════════════════════════════════════════════════════════════
// STRINGS (hardcodées — pas d'i18n disponible au root)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Strings par langue — pas de `useTranslations` (pas de
 * `NextIntlClientProvider` dans ce scope).
 *
 * ⚠️ **Source de vérité** — si tu changes les clés i18n dans
 * `messages/fr.json` / `messages/en.json` (namespace
 * `common.notFound.*`), mets à jour ICI aussi pour garder la parité
 * textuelle.
 *
 * ⚠️ **9 clés** (identiques à `common.notFound.*` dans les
 * catalogues i18n) :
 *   - `code`         → « 404 »
 *   - `title`        → titre h1
 *   - `description`  → paragraphe explicatif
 *   - `backAction`   → label « Page précédente »
 *   - `homeAction`   → label « Retour à l'accueil »
 *   - `supportAction`→ label « Contacter le support »
 *   - `helpHint`     → ligne muted sous les CTAs
 *   - `copyright`    → ligne footer
 *   - `footerSupport`→ label lien support footer
 */
const STRINGS: Record<
  'fr' | 'en',
  {
    code: string;
    title: string;
    description: string;
    backAction: string;
    homeAction: string;
    supportAction: string;
    helpHint: string;
    copyright: string;
    footerSupport: string;
  }
> = {
  fr: {
    code: '404',
    title: 'Page introuvable',
    description:
      "La page que vous cherchez n'existe pas, a été déplacée, ou vous n'avez pas les droits pour y accéder.",
    backAction: 'Page précédente',
    homeAction: "Retour à l'accueil",
    supportAction: 'Contacter le support',
    helpHint: "Besoin d'aide ? Consultez notre centre d'assistance.",
    copyright: `© ${new Date().getFullYear()} GUC`,
    footerSupport: 'Support',
  },
  en: {
    code: '404',
    title: 'Page not found',
    description:
      "The page you are looking for doesn't exist, has been moved, or you don't have permission to access it.",
    backAction: 'Previous page',
    homeAction: 'Back to home',
    supportAction: 'Contact support',
    helpHint: 'Need help? Visit our help center.',
    copyright: `© ${new Date().getFullYear()} GUC`,
    footerSupport: 'Support',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// ANIMATION VARIANTS (identiques à [locale]/not-found.tsx)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Container — stagger 80 ms entre enfants, délai initial 100 ms.
 */
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

/**
 * Enfant — fade + slide up 12px.
 */
const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: 'easeOut' as const },
  },
};

/**
 * Illustration — scale-in spring (rebond naturel).
 */
const illustrationVariants = {
  hidden: { scale: 0.85, opacity: 0 },
  visible: {
    scale: 1,
    opacity: 1,
    transition: { type: 'spring' as const, stiffness: 200, damping: 18 },
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * 404 globale — contenu animé (illustration + 3 CTAs + hint +
 * mini-footer), parité visuelle stricte avec `[locale]/not-found.tsx`.
 *
 * @example Rendu par `app/global-not-found.tsx`
 *   ```tsx
 *   // Server shell :
 *   <html lang={lang}>
 *     <body>
 *       <GlobalNotFoundContent lang={lang} homeHref={`/${lang}`} />
 *     </body>
 *   </html>
 *   ```
 */
export function GlobalNotFoundContent({ lang, homeHref }: GlobalNotFoundContentProps) {
  // ⚠️ `next/navigation` (pas `@/i18n/navigation`) — pas de
  //    provider next-intl au root. `useRouter().back()` fonctionne
  //    à n'importe quel niveau de l'arbre (client component).
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();
  const initial = shouldReduceMotion ? false : 'hidden';
  const t = STRINGS[lang];

  return (
    <div className="bg-background flex min-h-svh flex-col">
      {/* ══════════════════════════════════════════════════════════════
       *  MAIN — contenu 404 animé
       * ══════════════════════════════════════════════════════════════ */}
      <main
        aria-labelledby="global-not-found-title"
        className="flex flex-1 items-center justify-center px-4 py-8 sm:py-12"
      >
        <motion.div
          initial={initial}
          animate="visible"
          variants={containerVariants}
          className="w-full max-w-lg space-y-5 text-center"
        >
          <motion.div variants={illustrationVariants} className="flex justify-center">
            <Image
              src="/illustrations/not-found.png"
              alt=""
              width={400}
              height={320}
              fetchPriority="high"
              draggable={false}
              className="h-auto max-h-48 w-full max-w-[16rem] select-none object-contain sm:max-h-56 sm:max-w-[18rem]"
            />
          </motion.div>

          {/* ── Code 404 + titre + description ───────────────────── */}
          <motion.div variants={itemVariants} className="space-y-2.5">
            <p className="text-primary font-mono text-5xl font-bold tabular-nums tracking-tight">
              {t.code}
            </p>
            <h1
              id="global-not-found-title"
              role="alert"
              className="text-foreground text-2xl font-semibold tracking-tight"
            >
              {t.title}
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">{t.description}</p>
          </motion.div>

          {/* ── Trois CTAs — Back (ghost) / Home (primary) / Support (outline) ── */}
          <motion.div
            variants={itemVariants}
            className="flex flex-col justify-center gap-2 sm:flex-row sm:flex-wrap"
          >
            {/* Back — ghost, retour historique (next/navigation) */}
            <button
              type="button"
              onClick={() => router.back()}
              className={cn(
                'text-muted-foreground hover:text-foreground hover:bg-muted/50',
                'inline-flex h-11 items-center justify-center gap-2 rounded-md px-5 text-sm font-medium transition-colors',
                'focus-visible:ring-ring/20 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2',
              )}
            >
              <HugeiconsIcon
                icon={ArrowLeft01Icon}
                className="size-4"
                strokeWidth={2}
                aria-hidden="true"
              />
              {t.backAction}
            </button>

            {/* Home — primary, lien natif (pas de Link i18n) */}
            <a
              href={homeHref}
              className={cn(
                'bg-primary text-primary-foreground hover:bg-primary/90',
                'inline-flex h-11 items-center justify-center gap-2 rounded-md px-5 text-sm font-medium shadow-sm transition-all hover:shadow-md',
                'focus-visible:ring-ring/20 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2',
              )}
            >
              <HugeiconsIcon
                icon={Home01Icon}
                className="size-4"
                strokeWidth={2}
                aria-hidden="true"
              />
              {t.homeAction}
            </a>

            {/* Support — outline, lien natif */}
            <a
              href={`/${lang}/support`}
              className={cn(
                'border-border bg-background hover:bg-muted/50',
                'inline-flex h-11 items-center justify-center gap-2 rounded-md border px-5 text-sm font-medium transition-colors',
                'focus-visible:ring-ring/20 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2',
              )}
            >
              <HugeiconsIcon
                icon={CustomerSupportFreeIcons}
                className="size-4"
                strokeWidth={2}
                aria-hidden="true"
              />
              {t.supportAction}
            </a>
          </motion.div>

          {/* ── Hint d'aide ──────────────────────────────────────── */}
          <motion.p
            variants={itemVariants}
            className="text-muted-foreground/70 text-xs leading-relaxed"
          >
            {t.helpHint}
          </motion.p>
        </motion.div>
      </main>

      {/* ══════════════════════════════════════════════════════════════
       *  MINI-FOOTER — remplace <AppFooter variant="compact" /> (i18n absent)
       *
       *  ⚠️ `AppFooter` appelle `useTranslations` → throw ici (pas
       *     de NextIntlClientProvider). Ce mini-footer reproduit la
       *     parité visuelle avec 2 lignes hardcodées.
       * ══════════════════════════════════════════════════════════════ */}
      <footer className="border-border/60 bg-muted/20 mt-auto border-t">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 px-4 py-4 sm:flex-row sm:justify-between">
          <p className="text-muted-foreground text-xs">{t.copyright}</p>
          <a
            href={`/${lang}/support`}
            className="text-muted-foreground hover:text-foreground text-xs font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t.footerSupport}
          </a>
        </div>
      </footer>
    </div>
  );
}

GlobalNotFoundContent.displayName = 'GlobalNotFoundContent';

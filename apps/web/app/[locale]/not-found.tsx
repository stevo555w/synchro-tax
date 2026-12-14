/**
 * Rôle : **404 localisée** — rendue quand une page dans `[locale]`
 * appelle `notFound()` (ex. `[locale]/login/[slug]/page.tsx` sur
 * slug inconnu, ou `notFound()` dans une Server Action).
 *
 * **Design pro** :
 *   1. **Illustration d’introuvable** — réutilise celle de l’état
 *      d’organisation introuvable.
 *   2. **Code 404** en `text-6xl font-mono text-primary` — repère
 *      immédiat.
 *   3. **Deux CTAs** — « Retour à l'accueil » (primary) + « Contacter
 *      le support » (outline).
 *   4. **Contenu centré** — conserve les actions accessibles sans
 *      ajouter de hauteur de footer à la vue 404.
 *
 * **Animations framer-motion** :
 *   - **Illustration** : `scale-in` spring (`stiffness: 200, damping: 18`).
 *   - **Bloc texte** : `fade + slide up` (`y: 12`, 0.4s easeOut).
 *   - **Bloc CTAs** : idem texte, stagger 80ms.
 *   - **`useReducedMotion()`** : si `true`, animations désactivées
 *     (`initial={false}`).
 *
 * ⚠️ **`'use client'` obligatoire** — framer-motion est une lib
 *    client. Pas de fetch ici → aucun coût côté serveur.
 *
 * ⚠️ **`role="alert"` sur le titre** — un 404 est une **erreur**
 *    (état inattendu), pas un simple message d'état. `role="alert"`
 *    force l'annonce immédiate aux lecteurs d'écran (`role="status"`
 *    serait poli, attendrait la fin de phrase).
 *
 * ⚠️ **`<Link>` localisé** — `@/i18n/navigation` garantit que
 *    `/support` devient `/fr/support` selon la locale active. Un
 *    `<a href="/support">` brut sortirait de la locale (perte de
 *    contexte).
 *
 * ⚠️ **Ne PAS confondre avec `app/global-not-found.tsx`** — ce
 *    dernier gère les URLs SANS locale valide. Voir JSDoc du
 *    fichier pour la matrice de décision.
 *
 * Dépend de :
 *   - `framer-motion` (`motion`, `useReducedMotion`)
 *   - `next/image` (`Image`)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons`
 *     (`Home01Icon`, `LifeBuoyIcon`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par : Next.js automatiquement (App Router `notFound()`).
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { motion, useReducedMotion } from 'framer-motion';
import Image from 'next/image';
import { Home01Icon, LifeBuoy } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Link } from '@/i18n/navigation';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// ANIMATION VARIANTS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Conteneur animé — stagger 80 ms entre enfants, délai initial 100 ms.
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
 * 404 localisée — illustration partagée avec l’état organisation introuvable.
 */
export interface LocaleNotFoundProps {
  /** Destination de l’accueil, calculée depuis la session si elle existe. */
  homeHref?: string;
}

/**
 * Affiche la page 404 localisée et centrée.
 *
 * @param props - Destination session-aware du bouton d’accueil.
 * @returns Une page 404 responsive avec illustration et actions.
 */
export default function LocaleNotFound({ homeHref = '/' }: LocaleNotFoundProps) {
  const shouldReduceMotion = useReducedMotion();
  const initial = shouldReduceMotion ? false : 'hidden';

  return (
    <div className="bg-background flex min-h-svh flex-col">
      {/* ══════════════════════════════════════════════════════════════
       *  MAIN — contenu 404 animé
       * ══════════════════════════════════════════════════════════════ */}
      <main
        aria-labelledby="not-found-title"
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
            <p className="text-primary font-mono text-6xl font-bold tabular-nums tracking-tight">
              404
            </p>
            <h1
              id="not-found-title"
              role="alert"
              className="text-foreground text-2xl font-semibold tracking-tight"
            >
              Page introuvable
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              La page que vous cherchez n&apos;existe pas, a été déplacée, ou vous n&apos;avez pas
              les droits pour y accéder.
            </p>
          </motion.div>

          {/* ── Deux CTAs ────────────────────────────────────────── */}
          <motion.div
            variants={itemVariants}
            className="flex flex-col justify-center gap-2 sm:flex-row"
          >
            <Link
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
              Retour à l&apos;accueil
            </Link>
            <Link
              href="/support"
              className={cn(
                'border-border bg-background hover:bg-muted/50',
                'inline-flex h-11 items-center justify-center gap-2 rounded-md border px-5 text-sm font-medium transition-colors',
                'focus-visible:ring-ring/20 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2',
              )}
            >
              <HugeiconsIcon
                icon={LifeBuoy}
                className="size-4"
                strokeWidth={2}
                aria-hidden="true"
              />
              Contacter le support
            </Link>
          </motion.div>
        </motion.div>
      </main>
    </div>
  );
}

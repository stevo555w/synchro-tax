/**
 * Rôle : **État "organisation introuvable"** — remplace `notFound()`
 * sur la page `/login/[slug]` (et peut aussi servir sur
 * `(public)/organizations/[slug]`) quand un slug ne correspond à
 * aucune organisation **publiée** sur le marketplace.
 *
 * Rend une **illustration** (pas une icône — c'est le cœur visuel de
 * l'écran), un titre, une description contextualisée (avec le slug),
 * et un **bouton retour** configurable. Aucun fond, aucune card — le
 * composant s'insère directement dans le layout parent
 * (`<AuthSplitLayout>`, `<PageContainer>`, etc.).
 *
 * **3 variantes implicites via le conteneur parent** :
 *
 *   1. **Auth split** — insertion dans la colonne form (1/3) de
 *      `<AuthSplitLayout>` → illustration `max-w-xs`, backdrop card
 *      géré par le split.
 *   2. **Page publique** — insertion dans `<PageContainer size="default">`
 *      → illustration `max-w-sm`, padding géré par le conteneur.
 *   3. **Page pleine** — insertion directe dans un `<main>` flex-center
 *      → illustration `max-w-md`, centrage via le parent.
 *
 * ⚠️ **i18n — namespace `auth.organizationNotFound`** — tous les
 *    textes par défaut (title, description, backToLogin) sont résolus
 *    via `useTranslations('auth.organizationNotFound')`. Les props
 *    explicites (`title`, `description`, `backLabel`) OVERRIDENT les
 *    traductions. Les callers peuvent ainsi localiser sans effort (le
 *    défaut suit la locale active) ou forcer un texte ad hoc.
 *
 *    Clés requises (voir `messages/{fr,en}.json`) :
 *      - `title` — « Organisation introuvable »
 *      - `description` — sans slug
 *      - `descriptionWithSlug` — avec `{slug}` interpolé
 *      - `backToLogin` — libellé bouton retour
 *
 * ⚠️ **Distinct de `<EmptyState>` et `<ErrorState>`** — `EmptyState`
 *    = rien à afficher (contenu neutre). `ErrorState` = quelque chose
 *    s'est mal passé (fetch KO, 500). `OrganizationNotFound` = cas
 *    métier spécifique (slug inconnu / non publié / org fermée) →
 *    ton **neutre** + **illustration** + retour vers un point d'entrée
 *    sûr.
 *
 * ⚠️ **Pas de `notFound()`** — `notFound()` affiche la page 404
 *    racine (`app/not-found.tsx`) qui casse le contexte auth (pas de
 *    branding org, pas de back button vers `/login`). Ici, on
 *    conserve le split + on propose un retour explicite.
 *
 * ⚠️ **Anti-énumération** — même rendu pour « slug inexistant » et
 *    « org non publiée » (pas de distinction visuelle). Ne PAS exposer
 *    « org existe mais non publiée » (révélerait l'existence d'une
 *    org en préparation).
 *
 * ⚠️ **`slug` optionnel** — si fourni, interpolé dans
 *    `descriptionWithSlug` (« L'organisation “acme” n'existe pas… »).
 *    Utile pour le support. Laisser vide sur les pages où le slug
 *    n'est pas fiable.
 *
 * ⚠️ **`backHref` défaut `/login`** — le flux auth est le plus
 *    fréquent, mais on peut passer `backHref="/marketplace"` ou
 *    `backHref="/"` selon le contexte d'appel.
 *
 * ⚠️ **`action` slot** — permet d'ajouter un second bouton (ex.
 *    « Voir le marketplace », « Demander l'accès »). Le composant ne
 *    présuppose RIEN sur son contenu.
 *
 * ⚠️ **`illustrationAlt` — `''` par défaut** (décoratif). Le titre
 *    porte l'information accessible. Si un caller veut un alt text
 *    (rare — cas SEO spécifique), il le passe explicitement.
 *
 * ⚠️ **`'use client'` — requis** — `useTranslations` (hook) +
 *    `<Button>` + `<Link>` sont des client components. Le composant
 *    entier est client pour simplifier la frontière RSC/client.
 *
 * ⚠️ **Base UI `render={<Link>}` + `nativeButton` auto** — le
 *    `<Button>` global résout `nativeButton={false}` automatiquement
 *    quand `render` est fourni (voir `packages/ui/src/components/button.tsx`).
 *    Pas besoin de le passer explicitement ici — le wrapper s'en charge.
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `next/image` (`Image`)
 *   - `@/i18n/navigation` (`Link` — locale-aware)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/core-free-icons` (`ArrowLeft01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx` — quand le lookup
 *     de l'org retourne `null`
 *   - `app/[locale]/(public)/organizations/[slug]/page.tsx` (futur)
 *     — même pattern pour la vitrine publique d'une org
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Link } from '@/i18n/navigation';
import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<OrganizationNotFound>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le composant est
 *    monté dans plusieurs contextes (auth split, page publique, page
 *    pleine) avec des props différentes. Chaque prop doit être
 *    auto-documentée.
 */
export interface OrganizationNotFoundProps {
  /**
   * Slug recherché (optionnel). Interpolé dans
   * `descriptionWithSlug` (« L'organisation “acme” n'existe pas… »).
   *
   * ⚠️ **Utile pour le support** — l'utilisateur peut communiquer
   *    le slug exact au support. À laisser vide sur les pages où
   *    le slug n'est pas fiable (arrivée via redirect tierce).
   */
  slug?: string;

  /**
   * Titre principal. Si absent, utilise `t('title')` = « Organisation
   * introuvable » (fr) / « Organization not found » (en).
   *
   * ⚠️ **Override possible** — un caller qui veut un titre plus
   *    spécifique (« Cette page n'existe plus ») le passe
   *    explicitement. Le défaut suit la locale active.
   */
  title?: string;

  /**
   * Description custom. Si absent :
   *   - avec `slug` → `t('descriptionWithSlug', { slug })` ;
   *   - sans `slug` → `t('description')`.
   *
   * ⚠️ **Override possible** — permet d'adapter le message au
   *    contexte (ex. « Cette organisation a été suspendue » sur un
   *    cas métier spécifique).
   */
  description?: string;

  /**
   * Source de l'illustration. Défaut :
   * `'/illustrations/not-found.png'` (fichier à placer dans
   * `apps/web/public/illustrations/`).
   *
   * ⚠️ **Composant `next/image`** — l'image est optimisée (lazy
   *    loading, resize, WebP). Le caller n'a rien à faire.
   */
  illustrationSrc?: string;

  /**
   * Alt text de l'illustration. Défaut : `''` (décoratif — le titre
   * porte l'information accessible).
   *
   * ⚠️ **Ne PAS traduire** — un alt text redondant avec le titre est
   *    du bruit pour les lecteurs d'écran (WCAG 1.1.1 : les images
   *    purement décoratives doivent avoir `alt=""`).
   */
  illustrationAlt?: string;

  /**
   * Destination du bouton retour. Défaut : `'/login'` (flux auth le
   * plus fréquent).
   *
   * ⚠️ **Route path — PAS traduit** — `next/navigation` gère la
   *    locale via le segment `[locale]` de l'URL. Le caller passe le
   *    chemin SANS préfixe de locale (`/login`, pas `/fr/login`).
   */
  backHref?: string;

  /**
   * Libellé du bouton retour. Si absent, utilise
   * `t('backToLogin')` = « Retour au login » (fr) / « Back to sign
   * in » (en).
   *
   * ⚠️ **Override possible** — un caller qui pointe ailleurs que
   *    `/login` doit fournir le bon libellé (« Retour au
   *    marketplace », « Retour à l'accueil »).
   */
  backLabel?: string;

  /**
   * Action secondaire (slot ReactNode). Utile pour ajouter un second
   * bouton (« Voir le marketplace », « Demander l'accès », etc.).
   *
   * ⚠️ **Optionnel** — si absent, seul le bouton retour est rendu.
   *    Le composant ne présuppose RIEN sur le contenu de `action`.
   */
  action?: ReactNode;

  /**
   * Classe CSS additionnelle sur le conteneur racine. Utile pour
   * ajuster la largeur max ou le padding dans un contexte
   * spécifique.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * État "organisation introuvable" — illustration + titre + description
 * + bouton retour, entièrement localisé.
 *
 * @example Dans `<AuthSplitLayout>` (login/[slug])
 *   ```tsx
 *   if (!organization) {
 *     return (
 *       <AuthSplitLayout variant="login" backHref="/login" showCarousel={false}>
 *         <OrganizationNotFound slug={slug} backHref="/login" />
 *       </AuthSplitLayout>
 *     );
 *   }
 *   ```
 *
 * @example Page publique (avec action secondaire)
 *   ```tsx
 *   <PageContainer size="default">
 *     <OrganizationNotFound
 *       slug={slug}
 *       backHref="/marketplace"
 *       action={
 *         <Button render={<Link href="/support" />} variant="outline">
 *           Contacter le support
 *         </Button>
 *       }
 *     />
 *   </PageContainer>
 *   ```
 *
 * @example Page pleine (sans layout)
 *   ```tsx
 *   <div className="flex min-h-svh items-center justify-center p-6">
 *     <OrganizationNotFound slug={slug} className="max-w-lg" />
 *   </div>
 *   ```
 *
 * @example Override — tous les textes personnalisés
 *   ```tsx
 *   <OrganizationNotFound
 *     title="Organisation suspendue"
 *     description="Cette organisation a été suspendue pour non-respect des CGU."
 *     backHref="/marketplace"
 *     backLabel="Retour au marketplace"
 *   />
 *   ```
 */
export function OrganizationNotFound({
  slug,
  title,
  description,
  illustrationSrc = '/illustrations/not-found.png',
  illustrationAlt = '',
  backHref = '/login',
  backLabel,
  action,
  className,
}: OrganizationNotFoundProps) {
  const t = useTranslations('auth.organizationNotFound');

  // Résolution : prop explicite > clé i18n par défaut
  const resolvedTitle = title ?? t('title');
  const resolvedDescription =
    description ?? (slug ? t('descriptionWithSlug', { slug }) : t('description'));
  const resolvedBackLabel = backLabel ?? t('backToLogin');

  return (
    <div
      className={cn('flex flex-col items-center justify-center py-10 text-center', className)}
      role="status"
      aria-live="polite"
    >
      {/* Illustration — décorative, alt="" */}
      <Image
        src={illustrationSrc}
        alt={illustrationAlt}
        className="w-full max-w-xs select-none md:max-w-sm"
        width={400}
        height={320}
        loading="eager"
        draggable={false}
      />

      {/* Titre */}
      <h1 className="text-foreground mt-8 text-2xl font-bold tracking-tight md:text-3xl">
        {resolvedTitle}
      </h1>

      {/* Description */}
      <p className="text-muted-foreground mt-3 max-w-md text-sm leading-6">{resolvedDescription}</p>

      {/* Actions */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button render={<Link href={backHref} />} variant="default" className="h-11 gap-2 px-5">
          <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden="true" />
          <span>{resolvedBackLabel}</span>
        </Button>
        {action}
      </div>
    </div>
  );
}

OrganizationNotFound.displayName = 'OrganizationNotFound';

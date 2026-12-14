/**
 * Rôle : **Générateur de `Metadata` Next.js pour les pages auth** —
 * factorise la construction du `<title>`, de la `description`, et
 * des cartes OpenGraph/Twitter pour TOUTES les pages `(auth)/*`.
 *
 * **Pourquoi un helper et PAS un composant React** — Next.js expose
 * la metadata via la fonction `export async function generateMetadata()`
 * (Server-only), PAS via un composant JSX. Un « composant metadata »
 * au sens strict n'existe pas ; le pattern idiomatique est un helper
 * async qui retourne un objet `Metadata`.
 *
 * **Ce que le helper gère** :
 *
 *   1. **Titre composé** — `<pageTitle> — <siteName>` pour les pages
 *      génériques, `<orgName> — <pageTitle> — <siteName>` pour les
 *      pages org-scoped (préfixe par le nom de l'organisation).
 *      Le `siteName` vient de `common.appName` (« GUC ») — pas de
 *      hardcoding.
 *
 *   2. **Description** — lue depuis `auth.<page>.metadata.description`.
 *      Utilisée pour `<meta name="description">`, OpenGraph et
 *      Twitter Card.
 *
 *   3. **OpenGraph** — `type: 'website'`, `siteName`, `locale`,
 *      `title`, `description`. Sans `image` par défaut (les pages
 *      auth sont rarement partagées ; ajouter `organization.logoUrl`
 *      si présent).
 *
 *   4. **Twitter Card** — `card: 'summary'` (pas `summary_large_image`,
 *      car pas d'image dédiée). Cohérent avec `openGraph`.
 *
 *   5. **`robots: { index: false, follow: false }`** — **les pages
 *      auth ne doivent JAMAIS être indexées**. Elles n'apportent
 *      aucune valeur SEO (juste un formulaire), et l'indexation
 *      pollue les SERPs avec des pages de connexion vides.
 *
 * **Cas org-scoped** — quand `organization` est fourni :
 *   - Le titre est préfixé par `organization.displayName`
 *     (« Acme Enterprise — Connexion — GUC »).
 *   - Le `openGraph.title` reprend le titre complet (pas tronqué).
 *   - L'image OpenGraph utilise `organization.logoUrl` si présent.
 *   - Sinon (org absente), la metadata reste générique.
 *
 * ⚠️ **Type `AuthMetadataPage` — ensemble FERMÉ** — ajouter une
 *    nouvelle page auth (ex. `verifyResetCode`) nécessite :
 *      1. d'ajouter la valeur à l'union ;
 *      2. de créer `auth.<page>.metadata.{title,description}` dans
 *         TOUS les catalogues (`fr.json`, `en.json`, …).
 *    Sans le point 2, `getTranslations` retourne la clé brute
 *    (`auth.verifyResetCode.metadata.title`) au lieu du texte —
 *    visible dans le `<title>` du navigateur.
 *
 * ⚠️ **Ne PAS hardcoder « — GUC »** — la constante `siteName` vient
 *    de `common.appName`. Un changement de nom de marque ne touche
 *    QUE le fichier de traduction.
 *
 * ⚠️ **`robots: { index: false }`** — protection SEO. Un crawler
 *    qui indexerait `/login` créerait une entrée SERP trompeuse
 *    (l'utilisateur clique → formulaire au lieu du contenu attendu).
 *
 * ⚠️ **`metadataBase`** — Next.js recommande de définir
 *    `metadataBase` dans le `layout.tsx` racine pour résoudre les
 *    URLs relatives. Ce helper ne le fait PAS — les URLs (image OG)
 *    doivent être absolues (`organization.logoUrl` l'est déjà côté
 *    Supabase Storage). Si tu passes une image relative, définis
 *    `metadataBase` dans `app/[locale]/layout.tsx`.
 *
 * Dépend de :
 *   - `next` (`Metadata` — type Server Component)
 *   - `next-intl/server` (`getTranslations`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Utilisé par (1 usage par page auth) :
 *   - `app/[locale]/(auth)/login/page.tsx`
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx`
 *   - `app/[locale]/(auth)/register/page.tsx`
 *   - `app/[locale]/(auth)/register/[slug]/page.tsx`
 *   - `app/[locale]/(auth)/password/forgot/page.tsx`
 *   - `app/[locale]/(auth)/password/reset/page.tsx`
 *   - `app/[locale]/(auth)/password/new/page.tsx`
 *   - `app/[locale]/(auth)/mfa/page.tsx`
 *   - `app/[locale]/(auth)/verify/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0024_organization_marketplace` (org-scoped branding)
 */

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import type { PublicOrganizationLookup } from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Pages auth supportées par le helper.
 *
 * ⚠️ **Ensemble FERMÉ** — pour ajouter une page, étendre cette union
 *    ET créer les clés `auth.<page>.metadata.{title,description}`
 *    dans TOUS les catalogues. Voir JSDoc en tête de fichier.
 */
export type AuthMetadataPage =
  'login' | 'register' | 'verify' | 'mfa' | 'forgotPassword' | 'resetPassword' | 'newPassword';

/**
 * Options du helper `generateAuthMetadata`.
 */
export interface GenerateAuthMetadataOptions {
  /**
   * Locale active — détermine le catalogue de traductions utilisé.
   * Typé `Locale` (union `'fr' | 'en' | …`) — le helper ne re-valide
   * PAS (le caller a déjà casté via `params.locale as Locale`).
   */
  locale: Locale;

  /**
   * Page auth ciblée — détermine le namespace i18n
   * `auth.<page>.metadata.{title,description}`.
   */
  page: AuthMetadataPage;

  /**
   * Organisation cible (uniquement pour les pages org-scoped :
   * `/login/<slug>`, `/register/<slug>`).
   *
   * Effets :
   *   - **`title`** — devient `<displayName> — <pageTitle> — <siteName>` ;
   *   - **`openGraph.title`** — reprend le titre complet ;
   *   - **`openGraph.images`** — utilise `logoUrl` si présent.
   *
   * ⚠️ **`null` / `undefined`** — comportement identique à une page
   *    générique (pas de préfixe org, pas d'image OG).
   */
  organization?: PublicOrganizationLookup | null;

  /**
   * Override du `<title>` final. Rarement utilisé — cas typiques :
   *   - préfixer par un état (`'Erreur — Connexion — GUC'`) ;
   *   - suffixer par une version (`'GUC v2'`).
   *
   * ⚠️ **`undefined` (défaut)** — le helper construit le titre
   *    standard `<pageTitle> — <siteName>` (ou `<orgName> — <pageTitle> — <siteName>`).
   */
  titleOverride?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPER PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Génère la `Metadata` Next.js pour une page auth.
 *
 * @param options - `{ locale, page, organization?, titleOverride? }`.
 * @returns `Metadata` prêt à être retourné par `generateMetadata()`.
 *
 * @example Page auth générique (`/login`)
 *   ```tsx
 *   export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
 *     const { locale } = await params;
 *     return generateAuthMetadata({
 *       locale: locale as Locale,
 *       page: 'login',
 *     });
 *   }
 *   // → title: "Connexion — GUC"
 *   ```
 *
 * @example Page auth org-scoped (`/login/acme-enterprise`)
 *   ```tsx
 *   export async function generateMetadata({ params, searchParams }): Promise<Metadata> {
 *     const { locale, slug } = await params;
 *     const organization = await getOrganizationLookup(slug, locale as Locale);
 *     return generateAuthMetadata({
 *       locale: locale as Locale,
 *       page: 'login',
 *       organization,
 *     });
 *   }
 *   // → title: "Acme Enterprise — Connexion — GUC"
 *   ```
 */
export async function generateAuthMetadata({
  locale,
  page,
  organization,
  titleOverride,
}: GenerateAuthMetadataOptions): Promise<Metadata> {
  // ── Traductions — page-specific + siteName ────────────────────────
  const [t, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: `auth.${page}.metadata` }),
    getTranslations({ locale, namespace: 'common' }),
  ]);

  const siteName = tCommon('appName'); // "GUC"
  const pageTitle = t('title');
  const description = t('description');

  // ── Composition du titre ──────────────────────────────────────────
  //
  // ⚠️ **Ordre** — org d'abord (si présente), page ensuite, site
  //    en dernier. Plus lisible en SERP qu'un préfixe site.
  //    « Acme Enterprise — Connexion — GUC » > « GUC — Connexion — Acme Enterprise ».
  const baseTitle = organization ? `${organization.displayName} — ${pageTitle}` : pageTitle;
  const finalTitle = titleOverride ?? `${baseTitle} — ${siteName}`;

  // ── Images OpenGraph ──────────────────────────────────────────────
  //
  // ⚠️ **`organization.logoUrl` si présent** — un partage de lien
  //    org-scoped affiche le logo de l'org (au lieu d'une image
  //    générique). Si absent, pas d'image (Twitter/OG utilisent le
  //    fallback natif de la plateforme).
  const ogImages: NonNullable<NonNullable<Metadata['openGraph']>['images']> = organization?.logoUrl
    ? [{ url: organization.logoUrl, alt: organization.displayName }]
    : [];

  // ── Metadata finale ───────────────────────────────────────────────
  //
  // ⚠️ **`robots: { index: false, follow: false }`** — les pages
  //    auth ne doivent JAMAIS être indexées (formulaires vides,
  //    aucun contenu SEO, confusion SERP).
  //
  // ⚠️ **`type: 'website'`** — pas de `article` ni `profile`. Un
  //    formulaire de login est une page statique de site.
  return {
    title: finalTitle,
    description,
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: {
        index: false,
        follow: false,
        noimageindex: true,
      },
    },
    openGraph: {
      title: finalTitle,
      description,
      type: 'website',
      siteName,
      locale,
      ...(ogImages.length > 0 ? { images: ogImages } : {}),
    },
    twitter: {
      card: ogImages.length > 0 ? 'summary_large_image' : 'summary',
      title: finalTitle,
      description,
      ...(ogImages.length > 0
        ? {
            images: ogImages.map((image) =>
              typeof image === 'string' || image instanceof URL
                ? image.toString()
                : image.url.toString(),
            ),
          }
        : {}),
    },
  };
}

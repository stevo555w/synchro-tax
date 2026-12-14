/**
 * Rôle : **Source de vérité frontend pour les consentements RGPD**
 * — types canoniques, versions courantes des documents, métadonnées
 * de rendu (clé i18n + URL du document + libellé FR).
 *
 * ⚠️ **Sync obligatoire avec le backend** — `CONSENT_TYPES` et
 *    `CURRENT_CONSENT_VERSIONS` doivent matcher exactement
 *    `apps/api/src/modules/auth/constants/consents.ts`
 *    (`CONSENT_TYPES` + `CURRENT_DOCUMENT_VERSIONS`). Un désync
 *    provoque un 422 `auth.consent_outdated` (version obsolète) ou
 *    `auth.consent_required` (type inconnu), immédiatement visible
 *    en QA.
 *
 * ⚠️ **Pas d'endpoint dynamique en V1** — pas de
 *    `/v1/config/consents` pour l'instant. Quand le backend publie
 *    une nouvelle version d'un document (ex. CGU `1.0` → `1.1`),
 *    mettre à jour `CURRENT_CONSENT_VERSIONS` ici ET redéployer.
 *    Évolution future : fetch au boot dans un layout `(auth)` +
 *    injection via React Context.
 *
 * ⚠️ **2 consentements OBLIGATOIRES, DISTINCTS** — le backend
 *    `RegisterSchema` exige `acceptedConsents.length === 2` (Zod
 *    `.min(2).max(2)`) et 2 types distincts. `CONSENT_ORDER`
 *    contient les 2 dans un ordre stable. Toute nouvelle entrée
 *    dans `CONSENT_TYPES` casse ce contrat — alerte immédiate.
 *
 * ⚠️ **`documentHref` — pages statiques** — `/[locale]/legal/terms`
 *    et `/[locale]/legal/privacy` (à générer dans une étape
 *    séparée). Tant que les pages n'existent pas, le lien tombe
 *    sur un 404 local — acceptable en dev, à corriger avant prod.
 *
 * Dépend de : aucune (constantes pures, tree-shakables).
 *
 * Utilisé par :
 *   - `components/auth/register-form.tsx` (rendu des checkboxes)
 *   - `features/auth/flows/register-flow.tsx` (transformation
 *     `RegisterFormValues.acceptedConsents` → body contrat)
 *
 * Migrations d'origine :
 *   - `0002_identity` (`user_consents`, `verification_challenges`)
 *   - `0003_organizations_access` (seed consentements)
 */

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Types de consentement RGPD — 2 obligatoires à l'inscription.
 *
 * ⚠️ **Union stricte** — refusée au compile-time si faute de frappe
 *    (`'terms'` au lieu de `'terms_of_use'`). Le backend rejette
 *    avec 422 `auth.consent_required` un type inconnu.
 */
export const CONSENT_TYPES = ['terms_of_use', 'personal_data_processing'] as const;

/** Union type dérivée de la constante ci-dessus. */
export type ConsentType = (typeof CONSENT_TYPES)[number];

/**
 * Métadonnées de rendu par type de consentement — clé i18n + URL
 * du document + libellé de repli.
 *
 * ⚠️ **`labelFallback` — repli FR** — utilisé si la clé i18n n'est
 *    pas trouvée dans le catalogue (dev, preview). En prod le
 *    catalogue est complet, ce fallback est mort.
 */
export interface ConsentMetadata {
  /** Clé i18n du label complet (« J'accepte les CGU »). */
  labelKey: string;
  /** Repli FR du label (dev/preview si i18n indisponible). */
  labelFallback: string;
  /** URL du document (page statique `/[locale]/legal/...`). */
  documentHref: string;
  /** Clé i18n du lien « Lire le document ». */
  documentLinkKey: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Versions courantes des documents — à envoyer dans le body register.
 *
 * ⚠️ **Ne PAS omettre** — le backend refuse un body sans
 *    `acceptedConsents` (422) ou avec un `documentVersion` obsolète
 *    (422 `auth.consent_outdated`).
 */
export const CURRENT_CONSENT_VERSIONS: Record<ConsentType, string> = {
  terms_of_use: '1.0',
  personal_data_processing: '1.0',
};

/**
 * Métadonnées de rendu par type — clés i18n + URL du document.
 */
export const CONSENT_METADATA: Record<ConsentType, ConsentMetadata> = {
  terms_of_use: {
    labelKey: 'consents.terms',
    labelFallback: "J'accepte les Conditions Générales d'Utilisation",
    documentHref: '/legal/terms',
    documentLinkKey: 'consents.readDocument',
  },
  personal_data_processing: {
    labelKey: 'consents.privacy',
    labelFallback: "J'accepte la Politique de Traitement des Données Personnelles",
    documentHref: '/legal/privacy',
    documentLinkKey: 'consents.readDocument',
  },
};

/**
 * Ordre de rendu des consentements — `[terms_of_use, privacy]`.
 *
 * ⚠️ **Ordre fixe** — la mémoire musculaire de l'utilisateur
 *    s'attend à CGU puis Confidentialité. Un tri dynamique
 *    casserait l'UX et rendrait les tests E2E flaky.
 */
export const CONSENT_ORDER: ConsentType[] = ['terms_of_use', 'personal_data_processing'];

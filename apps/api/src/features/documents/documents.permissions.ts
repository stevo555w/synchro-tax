/**
 * Rôle : source unique des permissions organisationnelles du module
 * `documents`, alignée sur `database/seeds/reference/001_reference_data.sql`.
 *
 * Les gardes Nest évaluent les permissions effectives après vérification de
 * la session et de l'appartenance à l'organisation. Ce catalogue ne remplace
 * ni `PermissionsGuard` ni les policies RLS; il évite les chaînes d'accès
 * dupliquées et incohérentes dans les contrôleurs.
 *
 * Matrice des responsabilités :
 *
 * | Permission | Ressources lues/modifiées |
 * |------------|---------------------------|
 * | `documents.read` | Métadonnées actives, liens, preuves TSA, URL de téléchargement et extraction OCR d'un document sain. |
 * | `documents.write` | Upload, suppression logique, rattachement/détachement et demande d'horodatage. |
 *
 * Les callbacks du service d'intelligence documentaire ne sont pas des
 * opérations utilisateur et ne doivent pas recevoir une permission RBAC :
 * ils utilisent un contrôleur interne protégé par signature HMAC.
 *
 * Dépend de :
 *   - `database/seeds/reference/001_reference_data.sql` pour les codes;
 *   - `PermissionsGuard` et `@RequirePermission` pour l'application HTTP.
 *
 * Ressources DB touchées indirectement : `permissions`,
 * `role_permissions`, `access_grants` et `v_user_effective_permissions`.
 *
 * Migrations d'origine : `0003_organizations_access`; seed de référence.
 *
 * @module features/documents/documents.permissions
 */

/**
 * Permissions nécessaires aux opérations interactives de la feature.
 *
 * @property DOCUMENTS_READ Lecture des métadonnées et opérations de
 *   consultation sécurisées.
 * @property DOCUMENTS_WRITE Mutations de pièces et de leurs rattachements.
 */
export const DOCUMENTS_PERMISSIONS = {
  /** Lire les documents, les liens, l'horodatage et les résultats OCR. */
  DOCUMENTS_READ: 'documents.read',
  /** Importer, supprimer logiquement, rattacher et horodater des documents. */
  DOCUMENTS_WRITE: 'documents.write',
} as const;

/** Union des codes de permission exposés par le module Documents. */
export type DocumentsPermission =
  (typeof DOCUMENTS_PERMISSIONS)[keyof typeof DOCUMENTS_PERMISSIONS];

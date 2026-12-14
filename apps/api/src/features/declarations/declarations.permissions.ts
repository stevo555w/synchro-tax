/**
 * Rôle : Catalogue des permissions de declarations. Les codes DOIVENT exister dans database/seeds/reference/001_reference_data.sql. Ne jamais créer une permission ad hoc hors seed — ajouter la migration de seed correspondante.
 *
 * Ressources DB touchées : permissions, role_permissions
 *
 * À implémenter :
 *   - export const DECLARATIONS_PERMISSIONS = { READ: ..., WRITE: ... } as const
 *
 * À respecter :
 *   - Ne jamais créer une permission ad hoc hors seed.
 *
 * Migrations d'origine : 0003_organizations_access
 */
/** Catalogue des permissions de la feature declarations. */
export const DECLARATIONS_PERMISSIONS = {
  READ: 'declarations.read',
  PREPARE: 'declarations.prepare',
  APPROVE: 'declarations.approve',
  SUBMIT: 'declarations.submit',
} as const;

export type DeclarationsPermission =
  (typeof DECLARATIONS_PERMISSIONS)[keyof typeof DECLARATIONS_PERMISSIONS];

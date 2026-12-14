/**
 * Rôle : Catalogue des permissions de invoicing. Les codes DOIVENT exister dans database/seeds/reference/001_reference_data.sql. Ne jamais créer une permission ad hoc hors seed — ajouter la migration de seed correspondante.
 *
 * Ressources DB touchées : permissions, role_permissions
 *
 * À implémenter :
 *   - export const INVOICING_PERMISSIONS = { READ: ..., WRITE: ... } as const
 *
 * À respecter :
 *   - Ne jamais créer une permission ad hoc hors seed.
 *
 * Migrations d'origine : 0003_organizations_access
 */
/** Catalogue des permissions de la feature invoicing. */
export const INVOICING_PERMISSIONS = {
  READ: 'invoices.read',
  WRITE: 'invoices.write',
  ISSUE: 'invoices.issue',
} as const;

export type InvoicingPermission =
  (typeof INVOICING_PERMISSIONS)[keyof typeof INVOICING_PERMISSIONS];

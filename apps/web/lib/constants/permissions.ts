/**
 * Rôle : catalogue typé des codes de permission reconnus par le frontend.
 *
 * **Source de vérité** — ces codes reflètent les permissions seedées en
 * base. Ne jamais renommer un code sans migration, car les rôles existants
 * le référencent dans `role_permissions`.
 *
 * Les descriptions et les métadonnées des permissions proviennent désormais
 * de l’API d’accès, qui est la source à jour. Ce module conserve uniquement
 * les exports employés par l’autorisation UI et la validation des réponses.
 *
 * Dépend de : aucune dépendance runtime.
 *
 * Utilisé par :
 * - `lib/auth/permissions.ts` et `lib/auth/session.ts` pour valider les codes;
 * - `components/common/permission-gate.tsx` pour le type `PermissionCode`;
 * - `components/layout/app-sidebar.tsx` pour typer les permissions des liens;
 * - les layouts d’administration pour typer les permissions de plateforme.
 */

/**
 * Catalogue des codes de permission atomiques, miroir du seed de la base.
 *
 * Les clés sont des noms lisibles utilisés dans le code; les valeurs sont les
 * codes persistés côté API. Ajouter ici tout nouveau code de permission.
 */
export const PERMISSION = {
  // Organisation
  ORGANIZATION_READ: 'organization.read',
  ORGANIZATION_UPDATE: 'organization.update',

  // Membres et accès
  MEMBERS_READ: 'members.read',
  MEMBERS_MANAGE: 'members.manage',

  // Comptabilité
  ACCOUNTING_READ: 'accounting.read',
  ACCOUNTING_WRITE: 'accounting.write',
  ACCOUNTING_VALIDATE: 'accounting.validate',
  ACCOUNTING_CORRECT: 'accounting.correct',
  ACCOUNTING_CLOSE_PERIOD: 'accounting.close_period',

  // Tiers
  PARTIES_READ: 'parties.read',
  PARTIES_WRITE: 'parties.write',

  // Documents
  DOCUMENTS_READ: 'documents.read',
  DOCUMENTS_WRITE: 'documents.write',

  // Facturation
  INVOICES_READ: 'invoices.read',
  INVOICES_WRITE: 'invoices.write',
  INVOICES_ISSUE: 'invoices.issue',

  // Fiscalité
  TAX_READ: 'tax.read',
  TAX_CALCULATE: 'tax.calculate',

  // Déclarations
  DECLARATIONS_READ: 'declarations.read',
  DECLARATIONS_PREPARE: 'declarations.prepare',
  DECLARATIONS_APPROVE: 'declarations.approve',
  DECLARATIONS_SUBMIT: 'declarations.submit',

  // Paiements
  PAYMENTS_READ: 'payments.read',
  PAYMENTS_INITIATE: 'payments.initiate',

  // Audit
  AUDIT_READ: 'audit.read',

  // Intégrations
  INTEGRATIONS_MANAGE: 'integrations.manage',

  // Paie
  PAYROLL_READ: 'payroll.read',
  PAYROLL_WRITE: 'payroll.write',

  // Marketplace
  MARKETPLACE_READ: 'marketplace.read',
  MARKETPLACE_WRITE: 'marketplace.write',
  MARKETPLACE_PUBLISH: 'marketplace.publish',

  // Plateforme
  PLATFORM_MANAGE_USERS: 'platform.manage_users',
  PLATFORM_MANAGE_REFERENCES: 'platform.manage_references',
  PLATFORM_VALIDATE_RULES: 'platform.validate_rules',
  PLATFORM_HANDLE_SUPPORT: 'platform.handle_support',
  PLATFORM_READ_AUDIT: 'platform.read_audit',
  PLATFORM_MANAGE_ANOMALIES: 'platform.manage_anomalies',
  PLATFORM_MANAGE_INTEGRATIONS: 'platform.manage_integrations',
  PLATFORM_REVIEW_APPS: 'platform.review_apps',
  PLATFORM_MANAGE_MARKETPLACE: 'platform.manage_marketplace',
} as const;

/**
 * Union des codes connus (`'organization.read' | 'members.read' | …`).
 *
 * À utiliser au lieu de `string` pour typer les contrôles de permission,
 * les réponses validées et les items de navigation.
 */
export type PermissionCode = (typeof PERMISSION)[keyof typeof PERMISSION];

const ORGANIZATION_PERMISSIONS = [
  PERMISSION.ORGANIZATION_READ,
  PERMISSION.ORGANIZATION_UPDATE,
  PERMISSION.MEMBERS_READ,
  PERMISSION.MEMBERS_MANAGE,
  PERMISSION.ACCOUNTING_READ,
  PERMISSION.ACCOUNTING_WRITE,
  PERMISSION.ACCOUNTING_VALIDATE,
  PERMISSION.ACCOUNTING_CORRECT,
  PERMISSION.ACCOUNTING_CLOSE_PERIOD,
  PERMISSION.PARTIES_READ,
  PERMISSION.PARTIES_WRITE,
  PERMISSION.DOCUMENTS_READ,
  PERMISSION.DOCUMENTS_WRITE,
  PERMISSION.INVOICES_READ,
  PERMISSION.INVOICES_WRITE,
  PERMISSION.INVOICES_ISSUE,
  PERMISSION.TAX_READ,
  PERMISSION.TAX_CALCULATE,
  PERMISSION.DECLARATIONS_READ,
  PERMISSION.DECLARATIONS_PREPARE,
  PERMISSION.DECLARATIONS_APPROVE,
  PERMISSION.DECLARATIONS_SUBMIT,
  PERMISSION.PAYMENTS_READ,
  PERMISSION.PAYMENTS_INITIATE,
  PERMISSION.AUDIT_READ,
  PERMISSION.INTEGRATIONS_MANAGE,
  PERMISSION.PAYROLL_READ,
  PERMISSION.PAYROLL_WRITE,
  PERMISSION.MARKETPLACE_READ,
  PERMISSION.MARKETPLACE_WRITE,
  PERMISSION.MARKETPLACE_PUBLISH,
] as const satisfies readonly PermissionCode[];

const PLATFORM_PERMISSIONS = [
  PERMISSION.PLATFORM_MANAGE_USERS,
  PERMISSION.PLATFORM_MANAGE_REFERENCES,
  PERMISSION.PLATFORM_VALIDATE_RULES,
  PERMISSION.PLATFORM_HANDLE_SUPPORT,
  PERMISSION.PLATFORM_READ_AUDIT,
  PERMISSION.PLATFORM_MANAGE_ANOMALIES,
  PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
  PERMISSION.PLATFORM_REVIEW_APPS,
  PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
] as const satisfies readonly PermissionCode[];

/**
 * Vérifie qu’une valeur retournée par l’API appartient au catalogue connu.
 *
 * Ce garde valide uniquement le code, pas les droits de l’utilisateur.
 * L’autorisation effective est contrôlée par `hasPermission` et les guards
 * backend.
 *
 * @param value Valeur non typée à vérifier.
 * @returns `true` si la valeur est un code connu, avec réduction vers son union.
 */
export function isPermission(value: string): value is PermissionCode {
  return (
    (ORGANIZATION_PERMISSIONS as readonly string[]).includes(value) ||
    (PLATFORM_PERMISSIONS as readonly string[]).includes(value)
  );
}

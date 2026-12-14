/**
 * Rôle : Catalogue historique des permissions de integrations.
 *
 * Attention : les valeurs actuelles `integrations.read` et `integrations.write` doivent être
 * réconciliées avec les permissions effectivement seedées avant activation des contrôleurs.
 * Le seed fournit `integrations.manage` pour l’organisation et `platform.manage_integrations`
 * pour l’administration plateforme. Ne pas enregistrer les contrôleurs tant que décorateurs,
 * guards et seeds ne sont pas alignés; voir `features/integrations/README.md`.
 *
 * Ressources DB touchées : permissions, role_permissions
 *
 * La modification des constantes et du seed est volontairement différée; ne pas créer de
 * permission ad hoc. Migration de référence : 0003_organizations_access.
 */
/** Catalogue des permissions de la feature integrations. */
export const INTEGRATIONS_PERMISSIONS = {
  READ: 'integrations.read',
  WRITE: 'integrations.write',
} as const;

export type IntegrationsPermission =
  (typeof INTEGRATIONS_PERMISSIONS)[keyof typeof INTEGRATIONS_PERMISSIONS];

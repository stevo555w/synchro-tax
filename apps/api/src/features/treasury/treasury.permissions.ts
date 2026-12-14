/**
 * Catalogue canonique des permissions organisationnelles consommées par
 * Treasury.
 *
 * Les valeurs sont des codes déjà seedés par Accounting et vérifiés par
 * `PermissionsGuard`. Treasury ne crée pas de codes `treasury.*` dédiés et
 * ne modifie pas les permissions persistées.
 *
 * | Constante | Code en base | Portée | Usage |
 * | --- | --- | --- | --- |
 * | `READ` | `accounting.read` | Organisation | Consultation des comptes, soldes, mouvements et lots. |
 * | `WRITE` | `accounting.write` | Organisation | Saisie et transitions de ressources Treasury. |
 *
 * La présence d'un code dans ce catalogue ne remplace ni
 * `SessionGuard`/`OrganizationGuard`, ni l'attribution effective du droit à
 * l'utilisateur.
 *
 * Source de vérité : `database/seeds/reference/001_reference_data.sql`.
 * Dépendance d'exécution : décorateur `RequirePermission` et
 * `PermissionsGuard`.
 * Ressources DB touchées directement : aucune; le guard consulte les
 * permissions résolues pour l'utilisateur.
 */
export const TREASURY_PERMISSIONS = {
  /**
   * Autorise la lecture des comptes, soldes, mouvements, rapprochements et
   * lots/lignes d'import de l'organisation sélectionnée.
   */
  READ: 'accounting.read',
  /**
   * Autorise les opérations d'écriture Treasury explicitement exposées par
   * les contrôleurs, sous réserve des règles de chaque workflow.
   */
  WRITE: 'accounting.write',
} as const;

/**
 * Union des valeurs de permission consommées par les contrôleurs Treasury.
 *
 * Le type est dérivé de l'objet constant afin d'éviter une seconde liste
 * susceptible de diverger des codes réellement utilisés.
 */
export type TreasuryPermission =
  (typeof TREASURY_PERMISSIONS)[keyof typeof TREASURY_PERMISSIONS];

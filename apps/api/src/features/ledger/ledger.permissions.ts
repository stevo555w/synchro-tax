/**
 * Catalogue canonique des permissions consommées par la feature Ledger.
 *
 * Les valeurs sont des codes déjà déclarés dans
 * `database/seeds/reference/001_reference_data.sql`. Ce fichier ne crée
 * aucune permission : il centralise les chaînes utilisées par
 * `@RequirePermission(...)` afin d'éviter les divergences entre contrôleurs.
 *
 * Portée et règles d'application :
 *
 * | Code constant             | Code en base                | Portée       | Usage Ledger |
 * |---------------------------|-----------------------------|--------------|--------------|
 * | `ACCOUNTING_READ`         | `accounting.read`           | organisation | Consultation des plans, comptes, correspondances, journaux, écritures et balance. |
 * | `ACCOUNTING_WRITE`        | `accounting.write`          | organisation | Sélection initiale d'un plan et mutations des ressources organisationnelles. |
 * | `ACCOUNTING_VALIDATE`     | `accounting.validate`       | organisation | Comptabilisation et extourne d'une écriture. |
 * | `PLATFORM_MANAGE_REFERENCES` | `platform.manage_references` | plateforme | Administration des plans et comptes comptables globaux. |
 *
 * Les contrôleurs organisationnels s'appuient également sur les guards
 * globaux de session, d'organisation et de permissions. Ils ne reçoivent
 * pas `organizationId` dans leur URL : la portée vient du contexte de
 * requête authentifié. Les contrôleurs plateforme ajoutent
 * `PlatformRoleGuard`; la permission plateforme ne remplace pas ce guard.
 *
 * Toute nouvelle permission exige d'abord une définition correspondante
 * dans le seed de référence et l'attribution aux rôles concernés. Ne pas
 * inventer de code local à Ledger.
 *
 * Les contrôleurs des plans, comptes, correspondances de catégories,
 * journaux, écritures et lignes importent ces constantes plutôt que de
 * répéter les chaînes. La plateforme n'utilise pas `ACCOUNTING_WRITE` :
 * l'administration des référentiels exige `PLATFORM_MANAGE_REFERENCES` et
 * `PlatformRoleGuard`.
 *
 * Dépend de :
 *   - `database/seeds/reference/001_reference_data.sql` (source de vérité).
 *   - `RequirePermission` et `PermissionsGuard` (application HTTP).
 *
 * Ressources DB touchées directement : aucune. La table `permissions` et la
 * vue `v_user_effective_permissions` sont consultées par le guard global.
 *
 * L'objet `as const` garde chaque valeur littérale et permet de dériver
 * `LedgerPermission` sans recopier la liste des codes.
 *
 * Les contrôleurs des plans, comptes, correspondances de catégories,
 * journaux, écritures et lignes importent ces constantes plutôt que de
 * répéter les chaînes. La plateforme n'utilise pas `ACCOUNTING_WRITE` :
 * l'administration des référentiels exige `PLATFORM_MANAGE_REFERENCES` et
 * `PlatformRoleGuard`.
 */
export const LEDGER_PERMISSIONS = {
  /**
   * Accès en lecture aux ressources comptables de l'organisation courante.
   *
   * Utilisée pour les listes et détails de plans compatibles, comptes,
   * correspondances de catégories, journaux, écritures, lignes et balance.
   *
   * @see `database/seeds/reference/001_reference_data.sql`
   */
  ACCOUNTING_READ: 'accounting.read',

  /**
   * Accès en écriture aux opérations comptables de l'organisation courante.
   *
   * Dans Ledger, autorise notamment la sélection initiale d'un plan.
   * Les mutations du plan de référence global restent protégées par la
   * permission plateforme distincte.
   *
   * @see `database/seeds/reference/001_reference_data.sql`
   */
  ACCOUNTING_WRITE: 'accounting.write',

  /**
   * Autorisation de comptabiliser ou d'extourner une écriture.
   *
   * Cette permission est distincte de `ACCOUNTING_WRITE`, car ces
   * transitions rendent l'écriture comptable immuable ou produisent une
   * écriture de contrepassation.
   *
   * @see `database/seeds/reference/001_reference_data.sql`
   */
  ACCOUNTING_VALIDATE: 'accounting.validate',

  /**
   * Autorisation plateforme de gérer les référentiels non fiscaux.
   *
   * Ledger l'utilise pour administrer les plans comptables globaux et leurs
   * comptes. Elle doit être combinée à `PlatformRoleGuard` sur les
   * contrôleurs plateforme.
   *
   * @see `database/seeds/reference/001_reference_data.sql`
   */
  PLATFORM_MANAGE_REFERENCES: 'platform.manage_references',
} as const;

/**
 * Union des codes de permission Ledger disponibles aux décorateurs et
 * métadonnées des contrôleurs.
 *
 * Ce type permet de contrôler les références au catalogue à la compilation;
 * il ne remplace ni les guards d'exécution ni les autorisations attribuées en
 * base.
 *
 * @example
 * ```ts
 * @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
 * ```
 */
export type LedgerPermission =
  (typeof LEDGER_PERMISSIONS)[keyof typeof LEDGER_PERMISSIONS];

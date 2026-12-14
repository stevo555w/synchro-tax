/**
 * Catalogue des permissions requises par toutes les ressources HTTP de Tax.
 *
 * Les codes de ce fichier ne créent aucune permission. Leur source de vérité
 * reste `database/seeds/reference/001_reference_data.sql` :
 *
 * | Code | Portée | Usage dans Tax |
 * | --- | --- | --- |
 * | `tax.read` | organisation | Lectures des types, régimes, affectations, obligations, calculs et justificatifs. |
 * | `tax.calculate` | organisation | Création d’un instantané de calcul fiscal. |
 * | `platform.validate_rules` | plateforme | Administration/validation des catalogues, règles, tests et vue globale des obligations. |
 * | `organization.update` | organisation | Déclaration d’une nouvelle affectation de régime par l’organisation. |
 *
 * Les règles de validation du catalogue global exigent cumulativement un
 * rôle plateforme actif (`PlatformRoleGuard`) et `platform.validate_rules`.
 * Cette permission plateforme demeure distincte de `tax.calculate` :
 * valider les règles de référence n’autorise pas à calculer au nom d’un
 * tenant. Les routes tenant dérivent leur organisation du `RequestContext`;
 * leurs permissions sont évaluées par `PermissionsGuard` sur le périmètre
 * de la session active.
 *
 * `organization.update` est réutilisée depuis le catalogue canonique de la
 * feature Organizations; Tax ne la redéfinit pas. Il s’agit du droit existant
 * de modifier la configuration de l’organisation, utilisé ici uniquement
 * pour déclarer une affectation de régime.
 *
 * Correspondance contrôleurs / droits :
 * - `obligation-types`, `regimes`, `regime-assignments` (GET), `obligations`,
 *   `calculations` (GET) et `calculation-entries` : `tax.read`;
 * - `calculations` (POST) : `tax.calculate`;
 * - `regime-assignments` (POST) : `organization.update`;
 * - contrôleurs `platform` des types, régimes, jeux de règles, règles,
 *   scénarios de test et obligations : `platform.validate_rules` ainsi que
 *   le rôle plateforme.
 *
 * Les UseCases ne remplacent pas ces contrôles HTTP. Ils appliquent les
 * invariants métier et RLS après autorisation; ils ne reçoivent pas de
 * permissions ad hoc ni de code de permission fourni par le client.
 *
 * Ressources DB lues indirectement par les gardes : `permissions`,
 * `role_permissions`, `access_grants` et `v_user_effective_permissions`.
 *
 * @see database/seeds/reference/001_reference_data.sql
 * @see ../organizations/organizations.permissions.ts
 * @see ../../common/decorators/require-permission.decorator.ts
 */
import { ORGANIZATIONS_PERMISSIONS } from '../organizations/organizations.permissions';

/** Permissions fiscales organisationnelles définies et seedées par Tax. */
export const TAX_PERMISSIONS = {
  /** Lecture des référentiels et ressources fiscales du tenant actif. */
  READ: 'tax.read',
  /** Déclenchement d’un calcul fiscal dans le tenant actif. */
  CALCULATE: 'tax.calculate',
} as const;

/** Permission plateforme seedée, nécessaire aux validations des règles Tax. */
export const TAX_PLATFORM_PERMISSIONS = {
  /** Administration des références et validation des versions de règles. */
  VALIDATE_RULES: 'platform.validate_rules',
} as const;

/** Permission organisationnelle externe réutilisée par l’affectation fiscale. */
export const TAX_ORGANIZATION_PERMISSIONS = {
  /** Déclaration d’une modification de configuration fiscale du tenant. */
  UPDATE: ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE,
} as const;

/**
 * Catalogue exhaustif des codes consommés par les décorateurs des
 * contrôleurs Tax. Les clés externes sont explicitement nommées pour éviter
 * de laisser croire qu’elles sont propres au domaine fiscal.
 */
export const TAX_ROUTE_PERMISSIONS = {
  READ: TAX_PERMISSIONS.READ,
  CALCULATE: TAX_PERMISSIONS.CALCULATE,
  PLATFORM_VALIDATE_RULES: TAX_PLATFORM_PERMISSIONS.VALIDATE_RULES,
  ORGANIZATION_UPDATE: TAX_ORGANIZATION_PERMISSIONS.UPDATE,
} as const;

/** Union des permissions définies spécifiquement pour le domaine Tax. */
export type TaxPermission =
  (typeof TAX_PERMISSIONS)[keyof typeof TAX_PERMISSIONS];

/** Union des permissions plateforme Tax déjà définies dans le seed global. */
export type TaxPlatformPermission =
  (typeof TAX_PLATFORM_PERMISSIONS)[keyof typeof TAX_PLATFORM_PERMISSIONS];

/** Union des permissions effectivement consommées par les contrôleurs Tax. */
export type TaxRoutePermission =
  (typeof TAX_ROUTE_PERMISSIONS)[keyof typeof TAX_ROUTE_PERMISSIONS];

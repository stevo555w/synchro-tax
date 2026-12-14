/**
 * Rôle : Décorateur de route : déclare la permission requise. Lu par
 * PermissionsGuard via Reflector. Peut être posé au niveau classe
 * (permission par défaut) ou méthode (override — priorité méthode).
 *
 * Dépend de : rien (`@nestjs/common` uniquement)
 *
 * À respecter :
 *   - Le code de permission DOIT exister dans `permissions` (seed 0003).
 *     Format imposé par la CHECK : `^[a-z_]+\.[a-z_]+$`.
 *   - Le guard utilise `Reflector.getAllAndOverride` : méthode > classe.
 *   - Support d'une ou plusieurs permissions (toutes requises, mode ALL).
 *   - Aucune logique métier ici — décorateur = métadonnée uniquement.
 *   - Échoue au chargement du module si le format d'un code est invalide
 *     (fail-fast, pas d'erreur silencieuse en runtime).
 */

import { SetMetadata } from '@nestjs/common';

/**
 * Clé de métadonnée lue par `PermissionsGuard` via `Reflector`.
 *
 * Le préfixe `guc:` évite les collisions avec les métadonnées Nest
 * internes (`path`, `method`, `__guards__`, etc.).
 */
export const PERMISSION_METADATA_KEY = 'guc:required-permissions' as const;

/** Permission set where at least one code must be present. */
export const ANY_PERMISSION_METADATA_KEY =
  'guc:any-required-permissions' as const;

/**
 * Format imposé par la contrainte `permissions_code_check` en base
 * (`^[a-z_]+\.[a-z_]+$`). Un code hors format serait rejeté par Postgres
 * de toute façon, mais on échoue plus tôt (au chargement du module).
 */
const PERMISSION_CODE_REGEX = /^[a-z_]+\.[a-z_]+$/;

/**
 * Décorateur qui déclare une ou plusieurs permissions requises pour
 * accéder à une route ou à toutes les routes d'un contrôleur.
 *
 * Sémantique : **toutes** les permissions listées doivent être accordées
 * à l'utilisateur pour que `PermissionsGuard` laisse passer la requête.
 * `RequireAnyPermission` reste distinct afin de garder le mode ALL explicite.
 *
 * Emplacement :
 *   - Sur la classe → permission par défaut pour toutes les méthodes.
 *   - Sur la méthode → override la classe (via `getAllAndOverride`).
 *
 * @param codes Un ou plusieurs codes de permission (`<domain>.<action>`).
 * @returns Un décorateur Nest (méthode + classe).
 * @throws Error au chargement du module si un code est vide ou mal formé.
 *
 * @example
 * ```ts
 * // Une seule permission
 * @Get()
 * @RequirePermission('accounting.read')
 * list() {}
 *
 * // Plusieurs permissions (toutes requises)
 * @Post()
 * @RequirePermission('accounting.write', 'accounting.validate')
 * create() {}
 *
 * // Au niveau classe (défaut pour toutes les méthodes)
 * @Controller('invoices')
 * @RequirePermission('invoices.read')
 * export class InvoiceController {
 *   @Get() list() {}                                  // → invoices.read
 *   @Post() @RequirePermission('invoices.write') create() {} // → invoices.write (override)
 * }
 * ```
 */
export function RequirePermission(
  ...codes: string[]
): MethodDecorator & ClassDecorator {
  validatePermissionCodes('@RequirePermission', codes);
  return SetMetadata(PERMISSION_METADATA_KEY, codes);
}

/**
 * Requires at least one of the listed permissions. Keep this separate from
 * `RequirePermission` so the latter always retains its ALL semantics.
 */
export function RequireAnyPermission(
  ...codes: string[]
): MethodDecorator & ClassDecorator {
  validatePermissionCodes('@RequireAnyPermission', codes);
  return SetMetadata(ANY_PERMISSION_METADATA_KEY, codes);
}

function validatePermissionCodes(
  decoratorName: string,
  codes: readonly string[],
): void {
  if (codes.length === 0) {
    throw new Error(`${decoratorName} exige au moins un code de permission.`);
  }

  for (const code of codes) {
    if (typeof code !== 'string' || !PERMISSION_CODE_REGEX.test(code)) {
      throw new Error(
        `${decoratorName} : code de permission invalide "${String(code)}". ` +
          `Format attendu : <domain>.<action> (ex. "accounting.read"). ` +
          `Voir la contrainte permissions_code_check en base (migration 0003).`,
      );
    }
  }
}

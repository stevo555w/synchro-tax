// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

import { ChangeContactChannel } from '@/components/auth/change-contact-form';
import type { PlatformUsersControllerListQuery } from '@workspace/contracts';
import type { useTranslations } from 'next-intl';

/**
 * Masque une valeur de contact pour l'affichage.
 *
 * - email : `amina@example.cm` → `am***@example.cm` (2 premiers chars
 *   visibles, reste masqué).
 * - phone : `+237655000000` → `+237****0000` (4 premiers + 2 derniers
 *   visibles, milieu masqué).
 *
 * ⚠️ **Pourquoi masquer ?** — si l'utilisateur partage son écran
 *    (screenshare Zoom, Meet) ou si quelqu'un regarde par-dessus son
 *    épaule, la nouvelle adresse (qui est censée être SECRÈTE jusqu'à
 *    confirmation) ne doit pas fuiter. Cohérent avec les patterns
 *    bancaires (« Code envoyé à +237****0000 »).
 *
 * @internal
 */
export function maskContact(value: string, channel: ChangeContactChannel): string {
  if (channel === 'email') {
    const atIndex = value.indexOf('@');
    if (atIndex <= 0) return value;
    const local = value.slice(0, atIndex);
    const domain = value.slice(atIndex);
    if (local.length <= 2) return `${local[0] ?? ''}***${domain}`;
    return `${local.slice(0, 2)}***${domain}`;
  }
  // phone — garder les 4 premiers + 2 derniers
  if (value.length <= 6) return value;
  const prefix = value.slice(0, 4);
  const suffix = value.slice(-2);
  const middle = '*'.repeat(Math.max(value.length - 6, 3));
  return `${prefix}${middle}${suffix}`;
}

/**
 * Vérifie si une date ISO 8601 est dans le futur (ou invalide →
 * considère `false` pour ne pas bloquer le bouton).
 *
 * @internal
 */
export function isInFuture(iso: string | undefined): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return ts > Date.now();
}

/**
 * Resolves the display label for a role-filter badge.
 *
 * @param roleCode The active role-code filter.
 * @param translate Translation function for the users table namespace.
 * @returns A localized label for known platform roles, or the role code.
 */
export function roleLabel(
  roleCode: NonNullable<PlatformUsersControllerListQuery['roleCode']>,
  translate: ReturnType<typeof useTranslations<'auth.platformUsers.table'>>,
): string {
  switch (roleCode) {
    case 'platform_admin':
      return translate('roles.platform_admin');
    case 'rules_validator':
      return translate('roles.rules_validator');
    case 'support_agent':
      return translate('roles.support_agent');
    case 'none':
      return translate('roles.none');
    default:
      return roleCode;
  }
}

/**
 * Returns a visible API error message with a localized fallback for unknown errors.
 *
 * @param error Error value returned by the query.
 * @param fallback Localized generic load-error message.
 * @returns A useful message for the administrator.
 */
export function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

/**
 * Uses a search parameter only when it has a single string value.
 *
 * @param value A possibly repeated Next.js search parameter.
 * @returns The parameter value, or `undefined` when absent or repeated.
 */
export function readSingleParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Narrows a search parameter to one of the supported UI filter values.
 *
 * @param value Parameter value from the URL.
 * @param options Values accepted by the corresponding filter.
 * @returns `true` when the value belongs to the provided readonly options.
 */
export function isOneOf<const T extends readonly string[]>(
  value: string | undefined,
  options: T,
): value is T[number] {
  return value !== undefined && options.some((option) => option === value);
}

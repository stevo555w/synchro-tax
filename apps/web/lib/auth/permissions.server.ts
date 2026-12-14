import 'server-only';

import type { PermissionCode } from '@/lib/constants/permissions';

import { getOrgPermissions } from './session';

/**
 * Vérifie qu'une permission est accordée dans une organisation.
 * Les permissions sont chargées par organisation et mises en cache par requête.
 */
export async function hasOrgPermission(
  organizationId: string,
  code: PermissionCode,
  locale?: string,
): Promise<boolean> {
  const permissions = await getOrgPermissions(organizationId, locale);
  return permissions.has(code);
}

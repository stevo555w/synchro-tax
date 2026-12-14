/**
 * Registre des ressources d'organisation consultables depuis
 * l'administration plateforme.
 *
 * Une ressource n'est ajoutée ici que si elle dispose d'une page de lecture
 * plateforme et d'un endpoint protégé par une permission plateforme.
 */

import { Building03Icon, Shield01Icon } from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';

import { PERMISSION, type PermissionCode } from '@/lib/constants/permissions';

export const ORGANIZATION_RESOURCE_GROUPS = [
  {
    key: 'identity',
    section: 'organization',
    icon: Building03Icon,
    permission: PERMISSION.PLATFORM_MANAGE_USERS,
    resources: ['authorities', 'verifications', 'identifiers', 'fiscal-years'],
  },
  {
    key: 'access',
    section: 'organization',
    icon: Shield01Icon,
    permission: PERMISSION.PLATFORM_MANAGE_USERS,
    resources: ['memberships', 'invitations', 'roles', 'grants'],
  },
] as const satisfies ReadonlyArray<{
  key: string;
  section: string;
  icon: IconSvgElement;
  permission: PermissionCode;
  resources: readonly string[];
}>;

export type OrganizationResourceGroupKey = (typeof ORGANIZATION_RESOURCE_GROUPS)[number]['key'];
export type OrganizationResourceId =
  (typeof ORGANIZATION_RESOURCE_GROUPS)[number]['resources'][number];
export type OrganizationResourceSection = (typeof ORGANIZATION_RESOURCE_GROUPS)[number]['section'];

export const ORGANIZATION_RESOURCE_SECTIONS = [
  { key: 'organization', groups: ['identity', 'access'] },
] as const satisfies ReadonlyArray<{
  key: OrganizationResourceSection;
  groups: readonly OrganizationResourceGroupKey[];
}>;

/**
 * Construit l'URL de lecture plateforme d'une ressource d'organisation.
 */
export function organizationScopedResourceHref(
  organizationId: string,
  resourceId: OrganizationResourceId,
): string {
  const group = ORGANIZATION_RESOURCE_GROUPS.find((candidate) =>
    candidate.resources.some((resource) => resource === resourceId),
  );

  if (!group) {
    throw new Error(`Ressource d'organisation inconnue : ${resourceId}`);
  }

  return `/admin/organizations/${encodeURIComponent(organizationId)}/${resourceId}`;
}

export function findOrganizationResourceGroup(groupKey: OrganizationResourceGroupKey) {
  return ORGANIZATION_RESOURCE_GROUPS.find((group) => group.key === groupKey);
}

export function findOrganizationResource(resourceId: OrganizationResourceId) {
  return ORGANIZATION_RESOURCE_GROUPS.find((group) =>
    group.resources.some((resource) => resource === resourceId),
  );
}

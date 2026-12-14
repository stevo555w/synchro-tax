import type { MyOrganizationItemDto } from '@workspace/contracts';

/**
 * Information minimale suffisante pour construire une destination
 * d'organisation sans dépendre de l'écran appelant.
 */
export type OrganizationRouteTarget = Pick<MyOrganizationItemDto, 'id' | 'kind' | 'slug'>;

/**
 * Construit la route adaptée à l'appartenance de l'utilisateur :
 * `staff` → `/o/:id/dashboard`, `customer`/`supplier` → `/portal/:slug`.
 * Un slug absent conserve le fallback historique vers `/o/:id/dashboard`.
 */
export function organizationPath(organization: OrganizationRouteTarget): string {
  if (organization.kind === 'staff' || !organization.slug) {
    return `/o/${organization.id}/dashboard`;
  }
  return `/portal/${encodeURIComponent(organization.slug)}`;
}

/**
 * Construit la destination correspondant à l'organisation active d'une
 * session. Si plusieurs rôles correspondent à la même organisation,
 * l'espace staff est prioritaire car il dispose d'une route dédiée.
 */
export function currentOrganizationPath(
  organizations: readonly OrganizationRouteTarget[],
  currentOrganizationId: string | null | undefined,
): string | null {
  if (!currentOrganizationId) return null;

  const memberships = organizations.filter(({ id }) => id === currentOrganizationId);
  const organization = memberships.find(({ kind }) => kind === 'staff') ?? memberships[0];

  return organization ? organizationPath(organization) : null;
}

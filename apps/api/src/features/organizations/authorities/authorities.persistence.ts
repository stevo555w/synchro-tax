/**
 * Transaction-level writes shared by organization bootstrap and the
 * organization-authorities resource.
 */
import type { TenantQuery } from '../../../database/tenant-context';
import type { CreateOrganizationAuthorityDto } from './authorities.dto';

/**
 * Inserts one organization-authority link and its optional dependent
 * identifiers and regime periods using the caller's existing transaction.
 *
 * The database triggers and constraints validate authority-country,
 * identifier-scheme and regime-kind compatibility. Any failure aborts the
 * surrounding transaction, so the parent organization cannot be left with a
 * partially-created authority.
 *
 * @param query Transaction client already scoped to the owning organization.
 * @param organizationId Owner organization UUID.
 * @param userId Authenticated user who declared attached regimes.
 * @param input Validated authority link and nested resources.
 * @returns UUID of the inserted organization-authority link.
 */
export async function insertOrganizationAuthority(
  query: TenantQuery,
  organizationId: string,
  userId: string,
  input: CreateOrganizationAuthorityDto,
): Promise<string> {
  const { rows } = await query.query<{ id: string }>(
    `INSERT INTO organization_authorities
       (organization_id, authority_id, centre_id, is_primary, registered_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      organizationId,
      input.authorityId,
      input.centreId ?? null,
      input.isPrimary,
      input.registeredAt ?? null,
    ],
  );
  const organizationAuthorityId = rows[0]?.id;
  if (!organizationAuthorityId) {
    throw new Error(
      'organization_authorities: INSERT sans identifiant retourné',
    );
  }

  if (input.identifiers.length > 0) {
    await query.query(
      `INSERT INTO organization_identifiers
         (organization_authority_id, scheme_code, value, is_primary)
       SELECT $1, item."schemeCode", item.value, item."isPrimary"
         FROM jsonb_to_recordset($2::jsonb) AS item(
           "schemeCode" text,
           value text,
           "isPrimary" boolean
         )`,
      [organizationAuthorityId, JSON.stringify(input.identifiers)],
    );
  }

  if (input.regimes.length > 0) {
    const regimePeriods = input.regimes.map(({ regimeId, validDuring }) => ({
      regimeId,
      from: validDuring.from,
      to: validDuring.to,
    }));
    await query.query(
      `INSERT INTO organization_regime_assignments
         (organization_authority_id, regime_id, valid_during, source, assigned_by)
       SELECT $1,
              item."regimeId",
              daterange(item."from", item."to", '[)'),
              'declared_by_user',
              $3
         FROM jsonb_to_recordset($2::jsonb) AS item(
           "regimeId" uuid,
           "from" date,
           "to" date
         )`,
      [organizationAuthorityId, JSON.stringify(regimePeriods), userId],
    );
  }

  return organizationAuthorityId;
}

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

export interface PlatformTaxScopeAccessRow {
  assignedCountryCode: string | null;
  canValidateTax: boolean;
  roleCode: string;
}

@Injectable()
export class PlatformTaxScopeRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  async findAccessForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<PlatformTaxScopeAccessRow | null> {
    return this.queryOne<PlatformTaxScopeAccessRow>(
      ctx,
      `SELECT pra.tax_scope_country_code AS "assignedCountryCode",
              role.code AS "roleCode",
              EXISTS (
                SELECT 1
                  FROM role_permissions rp
                  JOIN permissions permission
                    ON permission.code = rp.permission_code
                 WHERE rp.role_id = pra.role_id
                   AND rp.permission_code = 'platform.validate_rules'
                   AND permission.scope_kind = 'platform'
              ) AS "canValidateTax"
         FROM platform_role_assignments pra
         JOIN roles role ON role.id = pra.role_id
        WHERE pra.user_id = $1
          AND pra.revoked_at IS NULL
        LIMIT 1`,
      [userId],
    );
  }

  async isEnabledCountry(
    ctx: TenantContext,
    countryCode: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ exists: boolean }>(
      ctx,
      `SELECT EXISTS (
         SELECT 1
           FROM countries
          WHERE code = $1
            AND is_enabled = true
       ) AS exists`,
      [countryCode],
    );
    return row?.exists === true;
  }

  async setCurrentCountry(
    ctx: TenantContext,
    userId: string,
    sessionId: string,
    countryCode: string | null,
  ): Promise<string | null | undefined> {
    const row = await this.queryOne<{ countryCode: string | null }>(
      ctx,
      `UPDATE user_sessions
          SET tax_country_code = $3
        WHERE id = $1
          AND user_id = $2
          AND revoked_at IS NULL
          AND expires_at > now()
       RETURNING tax_country_code AS "countryCode"`,
      [sessionId, userId, countryCode],
    );
    return row?.countryCode;
  }
}

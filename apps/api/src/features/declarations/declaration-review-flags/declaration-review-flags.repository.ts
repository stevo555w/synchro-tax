import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

export interface DeclarationReviewFlagsRow {
  id: string;
  organization_id: string;
  declaration_case_id: string;
  accounting_entry_id: string;
  reason: 'entry_corrected' | 'entry_cancelled';
  detected_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  resolved_by_declaration_id: string | null;
  note: string | null;
}

@Injectable()
export class DeclarationReviewFlagsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  findById(ctx: TenantContext, organizationId: string, id: string) {
    return this.queryOne<DeclarationReviewFlagsRow>(
      ctx,
      'SELECT * FROM declaration_review_flags WHERE organization_id = $1 AND id = $2',
      [organizationId, id],
    );
  }

  list(
    ctx: TenantContext,
    organizationId: string,
    caseId?: string,
    openOnly = false,
    limit = 50,
  ) {
    const params: unknown[] = [organizationId];
    const where = ['organization_id = $1'];
    if (caseId) {
      params.push(caseId);
      where.push(`declaration_case_id = $${params.length}`);
    }
    if (openOnly) where.push('resolved_at IS NULL');
    params.push(Math.min(Math.max(limit, 1), 200));
    return this.query<DeclarationReviewFlagsRow>(
      ctx,
      `SELECT * FROM declaration_review_flags WHERE ${where.join(' AND ')} ORDER BY detected_at DESC, id DESC LIMIT $${params.length}`,
      params,
    );
  }

  async resolve(
    ctx: TenantContext,
    organizationId: string,
    id: string,
    actorId: string,
    note?: string,
    declarationId?: string,
  ) {
    return this.withTenant(ctx, async (q) => {
      const found = await q.query<DeclarationReviewFlagsRow>(
        'SELECT * FROM declaration_review_flags WHERE organization_id = $1 AND id = $2 FOR UPDATE',
        [organizationId, id],
      );
      const flag = found.rows[0];
      if (!flag) throw new NotFoundException();
      if (flag.resolved_at)
        throw new ConflictException('Review flag is already resolved');
      const result = await q.query<DeclarationReviewFlagsRow>(
        `UPDATE declaration_review_flags SET resolved_at = now(), resolved_by = $1, resolved_by_declaration_id = $2, note = $3
         WHERE organization_id = $4 AND id = $5 RETURNING *`,
        [actorId, declarationId ?? null, note ?? null, organizationId, id],
      );
      await q.query(
        `INSERT INTO declaration_events (declaration_case_id, organization_id, event_type, actor_user_id, note)
         VALUES ($1, $2, 'review', $3, $4)`,
        [
          flag.declaration_case_id,
          organizationId,
          actorId,
          note ?? 'Review alert resolved',
        ],
      );
      return result.rows[0];
    });
  }
}

import { Injectable } from '@nestjs/common';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

export interface DeclarationEventsRow {
  id: string;
  declaration_case_id: string;
  organization_id: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  actor_user_id: string | null;
  actor_system: string | null;
  external_reference: string | null;
  request_summary: Record<string, unknown> | null;
  response_summary: Record<string, unknown> | null;
  note: string | null;
  idempotency_key: string | null;
  occurred_at: string;
}

@Injectable()
export class DeclarationEventsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  findById(ctx: TenantContext, organizationId: string, id: string) {
    return this.queryOne<DeclarationEventsRow>(
      ctx,
      'SELECT * FROM declaration_events WHERE organization_id = $1 AND id = $2',
      [organizationId, id],
    );
  }

  list(
    ctx: TenantContext,
    organizationId: string,
    caseId?: string,
    limit = 50,
  ) {
    const params: unknown[] = [organizationId];
    let filter = 'organization_id = $1';
    if (caseId) {
      params.push(caseId);
      filter += ` AND declaration_case_id = $${params.length}`;
    }
    params.push(Math.min(Math.max(limit, 1), 200));
    return this.query<DeclarationEventsRow>(
      ctx,
      `SELECT * FROM declaration_events WHERE ${filter} ORDER BY occurred_at DESC, id DESC LIMIT $${params.length}`,
      params,
    );
  }
}

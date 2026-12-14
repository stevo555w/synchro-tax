import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  encodeCursor,
  buildCursorClause,
  normalizeLimit,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  AmendDeclarationDto,
  CreateDeclarationCasesDto,
  ListDeclarationCasesQuery,
  UpdateDeclarationCasesDto,
} from './declaration-cases.dto';

export interface DeclarationCasesRow {
  id: string;
  organization_id: string;
  reference: string;
  obligation_id: string;
  calculation_id: string | null;
  status: string;
  is_sandbox: boolean;
  review_required: boolean;
  prepared_by: string | null;
  prepared_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  submission_mode: string | null;
  submission_idempotency_key: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  external_reference: string | null;
  external_confirmed_at: string | null;
  confirmation_source: string | null;
  rejection_reason: string | null;
  error_detail: string | null;
  kind: string;
  amends_declaration_id: string | null;
  amendment_reason: string | null;
  tax_authority_id: string | null;
  fiscal_year_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

@Injectable()
export class DeclarationCasesRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  async platformSnapshot(organizationId: string) {
    const [cases, events, flags] = await Promise.all([
      this.queryAsSystem<DeclarationCasesRow>(
        'SELECT * FROM declaration_cases WHERE organization_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100',
        [organizationId],
      ),
      this.queryAsSystem(
        `SELECT id, declaration_case_id, organization_id, event_type, from_status, to_status, actor_user_id, actor_system, external_reference, note, occurred_at
         FROM declaration_events WHERE organization_id = $1 ORDER BY occurred_at DESC, id DESC LIMIT 200`,
        [organizationId],
      ),
      this.queryAsSystem(
        `SELECT id, organization_id, declaration_case_id, accounting_entry_id, reason, detected_at, resolved_at, resolved_by, resolved_by_declaration_id, note
         FROM declaration_review_flags WHERE organization_id = $1 ORDER BY detected_at DESC, id DESC LIMIT 200`,
        [organizationId],
      ),
    ]);
    return { cases, events, flags };
  }

  async findById(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<DeclarationCasesRow | null> {
    return this.queryOne<DeclarationCasesRow>(
      ctx,
      'SELECT * FROM declaration_cases WHERE organization_id = $1 AND id = $2',
      [organizationId, id],
    );
  }

  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListDeclarationCasesQuery,
  ) {
    const limit = normalizeLimit(query.limit);
    const params: unknown[] = [organizationId];
    const where = ['organization_id = $1'];
    if (query.status) {
      params.push(query.status);
      where.push(`status = $${params.length}`);
    }
    const cursor = buildCursorClause(query.cursor, params.length + 1);
    if (cursor) {
      where.push(cursor.where);
      params.push(...cursor.params);
    }
    params.push(limit + 1);
    const rows = await this.query<DeclarationCasesRow>(
      ctx,
      `SELECT * FROM declaration_cases WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        hasMore && last
          ? encodeCursor({ createdAt: last.created_at, id: last.id })
          : null,
    };
  }

  async createDraft(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    dto: CreateDeclarationCasesDto,
  ): Promise<DeclarationCasesRow> {
    return this.queryOne<DeclarationCasesRow>(
      ctx,
      `INSERT INTO declaration_cases
        (organization_id, reference, obligation_id, calculation_id, fiscal_year_id, is_sandbox, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        organizationId,
        dto.reference,
        dto.obligation_id,
        dto.calculation_id ?? null,
        dto.fiscal_year_id ?? null,
        dto.is_sandbox,
        userId,
      ],
    ).then((row) => {
      if (!row) throw new Error('Declaration draft insert returned no row');
      return row;
    });
  }

  async createAmendment(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    sourceId: string,
    dto: AmendDeclarationDto,
  ) {
    return this.withTenant(ctx, async (q) => {
      const sourceResult = await q.query<DeclarationCasesRow>(
        `SELECT * FROM declaration_cases WHERE organization_id = $1 AND id = $2 AND status IN ('submitted', 'accepted') FOR UPDATE`,
        [organizationId, sourceId],
      );
      const source = sourceResult.rows[0];
      if (!source) throw new NotFoundException();
      const created = await q.query<DeclarationCasesRow>(
        `INSERT INTO declaration_cases
          (organization_id, reference, obligation_id, kind, amends_declaration_id, amendment_reason, fiscal_year_id, is_sandbox, created_by)
         VALUES ($1, $2, $3, 'amending', $4, $5, $6, $7, $8) RETURNING *`,
        [
          organizationId,
          dto.reference,
          source.obligation_id,
          source.id,
          dto.amendment_reason,
          dto.fiscal_year_id ?? source.fiscal_year_id,
          source.is_sandbox,
          userId,
        ],
      );
      return created.rows[0];
    });
  }

  async updateDraft(
    ctx: TenantContext,
    organizationId: string,
    id: string,
    dto: UpdateDeclarationCasesDto,
  ): Promise<DeclarationCasesRow | null> {
    const fields = Object.entries(dto).filter(
      ([, value]) => value !== undefined,
    );
    if (fields.length === 0) return this.findById(ctx, organizationId, id);
    const setters = fields.map(([key], index) => `${key} = $${index + 1}`);
    const values = fields.map(([, value]) => value);
    values.push(organizationId, id);
    return this.queryOne<DeclarationCasesRow>(
      ctx,
      `UPDATE declaration_cases SET ${setters.join(', ')} WHERE organization_id = $${values.length - 1} AND id = $${values.length} AND status = 'draft' RETURNING *`,
      values,
    );
  }

  async transition(
    ctx: TenantContext,
    organizationId: string,
    id: string,
    actorId: string,
    toStatus: string,
    updates: Record<string, unknown>,
    note?: string,
  ) {
    return this.withTenant(ctx, async (q) => {
      const current = await q.query<DeclarationCasesRow>(
        'SELECT * FROM declaration_cases WHERE organization_id = $1 AND id = $2 FOR UPDATE',
        [organizationId, id],
      );
      const row = current.rows[0];
      if (!row) throw new NotFoundException();
      const requestedIdempotencyKey = updates.submission_idempotency_key;
      if (
        row.status === toStatus &&
        typeof requestedIdempotencyKey === 'string' &&
        row.submission_idempotency_key === requestedIdempotencyKey
      )
        return row;
      const allowed = await q.query<{ allowed: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM state_transitions WHERE entity = $1 AND from_state = $2 AND to_state = $3) AS allowed',
        ['declaration_case', row.status, toStatus],
      );
      if (!allowed.rows[0]?.allowed)
        throw new ConflictException(
          `Cannot move declaration from ${row.status} to ${toStatus}`,
        );

      const allowedFields = new Set([
        'calculation_id',
        'prepared_by',
        'prepared_at',
        'reviewed_by',
        'reviewed_at',
        'review_note',
        'submission_mode',
        'submission_idempotency_key',
        'submitted_by',
        'submitted_at',
        'external_reference',
        'external_confirmed_at',
        'confirmation_source',
        'rejection_reason',
        'error_detail',
      ]);
      const fields = Object.entries(updates).filter(([key]) =>
        allowedFields.has(key),
      );
      const assignments = [
        'status = $1',
        ...fields.map(([key], index) => `${key} = $${index + 2}`),
      ];
      const values = [
        toStatus,
        ...fields.map(([, value]) => value),
        organizationId,
        id,
      ];
      const changed = await q.query<DeclarationCasesRow>(
        `UPDATE declaration_cases SET ${assignments.join(', ')} WHERE organization_id = $${values.length - 1} AND id = $${values.length} RETURNING *`,
        values,
      );
      await q.query(
        `INSERT INTO declaration_events (declaration_case_id, organization_id, event_type, from_status, to_status, actor_user_id, note, idempotency_key)
         VALUES ($1, $2, 'status_change', $3, $4, $5, $6, $7)`,
        [
          id,
          organizationId,
          row.status,
          toStatus,
          actorId,
          note ?? null,
          typeof requestedIdempotencyKey === 'string'
            ? requestedIdempotencyKey
            : null,
        ],
      );
      return changed.rows[0];
    });
  }
}

import { Injectable } from '@nestjs/common';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

export interface SupportTicketRow {
  id: string;
  ticket_number: string;
  category: string;
  subject: string;
  priority: string;
  status: string;
  assigned_to: string | null;
  created_at: string;
  resolved_at: string | null;
  requester_label: string;
  contact_masked: string | null;
  account_type: string | null;
}

@Injectable()
export class SupportTicketsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  list(_ctx: TenantContext, limit = 50): Promise<SupportTicketRow[]> {
    return this.queryAsSystem<SupportTicketRow>(
      `SELECT id, ticket_number, category, subject, priority, status, assigned_to,
              created_at, resolved_at, requester_label, contact_masked, account_type
         FROM v_support_tickets_masked ORDER BY created_at DESC, id DESC LIMIT $1`,
      [Math.min(Math.max(limit, 1), 200)],
    );
  }

  findById(_ctx: TenantContext, id: string): Promise<SupportTicketRow | null> {
    return this.queryOneAsSystem<SupportTicketRow>(
      `SELECT id, ticket_number, category, subject, priority, status, assigned_to,
              created_at, resolved_at, requester_label, contact_masked, account_type
         FROM v_support_tickets_masked WHERE id = $1`,
      [id],
    );
  }
}

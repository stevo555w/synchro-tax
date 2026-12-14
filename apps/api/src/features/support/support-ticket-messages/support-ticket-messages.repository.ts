import { Injectable } from '@nestjs/common';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

export interface SupportTicketMessageRow {
  id: string;
  ticket_id: string;
  author_user_id: string;
  body: string;
  is_internal: boolean;
  created_at: string;
}

@Injectable()
export class SupportTicketMessagesRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  listForTicket(
    _ctx: TenantContext,
    ticketId: string,
  ): Promise<SupportTicketMessageRow[]> {
    return this.queryAsSystem<SupportTicketMessageRow>(
      `SELECT m.id, m.ticket_id, m.author_user_id, m.body, m.is_internal, m.created_at
         FROM support_ticket_messages m JOIN v_support_tickets_masked t ON t.id = m.ticket_id
        WHERE m.ticket_id = $1 ORDER BY m.created_at ASC, m.id ASC`,
      [ticketId],
    );
  }

  async reply(
    ctx: TenantContext,
    ticketId: string,
    body: string,
    isInternal: boolean,
  ): Promise<SupportTicketMessageRow | null> {
    return this.withTenant(ctx, async (q) => {
      const { rows: ticket } = await q.query<{ id: string }>(
        'SELECT id FROM v_support_tickets_masked WHERE id = $1',
        [ticketId],
      );
      if (!ticket[0]) return null;
      await q.query(
        'UPDATE support_tickets SET updated_at = now() WHERE id = $1',
        [ticketId],
      );
      const { rows } = await q.query<SupportTicketMessageRow>(
        `INSERT INTO support_ticket_messages (ticket_id, author_user_id, body, is_internal)
         VALUES ($1, $2, $3, $4)
         RETURNING id, ticket_id, author_user_id, body, is_internal, created_at`,
        [ticketId, ctx.userId, body.trim(), isInternal],
      );
      return rows[0] ?? null;
    });
  }
}

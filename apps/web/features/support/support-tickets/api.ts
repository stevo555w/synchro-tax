/**
 * Rôle : Appels API actifs pour la file et le détail des tickets support plateforme, et réponse dans un ticket.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : support_tickets
 *
 * À implémenter :
 *   - GET /v1/platform/support/tickets
 *   - GET /v1/platform/support/tickets/:id (inclut les messages)
 *   - POST /v1/platform/support/tickets/:id/messages
 *   - Ces opérations nécessitent platform.handle_support. Il n'existe pas de route d'ouverture de ticket usager.
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0009_platform
 */
import { http } from '@/lib/api/client';

export type SupportTicket = {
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
};
export type SupportTicketMessage = {
  id: string;
  ticket_id: string;
  author_user_id: string;
  body: string;
  is_internal: boolean;
  created_at: string;
};
export type SupportTicketDetail = SupportTicket & { messages: SupportTicketMessage[] };

export const supportTicketsApi = {
  list: (limit = 50) =>
    http.get<SupportTicket[]>('/v1/platform/support/tickets', { query: { limit } }),
  get: (id: string) => http.get<SupportTicketDetail>(`/v1/platform/support/tickets/${id}`),
  reply: (id: string, body: string, isInternal = false) =>
    http.post<SupportTicketMessage>(`/v1/platform/support/tickets/${id}/messages`, {
      body,
      isInternal,
    }),
};

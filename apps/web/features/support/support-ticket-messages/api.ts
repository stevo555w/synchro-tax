/**
 * Rôle : Types et compatibilité pour les messages imbriqués dans le détail d’un ticket support.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : support_ticket_messages
 *
 * À implémenter :
 *   - Il n’existe pas de route autonome de lecture ou de création de message.
 *   - Les réponses passent par supportTicketsApi.reply() sur la ressource ticket parent.
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0009_platform
 */
export { supportTicketsApi } from '../support-tickets/api';
export type { SupportTicketMessage } from '../support-tickets/api';

/**
 * Rôle : schémas de lecture des preuves d'horodatage RFC 3161.
 *
 * Une preuve est créée par le use case après réception d'un jeton TSA
 * confirmé par contrat; le client ne peut pas fournir `authority`, hash,
 * token ou dates. Aucune mise à jour/suppression générique n'est exposée.
 * La seule mutation existante est l'enregistrement de la première date de
 * vérification, conforme au trigger immuable SQL.
 *
 * Contraintes SQL :
 *   - `hash_algorithm = 'sha256'`;
 *   - jeton `bytea` entre 1 et 65 536 octets;
 *   - unicité `(document_id, authority, stamped_at)`;
 *   - `document_timestamps_guard` autorise uniquement la première
 *     modification de `verified_at`.
 *
 * Dépend de : Zod.
 * Ressources DB touchées indirectement : `document_timestamps`.
 * Migration d'origine : `0016_declarations_advanced`.
 *
 * @module features/documents/document-timestamps/document-timestamps.dto
 */

import { z } from 'zod';

/** Pagination des preuves horodatées d'un document. */
export const ListDocumentTimestampsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
  })
  .strict();

/** Type inféré des paramètres de liste. */
export type ListDocumentTimestampsQuery = z.infer<
  typeof ListDocumentTimestampsQuerySchema
>;

/** Réponse publique d'une preuve; token bytea converti en base64. */
export interface DocumentTimestampResponse {
  id: string;
  documentId: string;
  authority: string;
  hashAlgorithm: 'sha256';
  tokenBase64: string;
  stampedAt: string;
  verifiedAt: string | null;
  createdAt: string;
}

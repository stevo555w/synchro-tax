/**
 * Rôle : schémas runtime Zod des entrées HTTP de `documents`.
 *
 * Les métadonnées sont immuables après création selon le trigger SQL
 * `documents_guard`; il n'existe donc volontairement aucun DTO de mise à jour
 * générique. Les seules mutations autorisées sont le résultat d'analyse
 * antivirus et la suppression logique, chacune portée par un use case dédié.
 *
 * Contrats :
 *   - upload multipart : `kind` facultatif et `allowDuplicate` explicite;
 *   - liste : curseur keyset et filtres autorisés;
 *   - la taille, le MIME, le SHA-256, l'organisation, le déposant et la clé
 *     Storage sont établis côté serveur et ne sont jamais acceptés du client.
 *
 * Dépend de :
 *   - `../documents.constants.ts` pour l'enum SQL et les catégories;
 *   - Zod pour validation avant toute opération métier ou SQL.
 *
 * Ressources DB touchées indirectement : `documents`.
 * Migration d'origine : `0004_accounting`.
 *
 * @module features/documents/documents/documents.dto
 */
import { z } from 'zod';

import { DOCUMENT_KINDS } from '../documents.constants';

/** Schéma de catégorie persistée dans `documents.kind`. */
export const DocumentKindSchema = z.enum(DOCUMENT_KINDS);

/**
 * Schéma des champs non-binaires du formulaire multipart d'upload.
 *
 * Multer transmet les valeurs de champs comme chaînes. La conversion
 * explicite de `allowDuplicate` évite le piège de `z.coerce.boolean()` où la
 * chaîne `"false"` serait évaluée à `true`.
 */
export const UploadDocumentFieldsSchema = z
  .object({
    kind: DocumentKindSchema.default('other'),
    allowDuplicate: z.preprocess((value: unknown) => {
      if (value === undefined || value === '') return false;
      if (value === 'true') return true;
      if (value === 'false') return false;
      return value;
    }, z.boolean()),
  })
  .strict();

/** Type des champs multipart validés avant d'appeler le cas d'usage. */
export type UploadDocumentFields = z.infer<typeof UploadDocumentFieldsSchema>;

/** Schéma strict des filtres de liste des documents actifs. */
export const ListDocumentsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    kind: DocumentKindSchema.optional(),
    scanStatus: z.enum(['pending', 'clean', 'infected', 'failed']).optional(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    search: z.string().trim().min(1).max(255).optional(),
  })
  .strict();

/** Query métier après coercition/validation des paramètres HTTP. */
export type ListDocumentsQuery = z.infer<typeof ListDocumentsQuerySchema>;

/** Résultat public d'une URL signée, sans exposer `storage_key`. */
export const DownloadUrlResponseSchema = z.object({
  url: z.string().url(),
  expiresAt: z.iso.datetime(),
  filename: z.string().min(1).max(255),
  mimeType: z.string().regex(/^[a-z]+\/[a-z0-9.+-]+$/),
});

/** Type TypeScript de la réponse de téléchargement temporaire. */
export type DownloadUrlResponse = z.infer<typeof DownloadUrlResponseSchema>;

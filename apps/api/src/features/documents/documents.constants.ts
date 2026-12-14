/**
 * Rôle : constantes et unions partagées des fichiers Documents.
 *
 * Les valeurs de `DOCUMENT_KINDS` correspondent à l'enum PostgreSQL
 * `document_kind` de la migration `0004_accounting`. La limite de taille est
 * appliquée au parseur multipart ET au use case, afin de ne pas dépendre d'un
 * seul point de validation.
 *
 * Dépend de : aucune dépendance runtime.
 * Ressources DB touchées : `documents` (contrat `kind`).
 * Migrations d'origine : `0004_accounting`.
 *
 * @module features/documents/documents.constants
 */

/** Catégories métier autorisées par l'enum SQL `document_kind`. */
export const DOCUMENT_KINDS = [
  'receipt',
  'invoice_pdf',
  'supporting_document',
  'identity_document',
  'payment_receipt',
  'declaration_proof',
  'other',
] as const;

/** Union exacte des catégories de document persistables. */
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** Taille maximale supportée par un upload en mémoire, en octets (10 Mio). */
export const DOCUMENT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Types MIME autorisés par le parcours d'upload.
 *
 * Le MIME déclaré par le navigateur n'est pas une preuve du contenu : le use
 * case doit également valider les signatures binaires des formats structurés.
 */
export const DOCUMENT_UPLOAD_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

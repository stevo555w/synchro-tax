/**
 * Rôle : transport navigateur réutilisable pour les uploads multipart de
 * toutes les features. Les règles d'autorisation, les routes et les champs
 * métier restent définis par les APIs appelantes.
 *
 * Le transport utilise XMLHttpRequest pour la progression native,
 * inclut les cookies de session, prend en charge l'annulation et ajoute une
 * clé d'idempotence aux créations. Le navigateur définit lui-même la
 * boundary `multipart/form-data`.
 *
 * Dépend de :
 *   - `@/components/form/file-uploader` (`UploadedFile`, `UploadFileFn`)
 *   - `@/lib/api/errors` (`getProblemMessage`)
 *   - `@/lib/constants/config` (`API`)
 *   - `@/lib/utils/id` (`newIdempotencyKey`)
 */

import type { UploadedFile, UploadFileFn } from '@/components/form/file-uploader';
import { getProblemMessage } from '@/lib/api/errors';
import { API } from '@/lib/constants/config';
import { newIdempotencyKey } from '@/lib/utils/id';

/** Configuration HTTP propre à une surface d'upload métier. */
export interface UploadEndpoint {
  /** Construit l'URL relative API pour la création ou le remplacement. */
  path: (uploadId?: string) => string;
  /** Champs multipart supplémentaires (catégorie, contexte d'import, etc.). */
  fields?: Readonly<Record<string, string>>;
  /** Désactive PUT pour les ressources immuables qui sont toujours créées. */
  replace?: boolean;
}

/** Catégories de documents acceptées par l'API métier. */
export type UploadDocumentKind =
  | 'receipt'
  | 'invoice_pdf'
  | 'supporting_document'
  | 'identity_document'
  | 'payment_receipt'
  | 'declaration_proof'
  | 'other';

function isUploadedFile(value: unknown): value is UploadedFile {
  if (typeof value !== 'object' || value === null) return false;
  const file = value as Record<string, unknown>;
  return (
    typeof file.id === 'string' &&
    typeof file.name === 'string' &&
    typeof file.size === 'number' &&
    Number.isFinite(file.size) &&
    file.size > 0 &&
    typeof file.mimeType === 'string' &&
    typeof file.url === 'string'
  );
}

function getUploadError(xhr: XMLHttpRequest): Error {
  let response: unknown;
  try {
    response = JSON.parse(xhr.responseText);
  } catch {
    return new Error(`L’envoi du fichier a échoué (HTTP ${xhr.status}).`);
  }
  return new Error(
    getProblemMessage(response) ?? `L’envoi du fichier a échoué (HTTP ${xhr.status}).`,
  );
}

/**
 * Crée une fonction conforme à `UploadFileFn` pour un endpoint donné.
 *
 * @param endpoint Chemins et champs multipart métier.
 * @returns Fonction d'upload avec progression et annulation.
 */
export function createUploadFileFn(endpoint: UploadEndpoint): UploadFileFn {
  return (file, { uploadId, onProgress, signal }) =>
    new Promise((resolve, reject) => {
      const replacementId = endpoint.replace === false ? undefined : uploadId;
      const path = endpoint.path(replacementId);
      const xhr = new XMLHttpRequest();
      const method = replacementId ? 'PUT' : 'POST';
      xhr.open(method, `${API.url.replace(/\/+$/, '')}${path}`);
      xhr.withCredentials = true;
      xhr.timeout = 120_000;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('Idempotency-Key', newIdempotencyKey());

      const cleanup = () => signal.removeEventListener('abort', abort);
      const abort = () => xhr.abort();

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress((event.loaded / event.total) * 100);
        }
      };
      xhr.onload = () => {
        cleanup();
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(getUploadError(xhr));
          return;
        }

        try {
          const response: unknown = JSON.parse(xhr.responseText);
          if (!isUploadedFile(response)) {
            reject(new Error('La réponse du serveur pour le fichier est invalide.'));
            return;
          }
          resolve(response);
        } catch {
          reject(new Error('La réponse du serveur pour le fichier est invalide.'));
        }
      };
      xhr.onerror = () => {
        cleanup();
        reject(new Error('Le serveur est injoignable pendant l’envoi du fichier.'));
      };
      xhr.ontimeout = () => {
        cleanup();
        reject(new Error('Le délai d’envoi du fichier est dépassé.'));
      };
      xhr.onabort = () => {
        cleanup();
        reject(new DOMException('Envoi annulé.', 'AbortError'));
      };

      if (signal.aborted) {
        abort();
        return;
      }
      signal.addEventListener('abort', abort, { once: true });

      const body = new FormData();
      body.append('file', file);
      for (const [name, value] of Object.entries(endpoint.fields ?? {})) {
        body.append(name, value);
      }
      xhr.send(body);
    });
}

/**
 * Prépare un upload de document dans l'espace d'une organisation.
 *
 * @param organizationId UUID de l'organisation active.
 * @param kind Catégorie métier, `other` par défaut.
 * @returns Fonction branchable sur `FileUploader`.
 */
export function uploadDocumentFile(
  organizationId: string,
  kind: UploadDocumentKind = 'other',
): UploadFileFn {
  const organizationPath = encodeURIComponent(organizationId);
  return createUploadFileFn({
    replace: false,
    path: () => `/v1/organizations/${organizationPath}/documents`,
    fields: { kind },
  });
}

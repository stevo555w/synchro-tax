/**
 * Transport dédié aux images publiques des référentiels. Les
 * endpoints backend choisissent un bucket fixe selon `ReferenceAssetResource`;
 * ce module ne peut donc ni écrire dans le bucket d'une organisation ni
 * fournir une clé Storage arbitraire.
 *
 * **Cycle de vie** : chaque upload crée un nouvel objet à URL immuable.
 * L'asset remplacé est supprimé après le succès du nouvel upload; le formulaire
 * supprime l'image de l'entité uniquement après la persistance de son URL.
 *
 * @depends `createUploadFileFn`, `http`, `UploadFileFn`.
 * @usedBy `ReferenceImageInput` et les formulaires de référentiels illustrés.
 */

import type { UploadFileFn } from '@/components/form/file-uploader';
import { createUploadFileFn } from '@/features/uploads/api/api';
import { http } from '@/lib/api/client';

/** Ressources qui disposent d'un bucket d'images de référentiel distinct. */
export type ReferenceAssetResource =
  | 'countries'
  | 'locales'
  | 'tax-authorities'
  | 'identifier-schemes'
  | 'tax-obligation-types'
  | 'product-categories';

const REFERENCE_ASSET_BUCKETS: Record<ReferenceAssetResource, string> = {
  countries: 'guc-country-assets',
  locales: 'guc-locale-assets',
  'tax-authorities': 'guc-tax-authority-assets',
  'identifier-schemes': 'guc-identifier-scheme-assets',
  'tax-obligation-types': 'guc-tax-obligation-type-assets',
  'product-categories': 'guc-product-category-assets',
};

/**
 * Crée un transport multipart qui cible exclusivement le bucket de ressource.
 *
 * @param resource Type d'entité propriétaire de l'image.
 * @returns Fonction `UploadFileFn` compatible avec `ImageInput`.
 */
export function uploadReferenceAsset(resource: ReferenceAssetResource): UploadFileFn {
  return createUploadFileFn({
    replace: false,
    path: () => `/v1/reference/assets/${resource}`,
  });
}

/**
 * Supprime un asset temporaire ou devenu obsolète dans le bucket ressource.
 *
 * @param resource Type d'entité propriétaire.
 * @param assetId UUID opaque retourné par l'API d'upload.
 * @returns Promesse résolue après HTTP 204.
 * @throws Erreur API si le serveur refuse la suppression.
 */
export function deleteReferenceAsset(
  resource: ReferenceAssetResource,
  assetId: string,
): Promise<void> {
  return http.delete<void>(`/v1/reference/assets/${resource}/${encodeURIComponent(assetId)}`);
}

/**
 * Retrouve l'UUID d'un logo déjà stocké dans le bucket correspondant.
 * Les anciennes URL externes ou issues d'un autre bucket ne sont jamais
 * considérées comme des assets supprimables par l'API de référentiels.
 *
 * @param resource Type d'entité à vérifier.
 * @param imageUrl URL publique de l'image éventuellement enregistrée.
 * @returns UUID de l'asset si l'URL suit le chemin attendu, sinon `null`.
 */
export function referenceAssetIdFromUrl(
  resource: ReferenceAssetResource,
  imageUrl: string | null | undefined,
): string | null {
  if (!imageUrl) return null;

  try {
    const segments = new URL(imageUrl).pathname.split('/').filter(Boolean);
    const publicBucketIndex = segments.findIndex(
      (segment, index) => segment === 'public' && segments[index - 1] === 'object',
    );
    if (publicBucketIndex < 0) return null;

    const expectedPath = [REFERENCE_ASSET_BUCKETS[resource], 'reference-assets', resource];
    const actualPath = segments.slice(publicBucketIndex + 1);
    const pathMatches = expectedPath.every((segment, index) => actualPath[index] === segment);
    const assetId = actualPath[expectedPath.length];
    if (
      !pathMatches ||
      actualPath.length !== expectedPath.length + 1 ||
      !assetId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)
    ) {
      return null;
    }

    return assetId;
  } catch {
    return null;
  }
}

/**
 * Remplace un upload non encore persisté sans laisser l'ancien temporaire.
 *
 * @param resource Type d'entité propriétaire.
 * @returns Transport qui crée l'image avant de supprimer la précédente.
 * @throws Erreur explicite si le remplacement ou le nettoyage échoue.
 */
export function replaceTemporaryReferenceAsset(resource: ReferenceAssetResource): UploadFileFn {
  const upload = uploadReferenceAsset(resource);
  return async (file, options) => {
    const uploaded = await upload(file, options);

    const cleanupUploadedAsset = async (originalError: unknown) => {
      try {
        await deleteReferenceAsset(resource, uploaded.id);
      } catch (cleanupError) {
        throw new AggregateError(
          [originalError, cleanupError],
          'Le nouvel asset n’a pas pu être nettoyé après l’annulation du remplacement.',
          { cause: cleanupError },
        );
      }
    };

    const rollbackLocalState = async (originalError: unknown) => {
      try {
        await options.onUploadRollback?.();
      } catch (rollbackError) {
        throw new AggregateError(
          [originalError, rollbackError],
          'Le téléversement a échoué et le suivi local de l’image n’a pas pu être rétabli.',
          { cause: rollbackError },
        );
      }
    };

    if (options.signal.aborted) {
      const abortError = new Error('Le téléversement a été annulé.');
      abortError.name = 'AbortError';
      await cleanupUploadedAsset(abortError);
      throw abortError;
    }

    try {
      await options.onUploaded?.(uploaded);
    } catch (callbackError) {
      await cleanupUploadedAsset(callbackError);
      if (options.signal.aborted) throw callbackError;

      await rollbackLocalState(callbackError);
      throw callbackError;
    }

    if (options.signal.aborted) {
      const abortError = new Error('Le téléversement a été annulé.');
      abortError.name = 'AbortError';
      await cleanupUploadedAsset(abortError);
      await rollbackLocalState(abortError);
      throw abortError;
    }

    if (!options.uploadId) return uploaded;

    try {
      await deleteReferenceAsset(resource, options.uploadId);
      return uploaded;
    } catch (deleteError) {
      try {
        await deleteReferenceAsset(resource, uploaded.id);
      } catch (rollbackError) {
        throw new AggregateError(
          [deleteError, rollbackError],
          'Le remplacement a échoué et le nouvel asset n’a pas pu être nettoyé.',
          { cause: rollbackError },
        );
      }

      try {
        await options.onUploadRollback?.();
      } catch (rollbackError) {
        throw new AggregateError(
          [deleteError, rollbackError],
          'Le remplacement a échoué et le suivi local de l’image n’a pas pu être rétabli.',
          { cause: rollbackError },
        );
      }

      throw new Error(
        'Le nouvel asset a été téléversé, mais l’image temporaire précédente n’a pas pu être supprimée.',
        { cause: deleteError },
      );
    }
  };
}

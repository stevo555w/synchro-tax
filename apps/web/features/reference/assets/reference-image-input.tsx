'use client';

/**
 * Champ d'image réutilisable pour les formulaires de
 * référentiels. Le champ n'expose aucune saisie d'URL : il délègue le choix,
 * l'aperçu, la validation, la progression, l'annulation et le retrait à
 * `ImageInput`, tandis que les uploads utilisent le bucket propre à l'entité.
 *
 * **Cycle de vie temporaire** — l'UUID du nouvel asset est suivi jusqu'à
 * l'enregistrement réussi de la ressource. La sauvegarde valide cet asset;
 * l'annulation ou la fermeture du formulaire le supprime. Si un remplacement
 * échoue, le suivi revient à l'asset précédent afin d'éviter une suppression
 * en double ou un fichier temporaire orphelin.
 *
 * Dépend de :
 *   - `ImageInput` pour l'aperçu, la validation et la progression d'upload ;
 *   - `UploadedFile` pour le résultat normalisé du téléversement ;
 *   - `./api` pour l'upload et la suppression dans le bucket de la ressource.
 *
 * Utilisé par les formulaires des pays, locales, administrations fiscales
 * et catégories Marketplace.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { ImageInput } from '@/components/form/image-input';
import type {
  ImageInputAspect,
  ImageInputObjectFit,
  ImageInputVariant,
} from '@/components/form/image-input';
import type { UploadedFile } from '@/components/form/file-uploader';
import { toast } from '@workspace/ui/components/toast';
import {
  deleteReferenceAsset,
  replaceTemporaryReferenceAsset,
  type ReferenceAssetResource,
} from './api';

/** Props du champ d'image lié à une ressource de référence. */
export interface ReferenceImageInputProps {
  /** Identifiant HTML du champ. */
  id: string;
  /** Ressource déterminant le bucket et l'endpoint de suppression. */
  resource: ReferenceAssetResource;
  /** URL persistée ou URL locale issue de l'upload courant. */
  imageUrl: string;
  /** Persiste ou efface l'URL dans l'état du formulaire parent. */
  onImageUrlChange: (imageUrl: string) => void;
  /** Désactive le sélecteur pendant la mutation de l'entité. */
  disabled?: boolean;
  /** Erreur de validation/API associée au champ. */
  error?: string;
  /** Initiales affichées quand le champ n'a pas encore d'image. */
  initials?: string;
  /** Présentation de l'image; l'avatar reste le rendu par défaut. */
  variant?: ImageInputVariant;
  /** Ratio du cadre pour les variantes rectangulaires. */
  aspect?: ImageInputAspect;
  /** Ajustement de l'image dans son aperçu. */
  objectFit?: ImageInputObjectFit;
  /** Surface d'aperçu dédiée pour les logos transparents. */
  previewBackgroundClassName?: string;
  /** Libellés traduits affichés par `ImageInput`. */
  labels: {
    upload: string;
    remove: string;
    replace: string;
    retry: string;
    cancel: string;
  };
  /** Remonte une erreur d'upload ou de suppression au formulaire. */
  onError?: (message: string | null) => void;
  /** Informe le parent pour bloquer la sauvegarde pendant l'upload. */
  onUploadStateChange?: (isUploading: boolean) => void;
  /** Référence remplie par le champ pour valider l'asset après sauvegarde. */
  uploadCommitRef?: { current: (() => void) | null };
}

/**
 * Champ d'avatar avec stockage et suppression confinés au bucket métier.
 *
 * @param props Configuration du champ et callbacks de formulaire.
 * @returns Un `ImageInput` avatar avec aperçu, upload multipart et suppression.
 */
export function ReferenceImageInput({
  id,
  resource,
  imageUrl,
  onImageUrlChange,
  disabled = false,
  error,
  initials,
  variant = 'avatar',
  aspect,
  objectFit = 'cover',
  previewBackgroundClassName,
  labels,
  onError,
  onUploadStateChange,
  uploadCommitRef,
}: ReferenceImageInputProps) {
  const [uploaded, setUploaded] = useState<UploadedFile | null>(null);
  const upload = useMemo(() => replaceTemporaryReferenceAsset(resource), [resource]);
  const temporaryAssetIdRef = useRef<string | null>(null);
  const committedAssetIdRef = useRef<string | null>(null);
  const mountedRef = useRef(false);
  const deletingAssetIdsRef = useRef(new Set<string>());

  useEffect(() => {
    const deletingAssetIds = deletingAssetIdsRef.current;
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const assetId = temporaryAssetIdRef.current;
      if (!assetId || assetId === committedAssetIdRef.current || deletingAssetIds.has(assetId)) {
        return;
      }

      deletingAssetIds.add(assetId);
      void deleteReferenceAsset(resource, assetId)
        .catch((error: unknown) => {
          toast.add({
            type: 'error',
            description:
              error instanceof Error
                ? error.message
                : 'La suppression de l’image temporaire a échoué.',
          });
        })
        .finally(() => deletingAssetIds.delete(assetId));
    };
  }, [resource]);

  useEffect(() => {
    if (!uploadCommitRef) return;

    const commitUpload = () => {
      committedAssetIdRef.current = temporaryAssetIdRef.current;
    };
    uploadCommitRef.current = commitUpload;

    return () => {
      if (uploadCommitRef.current === commitUpload) {
        uploadCommitRef.current = null;
      }
    };
  }, [uploadCommitRef]);

  return (
    <ImageInput
      id={id}
      value={uploaded}
      previewUrl={uploaded ? undefined : imageUrl || undefined}
      onChange={(file) => {
        setUploaded(file);
        temporaryAssetIdRef.current = file?.id ?? null;
        onImageUrlChange(file?.url ?? '');
      }}
      onRemovePreview={() => onImageUrlChange('')}
      upload={upload}
      onUploadReady={async (file) => {
        if (mountedRef.current) {
          temporaryAssetIdRef.current = file.id;
          return;
        }

        const abortError = new Error('Le formulaire a été fermé pendant le téléversement.');
        abortError.name = 'AbortError';
        throw abortError;
      }}
      onUploadRollback={() => {
        temporaryAssetIdRef.current = uploaded?.id ?? null;
      }}
      onDelete={async (file) => {
        deletingAssetIdsRef.current.add(file.id);
        try {
          await deleteReferenceAsset(resource, file.id);
          if (temporaryAssetIdRef.current === file.id) {
            temporaryAssetIdRef.current = null;
          }
        } finally {
          deletingAssetIdsRef.current.delete(file.id);
        }
      }}
      variant={variant}
      aspect={aspect}
      objectFit={objectFit}
      previewBackgroundClassName={previewBackgroundClassName}
      accept="image/png,image/jpeg,image/webp"
      initials={initials}
      disabled={disabled}
      error={error}
      labels={labels}
      onError={onError}
      onUploadStateChange={onUploadStateChange}
    />
  );
}

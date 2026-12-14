/**
 * Rôle : **Sélecteur d'image** avec preview, variantes `avatar` /
 * `cover` / `default`, upload DIRECT au serveur (via prop `upload`),
 * progression visuelle (ring circulaire pour avatar, barre pour les
 * rectangles), et préservation du `uploadId` pour replacement.
 *
 * **3 variantes** :
 *
 *   1. **`avatar`** — cercle `size-24` (96 px). Fond muted, initiales
 *      ou icône User par défaut. Progression = anneau SVG circulaire
 *      autour du cercle + pourcentage au centre. Les actions de
 *      remplacement et de retrait restent visibles sous l'aperçu.
 *
 *   2. **`cover`** — bannière `aspect-[3/1]` (ratio LinkedIn/GitHub).
 *      Si `avatarUrl` fourni, un avatar circulaire `size-16` est
 *      affiché en overlay en bas à gauche (border blanc pour
 *      détacher du fond). Progress bar en bas pendant l'upload.
 *
 *   3. **`default`** — rectangle `aspect-square` (ou
 *      `aspect-video`/`aspect-[3/1]` via prop `aspect`). Logo, image
 *      de couverture, bannière. Progress bar en bas.
 *
 * **Contrat `upload`** — identique à `FileUploader` : reçoit
 * `(file, { uploadId?, onProgress, signal })` et retourne un
 * `UploadedFile`. Le composant délègue tout le HTTP au caller.
 *
 * **Sémantique replacement (contrat générique)** :
 *   - Si `value !== null` et user clique → picker → nouveau `File` →
 *     `upload(newFile, { uploadId: value.id })`; le caller décide de la
 *     stratégie de remplacement et de la suppression de l'ancien fichier.
 *   - Si `value === null` → `upload(newFile, { uploadId: undefined })`
 *     → POST côté serveur.
 *
 *   ⚠️ **Politique propre au endpoint** — le composant transmet l'ancien
 *      `uploadId`; le caller décide d'effectuer un PUT en place ou un
 *      POST suivi du DELETE de l'ancien fichier. Pour les assets
 *      d'organisation, le second pattern fournit une nouvelle URL et
 *      évite que le cache public d'un objet remplacé masque l'aperçu.
 *
 * **États visuels** :
 *   - **Vide** : fond muted + icône (User pour avatar, Image pour
 *     cover/default) + texte d'aide « Téléverser ».
 *   - **Uploading** : image/placeholder + overlay sombre
 *     `bg-background/60` + spinner + pourcentage (avatar) OU barre
 *     de progression en bas (cover/default).
 *   - **Uploaded** : image affichée à sa taille de ratio + actions
 *     persistantes « Modifier » et « Supprimer » sous l'aperçu.
 *   - **Error** : bordure destructive + overlay cliquable pour retry.
 *
 * ⚠️ **`next/image` — `unoptimized` obligatoire** — les URLs
 *    proviennent d'un CDN/storage dynamique (`value.url` = upload
 *    utilisateur, domaine variable). `next/image` exige que chaque
 *    domaine distant soit whitelisté dans `next.config.ts` →
 *    `images.remotePatterns`. Comme le domaine n'est PAS connu à
 *    l'avance (peut changer par tenant : S3, R2, Supabase Storage,
 *    Bunny CDN, etc.), on utilise `unoptimized` pour :
 *      - **Éviter un runtime error** `Invalid src prop (... hostname ...
 *        is not configured under images in your next.config.js)` ;
 *      - **Garder `fill` + `sizes`** (layout parfait, lazy loading,
 *        `decoding="async"`).
 *
 *    **Alternative optimisée** — si ton CDN est stable, whitelist-le
 *    dans `next.config.ts` :
 *    ```typescript
 *    images: {
 *      remotePatterns: [
 *        { protocol: 'https', hostname: 'cdn.guc.cm', pathname: '/**' },
 *      ],
 *    }
 *    ```
 *    puis retire `unoptimized` des deux `<Image>` ci-dessous. Tu
 *    gagnes la compression + WebP/AVIF automatique. Sur des images
 *    uploadées (souvent déjà optimisées), le gain est marginal —
 *    `unoptimized` reste acceptable en V1.
 *
 * ⚠️ **`sizes` par variante** — `next/image` utilise `sizes` pour
 *    générer un srcset adapté au viewport. Sans `sizes`, il assume
 *    `100vw` (= full width = image surdimensionnée en mobile).
 *    Valeurs fournies (ajustables) :
 *      - `avatar` → `96px` (cercle fixe, aucune variation responsive) ;
 *      - `cover` → `(min-width: 1024px) 768px, 100vw` (bannière
 *        plafonnée à 768 px sur desktop, full width en mobile) ;
 *      - `default square` → `(min-width: 768px) 320px, 100vw` ;
 *      - `default video` → `(min-width: 768px) 640px, 100vw` ;
 *      - `default wide` → `(min-width: 768px) 768px, 100vw`.
 *
 * ⚠️ **`value` peut être `null`** — contrairement à `FileUploader`
 *    où `value` est un array, l'image est unique. `null` = pas
 *    d'image. L'absence de fichier est un état VALIDE (avatar
 *    optionnel, cover non définie).
 *
 * ⚠️ **`accept` par défaut `'image/*'`** — restreint au images.
 *    Surchargeable pour autoriser SVG, HEIC, ou tout autre format
 *    (ex. `'image/*,.heic'`).
 *
 * ⚠️ **`avatarUrl` sur `cover`** — propriété en LECTURE SEULE. Elle
 *    affiche l'avatar en overlay sur la bannière, mais ne permet
 *    PAS de le modifier. Pour modifier l'avatar, le caller compose
 *    un `<ImageInput variant="avatar" />` séparé et passe son URL
 *    finale à `avatarUrl` :
 *
 *    ```tsx
 *    <div className="relative">
 *      <ImageInput
 *        variant="cover"
 *        value={cover}
 *        onChange={setCover}
 *        upload={uploadCover}
 *        avatarUrl={avatar?.url}
 *      />
 *    </div>
 *    <div className="-mt-12 ml-6 relative z-10">
 *      <ImageInput
 *        variant="avatar"
 *        value={avatar}
 *        onChange={setAvatar}
 *        upload={uploadAvatar}
 *      />
 *    </div>
 *    ```
 *
 * ⚠️ **`aspect` (variant `default` seulement)** — contrôle le ratio :
 *      - `'square'` (défaut) — 1:1 (logo carré)
 *      - `'video'` — 16:9 (screenshot, bannière large)
 *      - `'wide'` — 3:1 (bannière style LinkedIn)
 *
 * ⚠️ **`objectFit`** — `'cover'` remplit et recadre le cadre; `'contain'`
 *    affiche l'image entière dans le cadre. Le logo d'organisation utilise
 *    `'contain'` afin de préserver ses marges et son ratio.
 *
 * ⚠️ **`disabled`** — désactive TOUT : picker, drop (non supporté
 *    ici, clic uniquement), cancel, retry, remove.
 *
 * ⚠️ **Retry après erreur** — cliquer sur l'image en état `error`
 *    rouvre le picker. Le caller doit gérer la logique de retry
 *    dans son `upload` (idempotency, etc.).
 *
 * Dépend de :
 *   - `react` (`useRef`, `useState`)
 *   - `next/image` (`Image` — `fill`, `sizes`, `unoptimized`)
 *   - `@hugeicons/core-free-icons` (`Image01Icon`, `UserIcon`,
 *     `PencilEdit01Icon`, `Cancel01Icon`, `Loading03FreeIcons`,
 *     `ImageUploadIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/progress` (`Progress`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/organizations/organization-branding-form.tsx`
 *     (logo + cover + avatar)
 *   - `components/me/profile-picture-form.tsx` (avatar utilisateur)
 *   - `components/marketplace/listing-image-form.tsx` (cover)
 *   - Tout formulaire d'upload d'image unique.
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';

import {
  Cancel01Icon,
  Image01Icon,
  ImageUploadIcon,
  Loading03FreeIcons,
  PencilEdit01Icon,
  UserIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Progress } from '@workspace/ui/components/progress';
import { cn } from '@workspace/ui/lib/utils';

import type { UploadedFile, UploadFileFn } from './file-uploader';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variantes visuelles du `<ImageInput>`.
 */
export type ImageInputVariant = 'avatar' | 'cover' | 'default';

/**
 * Ratio d'aspect (variant `default` uniquement).
 */
export type ImageInputAspect = 'square' | 'video' | 'wide';

/** Ajustement de l'image dans son aperçu. */
export type ImageInputObjectFit = 'cover' | 'contain';

/**
 * Props du `<ImageInput>`.
 */
export interface ImageInputProps {
  /** ID du champ. */
  id?: string;

  /** Image uploadée, ou `null` si vide. */
  value: UploadedFile | null;

  /** URL existante à prévisualiser sans métadonnées d'upload modifiables. */
  previewUrl?: string | null;

  /** Callback sur changement (après upload réussi ou remove). */
  onChange: (file: UploadedFile | null) => void;

  /** Callback pour retirer une URL existante sans supprimer le fichier distant. */
  onRemovePreview?: () => void;

  /** Fonction d'upload fournie par le caller. */
  upload: UploadFileFn;

  /** Variante visuelle (défaut `'default'`). */
  variant?: ImageInputVariant;

  /**
   * URL de l'avatar à afficher en overlay (variant `cover` uniquement).
   * LECTURE SEULE — pour modifier l'avatar, composer un
   * `<ImageInput variant="avatar" />` séparé.
   */
  avatarUrl?: string | null;

  /**
   * Initiales pour l'avatar vide (ex. `'AB'` pour Amina Bello).
   * Affichées à la place de l'icône User (variant `avatar` seulement).
   */
  initials?: string;

  /** Ratio d'aspect (variant `default`, défaut `'square'`). */
  aspect?: ImageInputAspect;

  /** Évite notamment de recadrer un logo dans son aperçu carré. */
  objectFit?: ImageInputObjectFit;

  /** Surface d'aperçu dédiée, utile pour conserver la lisibilité des logos transparents. */
  previewBackgroundClassName?: string;

  /** Filtre `accept` (défaut `'image/*'`). */
  accept?: string;

  /** Taille max en Mo (défaut `5`). */
  maxSizeMb?: number;

  /** Désactive tout. */
  disabled?: boolean;

  /** Message d'erreur externe. */
  error?: string;

  /** Callback sur erreur; `null` efface une erreur devenue obsolète. */
  onError?: (message: string | null) => void;

  /** Libellés traduits du sélecteur. */
  labels?: {
    upload: string;
    remove: string;
    /** Action explicite de remplacement, affichée sous l'aperçu. */
    replace?: string;
    retry: string;
    cancel: string;
  };

  /** Supprime le fichier distant avant de le retirer de l’interface. */
  onDelete?: (file: UploadedFile) => Promise<void>;

  /** Persiste le nouvel asset avant la suppression de l'image précédente. */
  onUploadReady?: (file: UploadedFile) => void | Promise<void>;

  /** Restaure l'asset précédent si le remplacement distant échoue. */
  onUploadRollback?: () => void | Promise<void>;

  /** Signale au formulaire le début et la fin d’un upload. */
  onUploadStateChange?: (isUploading: boolean) => void;

  /** Classe CSS additionnelle sur le wrapper racine. */
  className?: string;

  /** Label accessible (défaut contextuel par variante). */
  ariaLabel?: string;
}

/**
 * État interne d'un upload.
 */
interface UploadState {
  status: 'idle' | 'uploading' | 'error';
  progress: number;
  error?: string;
  abort?: AbortController;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes Tailwind par variante.
 *
 * @internal
 */
const VARIANT_CLASSES: Record<ImageInputVariant, { container: string; aspect: string }> = {
  avatar: {
    container: 'rounded-full',
    aspect: 'size-24',
  },
  cover: {
    container: 'rounded-lg',
    aspect: 'aspect-[3/1] w-full',
  },
  default: {
    container: 'rounded-lg',
    aspect: 'aspect-square',
  },
};

/**
 * Mapping `aspect` prop → classe Tailwind (variant `default`).
 *
 * @internal
 */
const ASPECT_CLASSES: Record<ImageInputAspect, string> = {
  square: 'aspect-square',
  video: 'aspect-video',
  wide: 'aspect-[3/1]',
};

/**
 * `sizes` prop pour `next/image` — dépend de la variante et du ratio.
 *
 * ⚠️ **Valeurs indicatives** — le `sizes` aide le navigateur à choisir
 *    la bonne taille dans le srcset. Sans lui, `next/image` assume
 *    `100vw` (image surdimensionnée en mobile). En `unoptimized`, le
 *    `sizes` est encore utilisé pour le lazy loading adaptatif.
 *
 * @internal
 */
function getImageSizes(variant: ImageInputVariant, aspect: ImageInputAspect): string {
  if (variant === 'avatar') return '96px';
  if (variant === 'cover') return '(min-width: 1024px) 768px, 100vw';
  // default
  if (aspect === 'video') return '(min-width: 768px) 640px, 100vw';
  if (aspect === 'wide') return '(min-width: 768px) 768px, 100vw';
  return '(min-width: 768px) 320px, 100vw';
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sélecteur d'image avec preview, progress et upload direct.
 *
 * @example Avatar (profil utilisateur)
 *   ```tsx
 *   <ImageInput
 *     variant="avatar"
 *     value={avatar}
 *     onChange={setAvatar}
 *     upload={uploadAvatar}
 *     initials="AF"
 *   />
 *   ```
 *
 * @example Cover + avatar overlay (org branding)
 *   ```tsx
 *   <ImageInput
 *     variant="cover"
 *     value={cover}
 *     onChange={setCover}
 *     upload={uploadCover}
 *     avatarUrl={avatar?.url}
 *   />
 *   ```
 *
 * @example Logo carré
 *   ```tsx
 *   <ImageInput
 *     variant="default"
 *     aspect="square"
 *     value={logo}
 *     onChange={setLogo}
 *     upload={uploadLogo}
 *   />
 *   ```
 *
 * @example Bannière 3:1
 *   ```tsx
 *   <ImageInput
 *     variant="default"
 *     aspect="wide"
 *     value={banner}
 *     onChange={setBanner}
 *     upload={uploadBanner}
 *   />
 *   ```
 */
export function ImageInput({
  id,
  value,
  previewUrl,
  onChange,
  onRemovePreview,
  upload,
  variant = 'default',
  avatarUrl,
  initials,
  aspect = 'square',
  objectFit = 'cover',
  previewBackgroundClassName,
  accept = 'image/*',
  maxSizeMb = 5,
  disabled = false,
  error,
  onError,
  onDelete,
  onUploadReady,
  onUploadRollback,
  onUploadStateChange,
  labels,
  className,
  ariaLabel,
}: ImageInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<UploadState>({ status: 'idle', progress: 0 });
  const [isDeleting, setIsDeleting] = useState(false);

  const variantClasses = VARIANT_CLASSES[variant];
  const aspectClass = variant === 'default' ? ASPECT_CLASSES[aspect] : variantClasses.aspect;
  const imageSizes = getImageSizes(variant, aspect);

  const isUploading = state.status === 'uploading';
  const isBusy = isUploading || isDeleting;
  const isError = state.status === 'error' || !!error;
  const errorMessage = state.error ?? error;

  useEffect(
    () => () => {
      uploadAbortRef.current?.abort();
    },
    [],
  );

  // ── Gestion de l'upload ────────────────────────────────────────────
  const handleFile = async (file: File) => {
    if (file.size > maxSizeMb * 1024 * 1024) {
      const message = `Image trop volumineuse (max ${maxSizeMb} Mo).`;
      setState({ status: 'error', progress: 0, error: message });
      onError?.(message);
      return;
    }
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
      const message = 'Seules les images PNG, JPEG, JPG et WebP valides sont acceptées.';
      setState({ status: 'error', progress: 0, error: message });
      onError?.(message);
      return;
    }

    onError?.(null);
    const abort = new AbortController();
    uploadAbortRef.current = abort;
    setState({ status: 'uploading', progress: 0, abort });
    onUploadStateChange?.(true);

    try {
      const uploaded = await upload(file, {
        uploadId: value?.id,
        onProgress: (percent) =>
          setState((s) => (s.status === 'uploading' ? { ...s, progress: percent } : s)),
        signal: abort.signal,
        onUploaded: onUploadReady,
        onUploadRollback,
      });
      setState({ status: 'idle', progress: 100 });
      onChange(uploaded);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setState({ status: 'idle', progress: 0 });
        return;
      }
      const message = err instanceof Error ? err.message : 'Upload échoué';
      setState({ status: 'error', progress: 0, error: message });
      onError?.(message);
    } finally {
      if (uploadAbortRef.current === abort) {
        uploadAbortRef.current = null;
      }
      onUploadStateChange?.(false);
    }
  };

  // ── Suppression ────────────────────────────────────────────────────
  const handleRemove = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled || isBusy || (!value && !previewUrl)) return;

    const isDeletingFile = Boolean(value && onDelete);
    if (isDeletingFile) setIsDeleting(true);
    try {
      if (value) {
        await onDelete?.(value);
        onChange(null);
      } else {
        onRemovePreview?.();
      }
      setState({ status: 'idle', progress: 0 });
      onError?.(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Suppression échouée';
      setState({ status: 'error', progress: 0, error: message });
      onError?.(message);
    } finally {
      if (isDeletingFile) setIsDeleting(false);
    }
  };

  // ── Cancel ─────────────────────────────────────────────────────────
  const handleCancel = (e: React.MouseEvent) => {
    e.stopPropagation();
    state.abort?.abort();
  };

  // ── Ouvrir le picker ───────────────────────────────────────────────
  const handleClick = () => {
    if (disabled || isBusy) return;
    inputRef.current?.click();
  };

  const defaultAriaLabel = variant === 'avatar' ? 'Téléverser un avatar' : 'Téléverser une image';
  const resolvedAriaLabel = ariaLabel ?? defaultAriaLabel;
  const resolvedLabels = {
    upload: labels?.upload ?? 'Cliquer pour téléverser',
    remove: labels?.remove ?? "Retirer l'image",
    replace: labels?.replace ?? "Modifier l'image",
    retry: labels?.retry ?? 'Réessayer',
    cancel: labels?.cancel ?? "Annuler l'upload",
  };

  // ── Rendu de l'image (URL ou placeholder) ──────────────────────────
  const imageSrc = value?.url ?? previewUrl;
  const showInitials = variant === 'avatar' && !imageSrc && initials;

  return (
    <div
      className={cn(
        'w-full',
        variant === 'avatar' && 'max-w-24',
        variant === 'cover' && 'max-w-2xl',
        variant === 'default' && 'max-w-sm',
        className,
      )}
    >
      <div
        role="button"
        tabIndex={disabled || isBusy ? -1 : 0}
        onClick={handleClick}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled && !isBusy) {
            e.preventDefault();
            handleClick();
          }
        }}
        aria-label={resolvedAriaLabel}
        aria-disabled={disabled || isBusy}
        aria-busy={isBusy}
        aria-invalid={isError}
        className={cn(
          'bg-muted ring-border relative overflow-hidden ring-1 transition-shadow',
          'focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-2',
          !disabled && !isBusy && 'hover:ring-primary/60 cursor-pointer',
          disabled && 'cursor-not-allowed opacity-60',
          isError && 'ring-destructive ring-2',
          variantClasses.container,
          variant !== 'avatar' && 'w-full',
          aspectClass,
          previewBackgroundClassName,
        )}
      >
        {/* ── Image affichée (next/image) ─────────────────────────────
         *  ⚠️ `fill` — l'image remplit le parent `relative` (dimensionné
         *     par `aspectClass` / `size-24`). `sizes` guide le srcset.
         *     `unoptimized` — URL dynamique (CDN variable), voir JSDoc
         *     d'en-tête pour l'alternative avec `remotePatterns`.
         */}
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt={value?.name ?? 'Image'}
            fill
            sizes={imageSizes}
            unoptimized
            className={objectFit === 'contain' ? 'object-contain' : 'object-cover'}
          />
        ) : (
          <div className="text-muted-foreground flex size-full flex-col items-center justify-center gap-1">
            {showInitials ? (
              <span className="text-foreground text-xl font-semibold">{initials}</span>
            ) : (
              <HugeiconsIcon
                icon={
                  variant === 'avatar'
                    ? UserIcon
                    : variant === 'cover'
                      ? ImageUploadIcon
                      : Image01Icon
                }
                className={cn('opacity-40', variant === 'avatar' ? 'size-8' : 'size-10')}
                aria-hidden="true"
              />
            )}
            {variant !== 'avatar' && <p className="text-xs opacity-60">{resolvedLabels.upload}</p>}
          </div>
        )}

        {/* ── Overlay de modification (hover) ─────────────────────── */}
        {!isBusy && !isError && imageSrc && !disabled && (
          <div className="bg-background/0 absolute inset-0 flex items-center justify-center transition-colors hover:bg-black/30">
            <HugeiconsIcon
              icon={PencilEdit01Icon}
              className="size-6 text-white opacity-0 transition-opacity hover:opacity-100"
              aria-hidden="true"
            />
          </div>
        )}

        {isDeleting && (
          <div
            className="bg-background/70 absolute inset-0 flex items-center justify-center backdrop-blur-[1px]"
            role="status"
            aria-label={resolvedLabels.remove}
          >
            <HugeiconsIcon
              icon={Loading03FreeIcons}
              className="text-primary size-7 animate-spin"
              aria-hidden="true"
            />
          </div>
        )}

        {/* ── État uploading — annulaire (avatar) ─────────────────── */}
        {isUploading && variant === 'avatar' && (
          <AvatarUploadOverlay
            progress={state.progress}
            onCancel={handleCancel}
            cancelLabel={resolvedLabels.cancel}
          />
        )}

        {/* ── État uploading — barre (cover / default) ────────────── */}
        {isUploading && variant !== 'avatar' && (
          <div className="bg-background/70 absolute inset-0 flex flex-col items-center justify-center gap-2 backdrop-blur-[1px]">
            <HugeiconsIcon
              icon={Loading03FreeIcons}
              className="text-primary size-6 animate-spin"
              aria-hidden="true"
            />
            <p className="text-foreground text-xs font-medium">{Math.round(state.progress)}%</p>
            <Progress
              value={state.progress}
              className="bg-muted mx-4 h-1 w-[60%] [&>div]:transition-all [&>div]:duration-200"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleCancel}
              aria-label={resolvedLabels.cancel}
              className="absolute right-1.5 top-1.5 size-6 rounded-full"
            >
              <HugeiconsIcon icon={Cancel01Icon} className="size-3" aria-hidden="true" />
            </Button>
          </div>
        )}

        {/* ── État error — overlay cliquable pour retry ───────────── */}
        {isError && !isUploading && (
          <div className="bg-destructive/10 absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
            <HugeiconsIcon
              icon={ImageUploadIcon}
              className="text-destructive size-6"
              aria-hidden="true"
            />
            <p className="text-destructive px-2 text-[10px] font-medium">{resolvedLabels.retry}</p>
          </div>
        )}

        {/* ── Avatar overlay (variant cover) — next/image ──────────
         *  ⚠️ `fill` dans un conteneur `size-16` (64 px) + `sizes="64px"`.
         *     `unoptimized` pour la même raison que l'image principale.
         */}
        {variant === 'cover' && avatarUrl && (
          <div className="border-background absolute bottom-3 left-3 size-16 overflow-hidden rounded-full border-4 shadow-md">
            <Image
              src={avatarUrl}
              alt="Avatar"
              fill
              sizes="64px"
              unoptimized
              className="object-cover"
            />
          </div>
        )}

        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={disabled || isBusy}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = '';
          }}
        />
      </div>

      {imageSrc && !isBusy && !disabled && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClick}
            className="h-10 gap-2 px-4 text-sm"
          >
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden="true" />
            {resolvedLabels.replace}
          </Button>
          {(value || onRemovePreview) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(event) => void handleRemove(event)}
              className="text-destructive hover:text-destructive h-10 gap-2 px-4 text-sm"
            >
              <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
              {resolvedLabels.remove}
            </Button>
          )}
        </div>
      )}

      {errorMessage && (
        <p className="text-destructive mt-1.5 text-xs" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

ImageInput.displayName = 'ImageInput';

// ════════════════════════════════════════════════════════════════════════════
// AvatarUploadOverlay — anneau de progression + % (variant avatar)
// ════════════════════════════════════════════════════════════════════════════

interface AvatarUploadOverlayProps {
  progress: number;
  onCancel: (e: React.MouseEvent) => void;
  cancelLabel: string;
}

/**
 * Overlay de progression circulaire pour l'avatar.
 *
 * ⚠️ **Anneau SVG `stroke-dasharray`** — la formule `2πr` calcule la
 *    longueur du cercle, `strokeDashoffset` contrôle la portion
 *    visible. Le `<svg>` est tourné `-rotate-90` pour démarrer la
 *    progression à 12h (conventionnelle) plutôt qu'à 3h (défaut SVG).
 *
 * ⚠️ **Overlay sombre + % au centre** — lisibilité maximale. Le
 *    pourcentage est en `text-foreground font-semibold` sur fond
 *    `bg-background/70`. Le bouton cancel en haut à droite reste
 *    accessible (small enough pour ne pas gêner).
 *
 * @internal
 */
function AvatarUploadOverlay({ progress, onCancel, cancelLabel }: AvatarUploadOverlayProps) {
  const size = 96;
  const strokeWidth = 4;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <>
      {/* Dark overlay + % centré */}
      <div className="bg-background/70 absolute inset-0 flex items-center justify-center rounded-full">
        <span className="text-foreground text-sm font-semibold">{Math.round(progress)}%</span>
      </div>

      {/* Progress ring */}
      <svg
        className="pointer-events-none absolute inset-0 -rotate-90"
        width={size}
        height={size}
        aria-hidden="true"
      >
        {/* Track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-muted"
        />
        {/* Progress */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="stroke-primary transition-[stroke-dashoffset] duration-200"
        />
      </svg>

      {/* Cancel button */}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={onCancel}
        aria-label={cancelLabel}
        className="absolute right-0.5 top-0.5 size-5 rounded-full"
      >
        <HugeiconsIcon icon={Cancel01Icon} className="size-3" aria-hidden="true" />
      </Button>
    </>
  );
}

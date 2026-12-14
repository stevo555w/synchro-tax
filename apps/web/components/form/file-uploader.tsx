/**
 * Rôle : **Zone de téléversement multi-fichiers** avec drag-and-drop,
 * upload DIRECT au serveur (via prop `upload`), progression par
 * fichier, icônes typées par MIME, annulation + retry par item, et
 * remplacement sans perte d'ID pour le mode single.
 *
 * **Sémantique `multiple`** (défaut `false`) :
 *
 *   - **`multiple: false`** — mode SINGLE. Au plus 1 fichier. Sélectionner
 *     un nouveau fichier REMPLACE l'existant en passant son `uploadId`
 *     à `upload()` (PUT côté serveur). Pas de DELETE + POST inutile.
 *   - **`multiple: true`** — mode MULTI. N fichiers (max `maxFiles`).
 *     Chaque fichier est indépendant : ajouter = POST (nouvel `uploadId`),
 *     retirer = DELETE via `onDelete` (optionnel).
 *
 * **Contrat `upload`** — la prop `upload` reçoit un `File` + un objet
 * `{ uploadId?, onProgress, signal }` et retourne un `UploadedFile`.
 * Le composant ne fait AUCUN appel HTTP direct — il délègue au
 * caller (qui utilise `http.post` / `XMLHttpRequest` pour la
 * progression native).
 *
 *   ```typescript
 *   const upload: UploadFileFn = async (file, { uploadId, onProgress, signal }) => {
 *     const form = new FormData();
 *     form.append('file', file);
 *     return new Promise((resolve, reject) => {
 *       const xhr = new XMLHttpRequest();
 *       xhr.open(uploadId ? 'PUT' : 'POST', uploadId ? `/api/uploads/${uploadId}` : '/api/uploads');
 *       xhr.upload.onprogress = (e) => e.lengthComputable && onProgress((e.loaded / e.total) * 100);
 *       xhr.onload = () => xhr.status >= 200 && xhr.status < 300
 *         ? resolve(JSON.parse(xhr.responseText))
 *         : reject(new Error(xhr.responseText));
 *       xhr.onerror = () => reject(new Error('Network error'));
 *       signal.addEventListener('abort', () => xhr.abort());
 *       xhr.send(form);
 *     });
 *   };
 *   ```
 *
 * **Icônes typées par MIME** (hugeicons) :
 *   - Image → `Image01Icon`
 *   - PDF → `Pdf02Icon`
 *   - Word (`doc/docx`) → `Doc02Icon`
 *   - Excel (`xls/xlsx/csv`) → `Xls02Icon`
 *   - Video → `Video01Icon`
 *   - Audio → `MusicNote01Icon`
 *   - Archive (`zip/rar/7z/tar/gz`) → `FolderZipIcon`
 *   - Fallback → `File02Icon`
 *
 *   ⚠️ **Swap safe** — si une icône n'existe pas dans ta version
 *      de `@hugeicons/core-free-icons`, remplace par `File02Icon`
 *      (fallback générique). Aucune autre ligne à changer.
 *
 * **États par fichier** — 3 sources combinées dans la liste :
 *      1. **`value`** (props) — fichiers DÉJÀ uploadés (icône + nom +
 *         taille + bouton retirer).
 *      2. **`pending`** (state interne) — fichiers EN COURS (icône +
 *         nom + progress bar + bouton annuler) OU en ERREUR (icône +
 *         message + bouton retry).
 *
 * **Cycle de vie — mode single** :
 *   1. Select file → `pending.add({ file, uploadId: value[0]?.id, ... })`
 *   2. Upload → progress bar
 *   3. Success → `onChange([uploaded])` (remplace `value[0]`), pending
 *      removed.
 *   4. Error → pending reste avec statut `error` + message, bouton
 *      `Retry` disponible. `value` inchangé (ancien fichier préservé).
 *   5. Cancel → `abort.abort()`, pending removed, `value` inchangé.
 *
 * **Cycle de vie — mode multi** :
 *   1. Select N files → `pending.add(...)` pour chacun (uploadId
 *      toujours `undefined`, pas de remplacement individuel).
 *   2. Upload en parallèle → progress par fichier.
 *   3. Success → `onChange([...value, uploaded])` (append).
 *   4. Error → retry par fichier.
 *   5. Remove existing → `onDelete?.(file)` + `onChange(value.filter(...))`.
 *
 * ⚠️ **Retry et idempotency** — un retry de POST (nouvel upload) peut
 *    créer un doublon si le serveur a accepté le premier avant
 *    d'échouer côté client. Le caller DOIT utiliser un idempotency
 *    key (header `Idempotency-Key`, ou nom d'en-tête similaire). Un
 *    retry de PUT (remplacement) est idempotent côté serveur.
 *
 * ⚠️ **`onDelete`** — hook optionnel appelé AVANT le retrait visuel
 *    d'un fichier uploadé. Retourner une promesse permet au caller
 *    de faire un DELETE HTTP côté serveur. En cas d'erreur de
 *    `onDelete`, le fichier est retiré quand même du state (mais
 *    un orphelin peut persister côté serveur — le caller doit
 *    logguer).
 *
 * ⚠️ **`maxSizeMb` — borne client UNIQUEMENT** — validation AVANT
 *    upload (évite un round-trip serveur). Le backend DOIT valider
 *    aussi (attacker peut contourner). Passer `Infinity` pour
 *    déléguer entièrement au serveur.
 *
 * ⚠️ **`accept` — attribut HTML natif** — supporte `image/*`,
 *    `.pdf`, `image/png,image/jpeg`, etc. Le drop est validé par
 *    `isFileAccepted()` qui imite le matching natif
 *    (`type/*` / extension `.ext` / MIME exact).
 *
 * ⚠️ **Pas de validation sémantique** — le composant vérifie type +
 *    taille, rien d'autre. Si le caller veut vérifier `file.name`
 *    (regex KYC), dimensions d'image, etc., c'est dans son `upload`
 *    (qui peut rejecter avant l'upload réseau).
 *
 * Dépend de :
 *   - `react` (`useCallback`, `useRef`, `useState`)
 *   - `@hugeicons/core-free-icons` (`File02Icon`, `Image01Icon`,
 *     `Pdf02Icon`, `Doc02Icon`, `Xls02Icon`, `Video01Icon`,
 *     `MusicNote01Icon`, `FolderZipIcon`, `Upload01Icon`,
 *     `Cancel01Icon`, `RefreshIcon`, `Loading03FreeIcons`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/progress` (`Progress`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/organizations/kyc-documents-form.tsx`
 *   - `components/billing/invoice-attachments-form.tsx`
 *   - Tout formulaire avec upload multi-documents.
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { useCallback, useRef, useState } from 'react';

import {
  Cancel01Icon,
  Doc02Icon,
  File02Icon,
  FolderZipIcon,
  Image01Icon,
  MusicNote01Icon,
  Pdf02Icon,
  RefreshIcon,
  Upload01Icon,
  Video01Icon,
  Xls02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Progress } from '@workspace/ui/components/progress';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fichier DÉJÀ uploadé (state côté serveur).
 */
export interface UploadedFile {
  /** Identifiant serveur STABLE (réutilisé pour remplacer via PUT). */
  id: string;
  /** Nom de fichier original (affiché). */
  name: string;
  /** Taille en octets (du fichier serveur, peut différer du local si compression). */
  size: number;
  /** MIME type (`image/png`, `application/pdf`, etc.). */
  mimeType: string;
  /** URL publique (CDN, storage). */
  url: string;
}

/**
 * Fonction d'upload fournie par le caller — implémente la logique
 * HTTP (POST pour créer, PUT pour remplacer).
 *
 * @param file - Le `File` browser à envoyer.
 * @param options.uploadId - ID serveur existant (mode remplacement →
 *        PUT). `undefined` → POST (création).
 * @param options.onProgress - Callback 0-100 pour la progress bar.
 * @param options.signal - `AbortSignal` pour annuler (bouton cancel).
 * @param options.onUploaded - Persiste éventuellement le nouvel asset avant le remplacement distant.
 * @param options.onUploadRollback - Restaure l'état local si le remplacement distant échoue.
 * @returns Le fichier uploadé (avec `id` serveur définitif).
 * @throws En cas d'erreur réseau ou de refus serveur.
 */
export type UploadFileFn = (
  file: File,
  options: {
    uploadId?: string;
    onProgress: (percent: number) => void;
    signal: AbortSignal;
    onUploaded?: (file: UploadedFile) => void | Promise<void>;
    onUploadRollback?: () => void | Promise<void>;
  },
) => Promise<UploadedFile>;

/**
 * Props du `<FileUploader>`.
 */
export interface FileUploaderProps {
  /** ID du champ (associe `<label htmlFor>`). */
  id?: string;

  /** Fichiers déjà uploadés (contrôlé par le parent). */
  value: UploadedFile[];

  /** Callback sur changement (après upload réussi ou remove). */
  onChange: (files: UploadedFile[]) => void;

  /** Fonction d'upload fournie par le caller. */
  upload: UploadFileFn;

  /**
   * Attribut HTML `accept` — filtre le picker + validation drop.
   * Ex. `'image/*,.pdf'`, `'.doc,.docx'`.
   */
  accept?: string;

  /**
   * Mode multi (`true`) ou single (`false`, défaut).
   *
   * ⚠️ **Single** — sélectionner un nouveau fichier REMPLACE l'existant
   *    via `uploadId` (PUT).
   * ⚠️ **Multi** — chaque fichier est indépendant (POST + DELETE).
   */
  multiple?: boolean;

  /** Nombre max de fichiers en mode multi (défaut `5`). */
  maxFiles?: number;

  /** Taille max par fichier en Mo (défaut `10`). `Infinity` = pas de limite. */
  maxSizeMb?: number;

  /** Désactive tout (input, drop, cancel, retry). */
  disabled?: boolean;

  /** Message d'erreur externe (backend). */
  error?: string;

  /** Callback sur erreur de validation (type, taille). */
  onError?: (message: string) => void;

  /**
   * Hook de suppression d'un fichier uploadé. Appelé AVANT le retrait
   * visuel. Utile pour supprimer côté serveur.
   *
   * ⚠️ **Best-effort** — si `onDelete` throw, le fichier est quand
   *    même retiré du state visuel. Log WARN côté composant.
   */
  onDelete?: (file: UploadedFile) => Promise<void>;

  /** Classe CSS additionnelle sur le wrapper racine. */
  className?: string;
}

/**
 * État interne d'un upload EN COURS ou EN ERREUR.
 */
interface PendingUpload {
  /** ID local (uuid v4) pour identifier l'item dans la liste. */
  localId: string;
  /** Le fichier local. */
  file: File;
  /** ID serveur existant (mode single replacement). `undefined` = création. */
  uploadId?: string;
  /** Progression 0-100 (0 si erreur initiale). */
  progress: number;
  /** Statut. */
  status: 'uploading' | 'error';
  /** Message d'erreur (si `status='error'`). */
  error?: string;
  /** AbortController pour annuler l'upload. */
  abort: AbortController;
}

// ════════════════════════════════════════════════════════════════════════════
// ICÔNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mapping MIME type / extension → icône hugeicons.
 *
 * ⚠️ **Swap safe** — si une icône n'est pas dispo dans ta version,
 *    remplacer par `File02Icon` (fallback générique). Aucune autre
 *    ligne à changer.
 *
 * @internal
 */
function getFileIcon(mimeType: string, fileName: string) {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';

  if (mimeType.startsWith('image/')) return Image01Icon;
  if (mimeType === 'application/pdf' || ext === 'pdf') return Pdf02Icon;
  if (mimeType.startsWith('video/')) return Video01Icon;
  if (mimeType.startsWith('audio/')) return MusicNote01Icon;
  if (
    mimeType.includes('word') ||
    mimeType.includes('document') ||
    ['doc', 'docx', 'odt', 'rtf'].includes(ext)
  ) {
    return Doc02Icon;
  }
  if (
    mimeType.includes('excel') ||
    mimeType.includes('spreadsheet') ||
    ['xls', 'xlsx', 'csv', 'ods'].includes(ext)
  ) {
    return Xls02Icon;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].includes(ext)) {
    return FolderZipIcon;
  }
  return File02Icon;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate une taille en octets → string lisible (`1.2 Mo`, `340 Ko`).
 *
 * @internal
 */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

/**
 * Vérifie qu'un fichier respecte `accept` (pattern natif HTML).
 *
 * Patterns supportés :
 *   - `'image/*'` — MIME type générique
 *   - `'.pdf'` — extension
 *   - `'application/pdf'` — MIME exact
 *
 * @internal
 */
function isFileAccepted(file: File, accept: string | undefined): boolean {
  if (!accept) return true;

  const accepted = accept
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (accepted.length === 0) return true;

  return accepted.some((pattern) => {
    if (pattern.startsWith('.')) {
      return file.name.toLowerCase().endsWith(pattern.toLowerCase());
    }
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -1);
      return file.type.startsWith(prefix);
    }
    return file.type === pattern;
  });
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Zone de téléversement multi-fichiers avec drag-and-drop.
 *
 * @example Upload single (KYC — 1 PDF max)
 *   ```tsx
 *   <FileUploader
 *     value={kycFile ? [kycFile] : []}
 *     onChange={(files) => setKycFile(files[0] ?? null)}
 *     upload={uploadKycDocument}
 *     accept=".pdf"
 *     maxSizeMb={5}
 *   />
 *   ```
 *
 * @example Upload multi (pièces jointes — 3 images max)
 *   ```tsx
 *   <FileUploader
 *     multiple
 *     maxFiles={3}
 *     value={attachments}
 *     onChange={setAttachments}
 *     upload={uploadAttachment}
 *     accept="image/*,.pdf"
 *     maxSizeMb={10}
 *     onDelete={(file) => deleteUpload(file.id)}
 *   />
 *   ```
 */
export function FileUploader({
  id,
  value,
  onChange,
  upload,
  accept,
  multiple = false,
  maxFiles = 5,
  maxSizeMb = 10,
  disabled = false,
  error,
  onError,
  onDelete,
  className,
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<PendingUpload[]>([]);

  // ── Validation locale ──────────────────────────────────────────────
  const validateFile = useCallback(
    (file: File): boolean => {
      if (file.size > maxSizeMb * 1024 * 1024) {
        onError?.(`Fichier trop volumineux (max ${maxSizeMb} Mo).`);
        return false;
      }
      if (!isFileAccepted(file, accept)) {
        onError?.(`Type de fichier non accepté (${accept ?? 'aucun filtre'}).`);
        return false;
      }
      return true;
    },
    [accept, maxSizeMb, onError],
  );

  // ── Upload d'un fichier (avec état pending) ────────────────────────
  const startUpload = useCallback(
    async (file: File, uploadId?: string) => {
      const localId = crypto.randomUUID();
      const abort = new AbortController();
      const pendingItem: PendingUpload = {
        localId,
        file,
        uploadId,
        progress: 0,
        status: 'uploading',
        abort,
      };

      setPending((prev) => [...prev, pendingItem]);

      try {
        const uploaded = await upload(file, {
          uploadId,
          onProgress: (percent) => {
            setPending((prev) =>
              prev.map((item) =>
                item.localId === localId ? { ...item, progress: percent } : item,
              ),
            );
          },
          signal: abort.signal,
        });

        setPending((prev) => prev.filter((item) => item.localId !== localId));

        if (multiple) {
          onChange([...value, uploaded]);
        } else {
          onChange([uploaded]);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          // Annulation volontaire → remove sans error
          setPending((prev) => prev.filter((item) => item.localId !== localId));
          return;
        }
        const message = err instanceof Error ? err.message : 'Upload échoué';
        setPending((prev) =>
          prev.map((item) =>
            item.localId === localId ? { ...item, status: 'error', error: message } : item,
          ),
        );
      }
    },
    [upload, multiple, value, onChange],
  );

  // ── Ajout de fichiers (depuis drop ou picker) ──────────────────────
  const addFiles = useCallback(
    (incoming: File[]) => {
      const valid = incoming.filter(validateFile);
      if (valid.length === 0) return;

      if (multiple) {
        const remaining = Math.max(0, maxFiles - value.length - pending.length);
        const capped = valid.slice(0, remaining);
        if (valid.length > remaining) {
          onError?.(`Limite de ${maxFiles} fichiers atteinte.`);
        }
        capped.forEach((file) => void startUpload(file));
      } else {
        // Single : remplace via uploadId existant
        const uploadId = value[0]?.id;
        void startUpload(valid[0]!, uploadId);
      }
    },
    [multiple, maxFiles, value, pending, validateFile, startUpload, onError],
  );

  // ── Drag & drop handlers ───────────────────────────────────────────
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    addFiles(Array.from(e.dataTransfer.files));
  };

  // ── Suppression d'un fichier uploadé ───────────────────────────────
  const handleRemoveUploaded = useCallback(
    async (file: UploadedFile) => {
      if (onDelete) {
        try {
          await onDelete(file);
        } catch (err) {
          console.warn('[FileUploader] onDelete failed', err);
        }
      }
      onChange(value.filter((f) => f.id !== file.id));
    },
    [value, onChange, onDelete],
  );

  // ── Cancel / retry ─────────────────────────────────────────────────
  const handleCancel = (localId: string) => {
    const item = pending.find((p) => p.localId === localId);
    item?.abort.abort();
  };

  const handleRetry = (localId: string) => {
    const item = pending.find((p) => p.localId === localId);
    if (!item) return;
    // Remove l'item en erreur, relance un upload propre avec le même uploadId
    setPending((prev) => prev.filter((p) => p.localId !== localId));
    void startUpload(item.file, item.uploadId);
  };

  // ── Render ─────────────────────────────────────────────────────────
  const canAddMore = multiple ? value.length + pending.length < maxFiles : true;
  const dropDisabled = disabled || !canAddMore;

  return (
    <div className={cn('space-y-2', className)}>
      {/* ── Zone de drop ───────────────────────────────────────────── */}
      {canAddMore && (
        <div
          role="button"
          tabIndex={dropDisabled ? -1 : 0}
          onClick={() => !dropDisabled && inputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !dropDisabled) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            if (!dropDisabled) setDragging(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          aria-disabled={dropDisabled}
          aria-invalid={!!error}
          className={cn(
            'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors',
            dragging ? 'border-primary bg-primary/5' : 'border-border bg-muted/30',
            dropDisabled && 'cursor-not-allowed opacity-60',
            error && 'border-destructive',
            !dropDisabled && 'hover:border-primary/50 cursor-pointer',
          )}
        >
          <HugeiconsIcon
            icon={Upload01Icon}
            className="text-muted-foreground size-8"
            aria-hidden="true"
          />
          <div className="text-sm">
            <span className="font-medium">Cliquez pour téléverser</span>
            <span className="text-muted-foreground"> ou glissez-déposez</span>
          </div>
          <p className="text-muted-foreground text-xs">
            {accept ? `${accept} · ` : ''}max {maxSizeMb} Mo
            {multiple ? ` · ${maxFiles} fichiers max` : ''}
          </p>
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept={accept}
            multiple={multiple}
            disabled={dropDisabled}
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(Array.from(e.target.files));
              e.target.value = '';
            }}
          />
        </div>
      )}

      {/* ── Liste pending (uploading + error) ──────────────────────── */}
      {pending.length > 0 && (
        <ul className="space-y-1">
          {pending.map((item) => {
            const Icon = getFileIcon(item.file.type, item.file.name);
            return (
              <li
                key={item.localId}
                className={cn(
                  'bg-card flex items-center gap-2 rounded-md border px-3 py-2 text-sm',
                  item.status === 'error' && 'border-destructive/50',
                )}
              >
                <HugeiconsIcon
                  icon={Icon}
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{item.file.name}</span>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {formatSize(item.file.size)}
                    </span>
                  </div>
                  {item.status === 'uploading' && (
                    <Progress
                      value={item.progress}
                      className="bg-muted mt-1 h-1 [&>div]:transition-all [&>div]:duration-200"
                    />
                  )}
                  {item.status === 'error' && (
                    <p className="text-destructive text-xs">{item.error}</p>
                  )}
                </div>
                {item.status === 'uploading' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => handleCancel(item.localId)}
                    aria-label={`Annuler l'upload de ${item.file.name}`}
                  >
                    <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
                {item.status === 'error' && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => handleRetry(item.localId)}
                      aria-label={`Réessayer ${item.file.name}`}
                    >
                      <HugeiconsIcon icon={RefreshIcon} className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() =>
                        setPending((prev) => prev.filter((p) => p.localId !== item.localId))
                      }
                      aria-label={`Retirer ${item.file.name}`}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" aria-hidden="true" />
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* ── Liste uploaded (value) ─────────────────────────────────── */}
      {value.length > 0 && (
        <ul className="space-y-1">
          {value.map((file) => {
            const Icon = getFileIcon(file.mimeType, file.name);
            return (
              <li
                key={file.id}
                className="bg-card flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <HugeiconsIcon
                  icon={Icon}
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {formatSize(file.size)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => void handleRemoveUploaded(file)}
                  disabled={disabled}
                  aria-label={`Retirer ${file.name}`}
                >
                  <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

FileUploader.displayName = 'FileUploader';

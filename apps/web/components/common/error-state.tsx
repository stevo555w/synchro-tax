/**
 * Rôle : **État d'erreur** — bannière/panneau centré pour afficher une
 * erreur (fetch KO, mutation échouée, 403/404/500) avec message
 * localisé, bouton retry optionnel et identifiant de corrélation pour
 * le support.
 *
 * **4 variantes de taille** :
 *
 *   1. **`variant="inline"`** — bannière compacte, dismissible, pour les
 *      erreurs de requête dans une page qui contient un tableau.
 *
 *   2. **`variant="compact"`** — petit, dans une colonne étroite / dialog.
 *
 *   3. **`variant="default"`** (défaut) — taille standard pour une page
 *      de liste, un onglet, un panneau.
 *
 *   4. **`variant="hero"`** — grande taille pour les pages d'erreur
 *      pleine page (`app/error.tsx`, `app/[locale]/(app)/error.tsx`).
 *
 * ⚠️ **Accepte 4 formes d'erreur** — l'API est volontairement souple :
 *      - **`ApiError`** (retournée par `serverFetch` / `http`) → titre
 *        HTTP générique traduit, détail métier et correlationId extraits ;
 *      - **`Error`** natif → message utilisé, pas de correlationId ;
 *      - **`string`** → utilisé comme title ;
 *      - **`{ title, description }`** objet custom (rare) → contrôle
 *        total du texte.
 *    La normalisation est faite via `toApiError` + `getErrorMessage` +
 *    `getErrorCorrelationId` de `lib/api/errors.ts` (**source de
 *    vérité UNIQUE** pour le format problem-details RFC 9457).
 *
 * ⚠️ **`correlationId` — support** — si l'erreur est un problem-details
 *    avec `correlationId` (backend `ProblemDetailsFilter`), on
 *    l'affiche dans un `<details>` replié avec un bouton copier et on
 *    propose un lien vers le formulaire de support avec la référence
 *    préremplie.
 *    Ne PAS l'afficher en permanence — surcharge visuelle.
 *
 * ⚠️ **`stack` — développement uniquement** — les traces renvoyées dans
 *    `ProblemDetail.stack` sont affichées dans les détails techniques
 *    uniquement hors production; elles ne sont jamais rendues en production.
 *
 * ⚠️ **`onRetry` — gère son propre pending** — le caller passe une
 *    callback async et un booléen `isPending`. Le bouton affiche un
 *    spinner pendant l'attente. Pattern :
 *    ```tsx
 *    const q = useQuery(...);
 *    <ErrorState
 *      error={q.error}
 *      onRetry={() => q.refetch()}
 *      isPending={q.isFetching}
 *    />
 *    ```
 *
 * ⚠️ **`retryable` (défaut `true`)** — masquer le bouton retry pour
 *    les erreurs définitives (401 session expirée → middleware
 *    redirige déjà, 403 permission → l'utilisateur ne peut pas
 *    résoudre en re-essayant). Le caller décide via
 *    `retryable={!isForbidden(err) && !isUnauthorized(err)}`.
 *
 * ⚠️ **Distinction avec `EmptyState`** — `ErrorState` = quelque chose
 *    s'est mal passé (couleur destructive, icône alerte). `EmptyState`
 *    = rien à afficher (couleur muted, icône neutre). Ne PAS mélanger.
 *
 * ⚠️ **Variante `inline`** — bannière compacte destinée aux erreurs
 *    récupérables dans les pages de ressources; propose une action de
 *    réessai, la fermeture de l'alerte et les détails de corrélation repliés.
 *
 * Dépend de :
 *   - `@/lib/api/errors` (`toApiError`, `getErrorMessage`,
 *     `getErrorCorrelationId`, `isApiError`, `ApiError`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`Alert02Icon`, `CancelCircleIcon`, `Loading03Icon`, `RefreshIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/error.tsx` — Error Boundary Next.js
 *     (`variant="hero"`)
 *   - `app/[locale]/error.tsx` — Error Boundary racine
 *   - `components/common/data-table.tsx` — fetch KO
 *   - `features/_/flows/*-flow.tsx` — mutation échouée
 *   - `features/_/pages/*-detail.tsx` — 404 / 403 sur une fiche
 *   - Toute page affichant une erreur API récupérable
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import {
  Alert02Icon,
  CancelCircleIcon,
  Loading03Icon,
  Mail01Icon,
  RefreshIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

import { Link } from '@/i18n/navigation';
import {
  getErrorMessage,
  getHttpErrorMessageKey,
  isApiError,
  isNextControlFlowError,
  toApiError,
} from '@/lib/api/errors';

import { CopyButton } from './copy-button';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante de présentation de l'état d'erreur.
 */
export type ErrorStateVariant = 'compact' | 'default' | 'hero' | 'inline';

/**
 * Forme d'erreur acceptée — 4 variantes.
 */
export type ErrorStateError =
  | unknown // toute erreur (ApiError, Error, string, etc.) — normalisée
  | { title: string; description?: string };

/**
 * Props du `<ErrorState>`.
 */
export interface ErrorStateProps {
  /**
   * Erreur à afficher. Accepte `ApiError`, `Error`, `string`, `unknown`
   * (normalisée via `toApiError`) ou `{ title, description }`.
   */
  error: ErrorStateError;
  /** Titre custom (override le titre extrait de l'erreur). */
  title?: string;
  /** Description custom (override la description extraite). */
  description?: string;
  /** Callback du bouton « Réessayer ». */
  onRetry?: () => void;
  /** `true` pendant le retry — désactive le bouton + spinner. */
  isPending?: boolean;
  /** `true` = afficher le bouton retry (défaut). */
  retryable?: boolean;
  /** Libellé du bouton retry (défaut `'Réessayer'`). */
  retryLabel?: string;
  /** Afficher le `correlationId` (défaut `true` si présent). */
  showCorrelationId?: boolean;
  /** Nœud action secondaire (lien support, etc.). */
  action?: React.ReactNode;
  /** Variante de présentation (défaut `'default'`; `inline` est compacte et fermable). */
  variant?: ErrorStateVariant;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes par variante.
 */
const VARIANT_STYLES: Record<
  ErrorStateVariant,
  {
    container: string;
    icon: string;
    iconSize: string;
    title: string;
    description: string;
    gap: string;
  }
> = {
  compact: {
    container: 'py-6 px-4',
    icon: 'size-8',
    iconSize: 'size-5',
    title: 'text-sm font-semibold',
    description: 'text-xs',
    gap: 'gap-2',
  },
  inline: {
    container:
      'w-full max-w-none flex-row items-start rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-left',
    icon: 'size-8 shrink-0',
    iconSize: 'size-4',
    title: 'text-sm font-semibold',
    description: 'text-xs',
    gap: 'gap-3',
  },
  default: {
    container: 'py-12 px-6',
    icon: 'size-12',
    iconSize: 'size-6',
    title: 'text-base font-semibold',
    description: 'text-sm',
    gap: 'gap-3',
  },
  hero: {
    container: 'py-20 px-8',
    icon: 'size-20',
    iconSize: 'size-10',
    title: 'text-2xl font-bold tracking-tight',
    description: 'text-base',
    gap: 'gap-4',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Extrait `{ title, description, correlationId }` d'une erreur quelconque.
 *
 * ⚠️ **Ordre de priorité** :
 *    1. Objet `{ title, description }` explicite (mode contrôlé).
 *    2. `ApiError` → `problem.title` / `problem.detail` /
 *       `problem.correlationId`.
 *    3. `Error` natif → `error.message` (pas de correlationId).
 *    4. `string` → utilisé comme title.
 *    5. Fallback générique.
 */
function extractErrorInfo(error: ErrorStateError): {
  title: string;
  description?: string;
  correlationId?: string;
} {
  // Mode objet contrôlé
  if (
    typeof error === 'object' &&
    error !== null &&
    'title' in error &&
    typeof (error as { title: unknown }).title === 'string'
  ) {
    return {
      title: (error as { title: string }).title,
      description:
        'description' in error &&
        typeof (error as { description?: unknown }).description === 'string'
          ? (error as { description: string }).description
          : undefined,
    };
  }

  // String direct
  if (typeof error === 'string') {
    return { title: error };
  }

  // ApiError / Error / unknown → normalise via toApiError
  try {
    const apiError = toApiError(error);
    return {
      title: apiError.problem.title || 'Une erreur est survenue',
      description: apiError.problem.detail,
      correlationId: apiError.problem.correlationId,
    };
  } catch {
    // toApiError throw pour NEXT_REDIRECT / NEXT_NOT_FOUND — on ne
    // devrait jamais arriver ici dans un ErrorState, mais fallback
    return {
      title: 'Une erreur est survenue',
      description: getErrorMessage(error, 'Réessayez dans quelques instants.'),
    };
  }
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * État d'erreur — titre + description + retry + correlationId.
 *
 * @example Erreur de fetch (retry)
 *   ```tsx
 *   const q = useQuery({ queryKey, queryFn });
 *   if (q.error) return (
 *     <ErrorState
 *       error={q.error}
 *       onRetry={() => q.refetch()}
 *       isPending={q.isFetching}
 *     />
 *   );
 *   ```
 *
 * @example Erreur de mutation (pas de retry — l'utilisateur relance manuellement)
 *   ```tsx
 *   {mutation.error && (
 *     <ErrorState
 *       error={mutation.error}
 *       retryable={false}
 *       variant="compact"
 *     />
 *   )}
 *   ```
 *
 * @example Page 500 (hero)
 *   ```tsx
 *   <ErrorState
 *     variant="hero"
 *     error={error}
 *     onRetry={() => reset()}
 *   />
 *   ```
 *
 * @example Erreur custom (title + description)
 *   ```tsx
 *   <ErrorState
 *     error={{
 *       title: 'Session expirée',
 *       description: 'Veuillez vous reconnecter pour continuer.',
 *     }}
 *     retryable={false}
 *     action={<Button render={<Link href="/login">Se connecter</Link>} />}
 *   />
 *   ```
 */
export function ErrorState({
  error,
  title: titleOverride,
  description: descriptionOverride,
  onRetry,
  isPending = false,
  retryable = true,
  retryLabel = 'Réessayer',
  showCorrelationId = true,
  action,
  variant = 'default',
  className,
}: ErrorStateProps) {
  const [dismissedError, setDismissedError] = useState<{ error: ErrorStateError } | null>(null);
  const apiErrorsT = useTranslations('apiErrors');
  const supportT = useTranslations('common.backendUnavailable');
  const tablesT = useTranslations('tables');
  const info = extractErrorInfo(error);
  const styles = VARIANT_STYLES[variant];
  const developmentStack =
    process.env.NODE_ENV === 'production'
      ? undefined
      : isApiError(error)
        ? error.problem.stack
        : error instanceof Error
          ? error.stack
          : undefined;

  const messageError = isApiError(error)
    ? error
    : error instanceof Error && !isNextControlFlowError(error)
      ? toApiError(error)
      : error;
  const httpErrorKey = getHttpErrorMessageKey(messageError);
  const finalTitle = titleOverride ?? (httpErrorKey ? apiErrorsT(httpErrorKey) : info.title);
  const finalDescription =
    descriptionOverride ??
    (httpErrorKey === 'databaseUnavailable'
      ? apiErrorsT('databaseUnavailableDescription')
      : httpErrorKey === 'forbidden'
        ? apiErrorsT('forbiddenDescription')
        : httpErrorKey
          ? undefined
          : info.description);
  const finalCorrelationId = info.correlationId;
  const supportHref = finalCorrelationId
    ? `/support?reference=${encodeURIComponent(finalCorrelationId)}#contact`
    : undefined;

  const showDetails =
    (showCorrelationId && Boolean(finalCorrelationId)) || Boolean(developmentStack);

  if (variant === 'inline' && dismissedError?.error === error) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={cn(
        'mx-auto flex max-w-md flex-col items-center text-center',
        styles.gap,
        styles.container,
        variant === 'inline' && 'mx-0',
        className,
      )}
    >
      {/* Icône */}
      <div
        className={cn(
          'bg-destructive/10 text-destructive flex items-center justify-center rounded-full',
          styles.icon,
        )}
        aria-hidden="true"
      >
        <HugeiconsIcon icon={Alert02Icon} className={styles.iconSize} />
      </div>

      {/* Titre + description */}
      <div className={cn('min-w-0 space-y-1', variant === 'inline' && 'flex-1')}>
        <h2 className={cn('text-destructive', styles.title)}>{finalTitle}</h2>
        {finalDescription && (
          <p className={cn('text-muted-foreground', styles.description)}>{finalDescription}</p>
        )}
        {showDetails && (
          <details className={cn('text-left', variant === 'inline' ? 'mt-1' : 'mt-2')}>
            <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
              {apiErrorsT('technicalDetails')}
            </summary>
            {showCorrelationId && finalCorrelationId && (
              <>
                <div className="bg-muted mt-2 flex items-center gap-2 rounded-md p-2">
                  <code className="flex-1 truncate font-mono text-xs">{finalCorrelationId}</code>
                  <CopyButton value={finalCorrelationId} variant="ghost" size="icon-xs" />
                </div>
                <p className="text-muted-foreground mt-1 text-xs">
                  {apiErrorsT('correlationHint')}
                </p>
              </>
            )}
            {developmentStack && (
              <div className="mt-3 space-y-1">
                <p className="text-muted-foreground text-xs">{apiErrorsT('stackTrace')}</p>
                <pre className="bg-muted max-h-72 overflow-auto whitespace-pre-wrap rounded-md p-3 text-left font-mono text-xs">
                  {developmentStack}
                </pre>
              </div>
            )}
          </details>
        )}
      </div>

      {/* Retry + action */}
      <div
        className={cn(
          'flex flex-col items-center gap-2',
          variant === 'inline' && 'shrink-0 flex-row gap-1',
        )}
      >
        {retryable && httpErrorKey !== 'forbidden' && onRetry && (
          <Button
            onClick={onRetry}
            disabled={isPending}
            variant="default"
            size={variant === 'compact' || variant === 'inline' ? 'sm' : 'default'}
          >
            {isPending ? (
              <HugeiconsIcon
                icon={Loading03Icon}
                className="size-4 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <HugeiconsIcon icon={RefreshIcon} className="size-4" aria-hidden="true" />
            )}
            {isPending ? 'Chargement…' : retryLabel}
          </Button>
        )}
        {action}
        {supportHref && (
          <Button
            variant="outline"
            size={variant === 'compact' || variant === 'inline' ? 'sm' : 'default'}
            nativeButton={false}
            render={<Link href={supportHref} />}
          >
            <HugeiconsIcon icon={Mail01Icon} className="size-4" aria-hidden="true" />
            {supportT('contactSupport')}
          </Button>
        )}
        {variant === 'inline' && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={tablesT('close')}
            title={tablesT('close')}
            onClick={() => setDismissedError({ error })}
          >
            <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}

ErrorState.displayName = 'ErrorState';

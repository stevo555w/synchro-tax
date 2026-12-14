/**
 * Rôle : **Error boundary locale** — capture les erreurs de rendu des
 * enfants de `[locale]` (Server Components, Client Components, Server
 * Actions). Rendu par Next.js App Router sur throw non-catché.
 *
 * **Design pro — inspiré de la page d'erreur interne Next.js** :
 *
 *   - Une indisponibilité backend attendue utilise le panneau global non
 *     bloquant et masque le diagnostic de développement. Le panneau peut
 *     relancer le rendu ou revenir à l'accueil si le segment a échoué.
 *   - Les erreurs inattendues conservent le diagnostic détaillé ci-dessous.
 *
 *   1. **Illustration d’erreur** — `/illustrations/error.png` rendue
 *      avec `next/image`, dimensions intrinsèques préservées et taille
 *      responsive. Le titre reste le signal accessible principal.
 *   2. **Titre + description** — message générique en prod,
 *      message + hint en dev.
 *   3. **Panneau détails** :
 *      - **Dev** : `<details>` collapsible avec `error.message` +
 *        `error.stack` + `<CopyButton>` (copie signature complète).
 *      - **Prod** : bloc compact avec `error.digest` (opaque, safe)
 *        + `<CopyButton>` (copie digest seul pour support).
 *   4. **Deux CTAs localisés** — relancer le rendu du segment via le
 *      callback Next.js et revenir à l'accueil dans la locale courante.
 *   5. **Footer compact** avec navigation traduite.
 *
 * **Animations framer-motion** :
 *   - Illustration : `scale-in` spring.
 *   - Texte + panneau + CTAs : stagger 80 ms.
 *   - Respecte `prefers-reduced-motion` (`useReducedMotion`).
 *
 * ⚠️ **`'use client'` OBLIGATOIRE** — Next.js exige que les error
 *    boundaries soient Client Components. Pas de contournement.
 *
 * ⚠️ **Logging — PII safety** :
 *      - **Dev** : `console.error(error)` complet — message + stack
 *        pour debug immédiat.
 *      - **Prod** : `console.error('digest=', error.digest)` SEUL —
 *        le `error.message` peut contenir de la PII (emails, noms,
 *        IDs) → jamais loggé en prod. Le `digest` est un hash opaque
 *        Next.js qui relie le log SERVEUR au ticket support (via
 *        `vercel logs` ou équivalent).
 *
 * ⚠️ **`<CopyButton>` — 2 modes** :
 *      - **Dev** : copie `Message + Stack + Digest` (support technique
 *        peut débugger).
 *      - **Prod** : copie UNIQUEMENT le `digest` (pas de PII leak
 *        dans le presse-papier, mais permet de référencer l'incident).
 *
 * ⚠️ **`<details>` — collapse natif** — pas besoin de state React
 *    pour ouvrir/fermer. Le navigateur gère l'interaction. A11y
 *    native (`<summary>` focusable, clavier OK).
 *
 * ⚠️ **Retry serveur** — le CTA utilise le callback `retry` fourni par
 *    Next.js pour relancer le rendu du segment sans recharger tout le document.
 *
 * ⚠️ **Locale** — chaque libellé est choisi depuis le premier segment de
 *    l'URL, à l'instar de `LoadingState`; les liens `Link` conservent
 *    également la locale courante.
 *
 * ⚠️ **Footer** — le footer partagé utilise le provider racine. Le boundary
 *    ne consomme pas directement `useAuth()` afin d'éviter une dépendance
 *    supplémentaire dans le rendu d'erreur.
 *
 * Dépend de :
 *   - `framer-motion` (`motion`, `useReducedMotion`)
 *   - `next/image` (`Image`)
 *   - `next` (`process.env.NODE_ENV`)
 *   - `next/navigation` (`usePathname`)
 *   - `react` (`useEffect`, `useCallback`, `useTransition`)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons`
 *     (`RefreshIcon`, `Home01Icon`, `ArrowDown01Icon`)
 *   - `@/components/common/copy-button` (`CopyButton`)
 *   - `@/components/layout/app-footer` (`AppFooter`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *
 * Utilisé par : Next.js automatiquement (App Router `error.tsx`).
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDown01Icon, Home01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { usePathname } from 'next/navigation';
import Image from 'next/image';

import { CopyButton } from '@/components/common/copy-button';
import { Spinner } from '@/components/common/loading';
import { Link } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { getErrorCorrelationId } from '@/lib/api/errors';
import {
  checkBackendLiveness,
  isBackendUnavailableError,
  notifyBackendUnavailable,
} from '@/lib/api/backend-availability';

// ════════════════════════════════════════════════════════════════════════════
// ANIMATION VARIANTS
// ════════════════════════════════════════════════════════════════════════════

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: 'easeOut' as const },
  },
};

const illustrationVariants = {
  hidden: { scale: 0.85, opacity: 0 },
  visible: {
    scale: 1,
    opacity: 1,
    transition: { type: 'spring' as const, stiffness: 200, damping: 18 },
  },
};

/**
 * Texte de l'error boundary par locale, résolu depuis le segment d'URL
 * comme dans `LoadingState` (l'erreur peut survenir avant les hooks
 * de traduction du contenu de page).
 */
const ERROR_COPY: Record<
  Locale,
  {
    title: string;
    development: string;
    production: string;
    technicalDetails: string;
    message: string;
    stackTrace: string;
    copyForSupport: string;
    reference: string;
    retry: string;
    home: string;
    checkingAvailability: string;
  }
> = {
  fr: {
    title: 'Une erreur est survenue',
    development: "L'erreur ci-dessous est affichée uniquement en mode développement.",
    production:
      "L'incident a été enregistré. Réessayez ou contactez l'assistance si le problème persiste.",
    technicalDetails: 'Détails techniques (développement uniquement)',
    message: 'Message',
    stackTrace: 'Trace de la pile',
    copyForSupport: "Copier pour l'assistance",
    reference: 'Référence :',
    retry: 'Réessayer',
    home: 'Accueil',
    checkingAvailability: 'Vérification de la disponibilité du service…',
  },
  en: {
    title: 'Something went wrong',
    development: 'The error details below are shown only in development mode.',
    production: 'The incident was recorded. Try again or contact support if the problem persists.',
    technicalDetails: 'Technical details (development only)',
    message: 'Message',
    stackTrace: 'Stack trace',
    copyForSupport: 'Copy for support',
    reference: 'Reference:',
    retry: 'Try again',
    home: 'Home',
    checkingAvailability: 'Checking service availability…',
  },
  es: {
    title: 'Se ha producido un error',
    development: 'Los detalles del error solo se muestran en modo de desarrollo.',
    production:
      'El incidente se ha registrado. Inténtalo de nuevo o contacta con soporte si el problema continúa.',
    technicalDetails: 'Detalles técnicos (solo en desarrollo)',
    message: 'Mensaje',
    stackTrace: 'Traza de la pila',
    copyForSupport: 'Copiar para soporte',
    reference: 'Referencia:',
    retry: 'Reintentar',
    home: 'Inicio',
    checkingAvailability: 'Comprobando la disponibilidad del servicio…',
  },
  pt: {
    title: 'Ocorreu um erro',
    development: 'Os detalhes do erro abaixo são apresentados apenas em modo de desenvolvimento.',
    production:
      'O incidente foi registado. Tente novamente ou contacte o suporte se o problema persistir.',
    technicalDetails: 'Detalhes técnicos (apenas em desenvolvimento)',
    message: 'Mensagem',
    stackTrace: 'Rasto da pilha',
    copyForSupport: 'Copiar para o suporte',
    reference: 'Referência:',
    retry: 'Tentar novamente',
    home: 'Início',
    checkingAvailability: 'A verificar a disponibilidade do serviço…',
  },
  ar: {
    title: 'حدث خطأ',
    development: 'تُعرض تفاصيل الخطأ أدناه في وضع التطوير فقط.',
    production: 'تم تسجيل المشكلة. حاول مرة أخرى أو تواصل مع الدعم إذا استمرت المشكلة.',
    technicalDetails: 'تفاصيل تقنية (للتطوير فقط)',
    message: 'الرسالة',
    stackTrace: 'تتبّع المكدس',
    copyForSupport: 'نسخ إلى الدعم',
    reference: 'المرجع:',
    retry: 'إعادة المحاولة',
    home: 'الرئيسية',
    checkingAvailability: 'جارٍ التحقق من توفر الخدمة…',
  },
  sg: {
    title: 'Something went wrong',
    development: 'The error details below are shown only in development mode.',
    production: 'The incident was recorded. Try again or contact support if the problem persists.',
    technicalDetails: 'Technical details (development only)',
    message: 'Message',
    stackTrace: 'Stack trace',
    copyForSupport: 'Copy for support',
    reference: 'Reference:',
    retry: 'Try again',
    home: 'Home',
    checkingAvailability: 'Checking service availability…',
  },
};

/**
 * Lit la locale depuis le premier segment de l'URL.
 *
 * @param pathname - Chemin courant fourni par Next.js.
 * @returns Locale supportée ou locale par défaut.
 */
function getPathLocale(pathname: string): Locale {
  const firstSegment = pathname.split('/').filter(Boolean)[0];
  return routing.locales.find((locale) => locale === firstSegment) ?? routing.defaultLocale;
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props fournies par Next.js au boundary `error.tsx`.
 */
export interface LocaleErrorProps {
  /** Erreur capturée (`Error` enrichi par Next.js avec `digest`). */
  error: Error & { digest?: string };
  /** Réessaie le rendu du segment, callback fourni par Next.js. */
  retry: () => void;
  /** Destination de retour adaptée au contexte authentifié, si fournie. */
  homeHref?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Error boundary locale — illustration, détails de diagnostic en dev,
 * actions de reprise localisées et footer compact.
 */
export default function LocaleError({ error, retry, homeHref = '/' }: LocaleErrorProps) {
  const pathname = usePathname();
  const shouldReduceMotion = useReducedMotion();
  const [isRetrying, startRetry] = useTransition();
  const initial = shouldReduceMotion ? false : 'hidden';
  const isDev = process.env.NODE_ENV !== 'production';
  const [probeResult, setProbeResult] = useState<{
    error: Error;
    unavailable: boolean;
  } | null>(null);
  const hasProbeResult = probeResult?.error === error;
  const isBackendUnavailable = hasProbeResult && probeResult.unavailable;
  const isCheckingBackendAvailability = !isBackendUnavailable && !hasProbeResult;
  const copy = ERROR_COPY[getPathLocale(pathname)];
  const handleRetry = useCallback(() => {
    startRetry(() => retry());
  }, [retry, startRetry]);

  // ── Logging — PII-safe en prod ────────────────────────────────────
  //
  // ⚠️ **Panne backend attendue** — le panneau global porte le diagnostic
  //    et la reprise. Ne pas journaliser l'ApiError avec `console.error` :
  //    en développement, cela déclenche l'overlay Next.js par-dessus l'UI.
  //
  // ⚠️ **`error.message` peut contenir de la PII** (emails, IDs, noms
  //    d'org). En prod, on ne logue QUE le `digest` (hash opaque
  //    Next.js) qui permet de retrouver le log complet côté serveur
  //    sans exposer la donnée client.
  useEffect(() => {
    if (hasProbeResult) return;

    let isCancelled = false;
    const reportUnexpectedError = () => {
      if (isDev) {
        console.error('[guc:ui] locale error:', error);
      } else {
        console.error('[guc:ui] locale error digest=', error.digest);
      }
    };
    const classifyError = async () => {
      // La requête métier peut expirer alors que /health/live répond encore
      // (par exemple si la base de données est lente ou inaccessible). Il
      // faut classer l'erreur d'origine avant de sonder uniquement le process
      // API, sinon un timeout de session est journalisé comme erreur UI et
      // déclenche l'overlay de développement Next.js.
      if (isBackendUnavailableError(error)) {
        if (isCancelled) return;
        notifyBackendUnavailable(getErrorCorrelationId(error) ?? null, homeHref, retry);
        setProbeResult({ error, unavailable: true });
        console.warn(
          '[guc:ui] backend unavailable; recovery actions are available.',
          error.digest ?? 'no-error-digest',
        );
        return;
      }

      try {
        await checkBackendLiveness(2_500);
        if (isCancelled) return;
        setProbeResult({ error, unavailable: false });
        reportUnexpectedError();
      } catch (probeError) {
        if (isCancelled) return;
        if (isBackendUnavailableError(probeError)) {
          notifyBackendUnavailable(
            getErrorCorrelationId(probeError) ?? null,
            homeHref,
            handleRetry,
          );
          setProbeResult({ error, unavailable: true });
          console.warn(
            '[guc:ui] backend unavailable; recovery actions are available.',
            error.digest ?? 'no-error-digest',
          );
          return;
        }

        setProbeResult({ error, unavailable: false });
        reportUnexpectedError();
      }
    };

    void classifyError();
    return () => {
      isCancelled = true;
    };
  }, [error, handleRetry, hasProbeResult, homeHref, isDev]);

  if (isCheckingBackendAvailability || isBackendUnavailable) {
    return (
      <main
        aria-busy={isCheckingBackendAvailability}
        className="bg-background flex min-h-svh items-center justify-center"
      >
        {isCheckingBackendAvailability && (
          <Spinner size="md" ariaLabel={copy.checkingAvailability} />
        )}
      </main>
    );
  }

  // ── Signature de copie (différente dev/prod) ──────────────────────
  //
  // ⚠️ **Dev** : message + stack + digest → support technique peut
  //    débugger immédiatement.
  // ⚠️ **Prod** : digest SEUL → permet de référencer l'incident sans
  //    copier de PII dans le presse-papier.
  const copySignature = isDev
    ? [
        `Message: ${error.message}`,
        error.digest ? `Digest: ${error.digest}` : null,
        `Date: ${new Date().toISOString()}`,
        error.stack ? `\nStack:\n${error.stack}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    : (error.digest ?? 'unknown-error');

  return (
    <div className="bg-background flex min-h-svh flex-col items-center justify-center">
      {/* ══════════════════════════════════════════════════════════════
       *  MAIN — contenu d'erreur animé
       * ══════════════════════════════════════════════════════════════ */}
      <main
        aria-labelledby="error-title"
        className="flex flex-1 items-center justify-center px-4 py-6 sm:py-4"
      >
        <motion.div
          initial={initial}
          animate="visible"
          variants={containerVariants}
          className="w-full max-w-lg space-y-8 text-center"
        >
          {/* ── Illustration d’erreur ───────────────────────────── */}
          <motion.div variants={illustrationVariants} className="flex justify-center">
            <Image
              src="/illustrations/error.png"
              alt=""
              width={1388}
              height={980}
              fetchPriority="high"
              draggable={false}
              className="h-auto max-h-48 w-full max-w-[16rem] select-none object-contain sm:max-h-56 sm:max-w-[18rem]"
            />
          </motion.div>

          {/* ── Titre + description ──────────────────────────────── */}
          <motion.div variants={itemVariants} className="space-y-3">
            <h1
              id="error-title"
              role="alert"
              className="text-foreground text-2xl font-semibold tracking-tight"
            >
              {copy.title}
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {isDev ? copy.development : copy.production}
            </p>

            <pre className="text-destructive overflow-x-auto whitespace-pre-wrap font-mono text-xs">
              {error.message}
            </pre>
          </motion.div>

          {/* ── Panneau détails — dev (full) ou prod (digest) ────── */}
          <motion.div variants={itemVariants} className="w-full">
            {isDev ? (
              // DEV : details collapsible avec message + stack + copy
              <details className="group w-full rounded-md text-left">
                <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center justify-between gap-2 px-4 py-3 text-sm font-medium transition-colors">
                  <span className="flex items-center gap-2">
                    <HugeiconsIcon
                      icon={ArrowDown01Icon}
                      className="size-4 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                    {copy.technicalDetails}
                  </span>
                  {error.digest && (
                    <code className="text-muted-foreground/70 font-mono text-xs">
                      {error.digest}
                    </code>
                  )}
                </summary>
                <div className="border-border space-y-3 border-t px-4 py-3">
                  <div>
                    <p className="text-muted-foreground mb-1 text-xs font-semibold uppercase tracking-wide">
                      {copy.message}
                    </p>
                    <pre className="text-destructive overflow-x-auto whitespace-pre-wrap font-mono text-xs">
                      {error.message}
                    </pre>
                  </div>
                  {error.stack && (
                    <div>
                      <p className="text-muted-foreground mb-1 text-xs font-semibold uppercase tracking-wide">
                        {copy.stackTrace}
                      </p>
                      <pre className="text-muted-foreground bg-background/50 max-h-48 overflow-auto whitespace-pre-wrap rounded-sm p-2 font-mono text-[11px]">
                        {error.stack}
                      </pre>
                    </div>
                  )}
                  <div className="flex justify-end">
                    <CopyButton
                      value={copySignature}
                      variant="outline"
                      size="sm"
                      label={copy.copyForSupport}
                    />
                  </div>
                </div>
              </details>
            ) : (
              // PROD : bloc compact avec digest + copy
              error.digest && (
                <div className="border-border bg-muted/30 flex items-center justify-between gap-3 rounded-md border px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">{copy.reference}&nbsp;</span>
                    <code className="text-foreground font-mono text-xs">{error.digest}</code>
                  </div>
                  <CopyButton value={copySignature} variant="ghost" size="icon-sm" />
                </div>
              )
            )}
          </motion.div>

          {/* ── Trois CTAs ───────────────────────────────────────── */}
          <motion.div
            variants={itemVariants}
            className="flex flex-col gap-2 sm:flex-row sm:justify-center"
          >
            <button
              type="button"
              onClick={handleRetry}
              disabled={isRetrying}
              className="bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring/20 focus-visible:border-ring inline-flex h-11 items-center justify-center gap-2 rounded-md px-5 text-sm font-medium shadow-sm transition-all hover:shadow-md focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-60"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRetrying ? 'size-4 motion-safe:animate-spin' : 'size-4'}
                strokeWidth={2}
                aria-hidden="true"
              />
              {copy.retry}
            </button>
            <Link
              href={homeHref}
              className="border-border bg-background hover:bg-muted/50 focus-visible:ring-ring/20 focus-visible:border-ring inline-flex h-11 items-center justify-center gap-2 rounded-md border px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2"
            >
              <HugeiconsIcon
                icon={Home01Icon}
                className="size-4"
                strokeWidth={2}
                aria-hidden="true"
              />
              {copy.home}
            </Link>
          </motion.div>
        </motion.div>
      </main>
    </div>
  );
}

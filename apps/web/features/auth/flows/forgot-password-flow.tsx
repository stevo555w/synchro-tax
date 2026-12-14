/**
 * Rôle : **Flow de demande de reset** — orchestre le
 * `<ForgotPasswordForm>` avec le hook `usePasswordResetRequest`.
 *
 * **Flow — 2 états** :
 *
 *   1. **Formulaire** — l'utilisateur saisit email/phone, soumet.
 *   2. **Confirmation** — après succès (`request.isSuccess`), affiche
 *      un panneau de confirmation. Si le contact n'est pas vérifié,
 *      le bouton ouvre `/verify` et conserve l'intention de reset ;
 *      sinon, il ouvre `/password/reset`.
 *      Un lien d'inscription reste visible sans condition pour ne pas
 *      révéler si l'adresse saisie correspond à un compte.
 *
 * Le panneau et son message restent génériques : ils ne confirment ni
 * l'existence du compte ni l'acceptation d'un message par le fournisseur.
 * `nextStep` sert uniquement à router l'étape de saisie du code.
 *
 * Le `linkWatchId` opaque de la réponse est conservé avec le contexte OTP.
 * Si le lien est ouvert sur un autre appareil, le serveur notifie l'écran
 * code sans transmettre le reset token : le poste redemande alors un code
 * et le parcours téléphone peut continuer indépendamment.
 *
 * ⚠️ **État `lastSubmitted`** — nécessaire pour 2 raisons :
 *      - construire l'URL de reset-password (`?email=` ou `?phone=`) ;
 *      - afficher le bon message de confirmation.
 *    `usePasswordResetRequest` n'expose PAS les variables du dernier
 *    appel via `onSuccess` (seulement `data`), donc le flow les
 *    capture en amont.
 *
 * ⚠️ **`request.reset()` au changeContact** — remet l'état
 *    mutation à `idle` et le state `lastSubmitted` à `null` →
 *    retour au formulaire. L'utilisateur peut essayer un autre
 *    contact sans recharger la page.
 *
 * ⚠️ **Navigation `/password/reset?email=...`** — l'URL porte le
 *    contact. La page password/reset est un Server Component qui
 *    lit `searchParams.email` et le passe au flow reset en props.
 *    Pas de state global, pas de sessionStorage — l'email/phone
 *    n'est PAS un secret (l'utilisateur vient de le taper).
 *
 * ⚠️ **Pas de session, pas de cookie** — `usePasswordResetRequest`
 *    n'établit AUCUNE session. Le user reste anonyme tant qu'il
 *    n'a pas terminé le reset + re-login.
 *
 * Dépend de :
 *   - `next/navigation` (`useRouter`, `useSearchParams`)
 *   - `react` (`Suspense`, `useState`, `useCallback`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/components/auth/forgot-password-form`
 *     (`ForgotPasswordForm`)
 *   - `@/features/auth/hooks/auth/use-password-reset`
 *     (`usePasswordResetRequest`)
 *   - `@/lib/api/errors` (`toApiError`, `getErrorMessage`)
 *   - `@workspace/contracts` (`PasswordResetRequest`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/password/forgot/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowRight01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PasswordResetRequest, PasswordResetRequestResponse } from '@workspace/contracts';

import type { FormAlertValue } from '@/components/form/form-alert';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { usePasswordResetRequest } from '@/features/auth/hooks/auth/use-password-reset';
import {
  clearChallengeSession,
  createPasswordResetCodeChallenge,
  storeChallengeSession,
} from '@/lib/auth/challenge';
import { ErrorCode, toApiError } from '@/lib/api/errors';
import { FormActions } from '@/components/form/form-actions';
import { Link, useRouter } from '@/i18n/navigation';
import { authPaths } from '@/lib/constants/routes';
import type { PublicOrganizationLookup } from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<ForgotPasswordFlow>`.
 *
 * ⚠️ **Organisation facultative** — la recherche du compte reste
 *    globale, tandis que le slug du portail est conservé sur les
 *    étapes de vérification et de réinitialisation.
 */
export interface ForgotPasswordFlowProps {
  /** Branding du portail à conserver sur toutes les étapes de récupération. */
  organization?: PublicOrganizationLookup;
}

interface StoredResetConfirmation {
  contact: PasswordResetRequest;
  response: PasswordResetRequestResponse;
  contactVerified?: boolean;
  savedAt: number;
}

const RESET_CONFIRMATION_STORAGE_KEY = 'guc.auth.password-reset-confirmation';
const RESET_CONFIRMATION_TTL_MS = 30 * 60_000;
const subscribeToNothing = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function isStoredResetConfirmation(value: unknown): value is StoredResetConfirmation {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  const contact = record.contact;
  const response = record.response;

  if (typeof contact !== 'object' || contact === null) return false;
  if (typeof response !== 'object' || response === null) return false;

  const contactRecord = contact as Record<string, unknown>;
  const responseRecord = response as Record<string, unknown>;
  const hasEmail = typeof contactRecord.email === 'string' && contactRecord.email.length > 0;
  const hasPhone =
    typeof contactRecord.phoneE164 === 'string' && contactRecord.phoneE164.length > 0;

  return (
    hasEmail !== hasPhone &&
    responseRecord.ok === true &&
    (responseRecord.nextStep === 'verify_contact' ||
      responseRecord.nextStep === 'reset_password') &&
    (record.contactVerified === undefined || typeof record.contactVerified === 'boolean') &&
    typeof responseRecord.linkWatchId === 'string' &&
    typeof responseRecord.challengeExpiresAt === 'string' &&
    typeof responseRecord.resendAvailableAt === 'string' &&
    typeof record.savedAt === 'number' &&
    Number.isFinite(record.savedAt) &&
    record.savedAt <= Date.now() &&
    Date.now() - record.savedAt <= RESET_CONFIRMATION_TTL_MS
  );
}

function readStoredResetConfirmation(): StoredResetConfirmation | null {
  try {
    const raw = window.sessionStorage.getItem(RESET_CONFIRMATION_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (isStoredResetConfirmation(parsed)) return parsed;

    window.sessionStorage.removeItem(RESET_CONFIRMATION_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

function storeResetConfirmation(confirmation: StoredResetConfirmation): void {
  try {
    window.sessionStorage.setItem(RESET_CONFIRMATION_STORAGE_KEY, JSON.stringify(confirmation));
  } catch {
    // Confirmation persistence is best-effort; challenge validation stays server-side.
  }
}

function clearStoredResetConfirmation(): void {
  try {
    window.sessionStorage.removeItem(RESET_CONFIRMATION_STORAGE_KEY);
  } catch {
    // sessionStorage may be unavailable in restricted browser contexts.
  }
}

function getCodePath(
  contact: PasswordResetRequest,
  response: PasswordResetRequestResponse,
  organizationSlug?: string,
): string {
  const params = new URLSearchParams();
  if (contact.email) params.set('email', contact.email);
  if (contact.phoneE164) params.set('phone', contact.phoneE164);
  if (organizationSlug) params.set('org', organizationSlug);

  if (response.nextStep === 'verify_contact') {
    params.set('next', 'password-reset');
    params.set('delivery', 'queued');
    params.set('watch_id', response.linkWatchId);
    params.set('expires_at', response.challengeExpiresAt);
    params.set('resend_at', response.resendAvailableAt);
    return `/verify?${params.toString()}`;
  }

  return `/password/reset?${params.toString()}`;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow de demande de reset — lecture des paramètres URL, form et panneau
 * de confirmation. Le composant interne qui lit `useSearchParams()` est
 * enveloppé dans `Suspense` pour respecter le rendu de l'App Router.
 *
 * @example
 *   ```tsx
 *   <ForgotPasswordFlow />
 *   ```
 */
export function ForgotPasswordFlow({ organization }: ForgotPasswordFlowProps) {
  return (
    <Suspense fallback={<ForgotPasswordFlowSkeleton />}>
      <ForgotPasswordFlowInner organization={organization} />
    </Suspense>
  );
}

function ForgotPasswordFlowSkeleton() {
  const t = useTranslations('auth.forgotPassword');

  return (
    <div className="flex justify-center py-12" role="status" aria-busy="true">
      <p className="text-muted-foreground text-sm">{t('loading')}</p>
    </div>
  );
}

function ForgotPasswordFlowInner({ organization }: ForgotPasswordFlowProps) {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get('email') ?? undefined;
  const initialPhoneE164 = searchParams.get('phone') ?? undefined;
  const organizationSlug = organization?.slug ?? searchParams.get('org') ?? undefined;
  const resumeAfterVerification =
    searchParams.get('resume') === '1' && searchParams.get('verified') === '1';
  const router = useRouter();
  const t = useTranslations('auth.forgotPassword');
  const errorsT = useTranslations('auth.errors');
  const isClient = useSyncExternalStore(subscribeToNothing, getClientSnapshot, getServerSnapshot);
  const [initialConfirmation] = useState<StoredResetConfirmation | null>(() =>
    typeof window !== 'undefined' && !resumeAfterVerification
      ? readStoredResetConfirmation()
      : null,
  );

  const [error, setError] = useState<FormAlertValue>(null);
  const [rateLimitedUntil, setRateLimitedUntil] = useState<number | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState<PasswordResetRequest | null>(() => {
    if (resumeAfterVerification) {
      if (initialEmail) return { email: initialEmail };
      if (initialPhoneE164) return { phoneE164: initialPhoneE164 };
    }
    return initialConfirmation?.contact ?? null;
  });
  const [confirmation, setConfirmation] = useState<StoredResetConfirmation | null>(
    initialConfirmation,
  );
  const [isNavigating, startNavigation] = useTransition();
  const resumeTriggeredRef = useRef(false);
  const resumedAfterVerificationRef = useRef(false);
  const shouldCleanResumeUrlRef = useRef(resumeAfterVerification);

  const request = usePasswordResetRequest({
    onSuccess: (data, values) => {
      const savedConfirmation: StoredResetConfirmation = {
        contact: values,
        response: data,
        contactVerified: resumedAfterVerificationRef.current && data.nextStep === 'reset_password',
        savedAt: Date.now(),
      };
      setLastSubmitted(values);
      setConfirmation(savedConfirmation);
      storeResetConfirmation(savedConfirmation);

      if (data.nextStep === 'reset_password') {
        const contact = values.email
          ? { kind: 'email' as const, value: values.email }
          : { kind: 'phone' as const, value: values.phoneE164 ?? '' };
        storeChallengeSession({
          ...createPasswordResetCodeChallenge(contact),
          linkWatchId: data.linkWatchId,
          expiresAt: data.challengeExpiresAt,
          resendAvailableAt: data.resendAvailableAt,
        });
      } else {
        clearChallengeSession('password-reset-code');
      }

      if (shouldCleanResumeUrlRef.current) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.search = '';
        if (organizationSlug) cleanUrl.searchParams.set('org', organizationSlug);
        window.history.replaceState(null, '', `${cleanUrl.pathname}${cleanUrl.search}`);
        shouldCleanResumeUrlRef.current = false;
        resumedAfterVerificationRef.current = false;
      }
    },
    onError: (err) => {
      const apiErr = toApiError(err);
      if (apiErr.problem.code === ErrorCode.AUTH_PASSWORD_RESET_RATE_LIMITED) {
        const retryAfterSeconds = Math.max(1, apiErr.problem.retryAfterSeconds ?? 10 * 60);
        setRateLimitedUntil(Date.now() + retryAfterSeconds * 1000);
        setError(t('rateLimitedNotice'));
        return;
      }

      setError(
        apiErr.problem.code === ErrorCode.AUTH_PASSWORD_LOGIN_UNAVAILABLE
          ? errorsT('passwordResetUnavailable')
          : apiErr,
      );
    },
  });
  const { mutate: requestReset, data: requestData } = request;

  useEffect(() => {
    if (!resumeAfterVerification || resumeTriggeredRef.current) return;
    if (!lastSubmitted) return;

    resumeTriggeredRef.current = true;
    resumedAfterVerificationRef.current = true;
    clearStoredResetConfirmation();
    requestReset(lastSubmitted);
  }, [lastSubmitted, organizationSlug, requestReset, resumeAfterVerification]);

  const handleSubmit = useCallback(
    (values: PasswordResetRequest) => {
      setError(null);
      const isSameResumedContact = values.email
        ? values.email === lastSubmitted?.email
        : values.phoneE164 === lastSubmitted?.phoneE164;
      resumedAfterVerificationRef.current =
        resumedAfterVerificationRef.current && isSameResumedContact;
      clearStoredResetConfirmation();
      setConfirmation(null);
      setLastSubmitted(values);
      request.mutate(values);
    },
    [lastSubmitted, request],
  );

  const handleChangeContact = useCallback(() => {
    request.reset();
    resumeTriggeredRef.current = false;
    resumedAfterVerificationRef.current = false;
    clearStoredResetConfirmation();
    clearChallengeSession('password-reset-code');
    setLastSubmitted(null);
    setConfirmation(null);
    setError(null);
  }, [request]);

  const handleEnterCode = useCallback(() => {
    const contact = confirmation?.contact ?? lastSubmitted;
    const response = confirmation?.response ?? requestData;
    if (!contact || !response) return;

    if (response.nextStep === 'verify_contact') {
      clearChallengeSession('verify');
    }
    clearStoredResetConfirmation();
    startNavigation(() => router.push(getCodePath(contact, response, organizationSlug)));
  }, [confirmation, lastSubmitted, organizationSlug, requestData, router]);

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAT 2 — CONFIRMATION (mutation succès)
  // ══════════════════════════════════════════════════════════════════════════

  if (!isClient) {
    return <ForgotPasswordFlowSkeleton />;
  }

  if (confirmation && lastSubmitted) {
    const showVerifiedMessage =
      confirmation.contactVerified === true && confirmation.response.nextStep === 'reset_password';

    return (
      <div className="flex flex-col gap-8">
        <header className="space-y-3 text-left">
          <div className="inline-flex size-12 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950/40">
            <HugeiconsIcon
              icon={CheckmarkCircle02Icon}
              className="size-6 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          </div>
          <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
            {showVerifiedMessage ? t('sent.verifiedEyebrow') : t('sent.eyebrow')}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">
            {showVerifiedMessage ? t('sent.verifiedTitle') : t('sent.title')}
          </h1>
          <p className="text-muted-foreground max-w-sm text-sm">
            {showVerifiedMessage
              ? t('sent.verifiedDescription')
              : lastSubmitted.email
                ? t('sent.descriptionEmail', { email: lastSubmitted.email })
                : t('sent.descriptionPhone', {
                    phone: lastSubmitted.phoneE164 ?? '',
                  })}
          </p>
        </header>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isNavigating) handleEnterCode();
          }}
        >
          <FormActions
            submitLabel={t('sent.enterCode')}
            pendingLabel={t('sent.enterCode')}
            isPending={isNavigating}
            fullWidth
            submitIcon={ArrowRight01Icon}
            submitClassName="h-12 rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
          >
            <p className="text-muted-foreground text-center text-sm">
              <button
                type="button"
                onClick={handleChangeContact}
                disabled={isNavigating}
                className="text-primary font-medium underline-offset-4 transition-colors hover:underline disabled:cursor-not-allowed"
              >
                {t('sent.changeContact')}
              </button>
            </p>
            <p className="text-muted-foreground text-center text-sm">
              {t('registerPrompt')}{' '}
              <Link
                href={
                  organization ? authPaths.registerByOrg(organization.slug) : authPaths.register
                }
                className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
              >
                {t('registerLink')}
              </Link>
            </p>
          </FormActions>
        </form>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAT 1 — FORMULAIRE
  // ══════════════════════════════════════════════════════════════════════════

  return (
    <ForgotPasswordForm
      organization={organization}
      onSubmit={handleSubmit}
      isPending={request.isPending}
      error={error}
      rateLimitedUntil={rateLimitedUntil}
      onDismiss={() => setError(null)}
      initialEmail={initialEmail}
      initialPhoneE164={initialPhoneE164}
    />
  );
}

ForgotPasswordFlow.displayName = 'ForgotPasswordFlow';

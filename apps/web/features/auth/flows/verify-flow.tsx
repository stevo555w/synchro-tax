/**
 * Rôle : **Flow de vérification de contact** — orchestre
 * `<VerifyForm>` avec `useVerify` +
 * `useVerifyResend`. **V1.1** :
 *
 *   - **Session guard** — lit `verify` depuis
 *     `sessionStorage` (créée par `register-flow.tsx`). Si absente
 *     MAIS URL a email/phone → fallback compat (backend rejettera
 *     si invalide). Sinon → `<EmptyState title="Lien invalide">`.
 *   - **Countdown + Renvoyer** — passe `challengeExpiresAt` /
 *     `resendAvailableAt` au form, gère `useVerifyResend`.
 *   - **Resend met à jour le cooldown + l'expiration** en session
 *     (le backend crée un NOUVEAU challenge à chaque resend).
 *
 * **Session guard — V1.1** :
 *
 *   1. **Priorité session** — `readChallengeSession('verify')`
 *      retourne `{ contacts, expiresAt, resendAvailableAt }` si
 *      présent ET non expiré. Utilise ces valeurs.
 *   2. **Fallback URL** — si session absente MAIS `?email=` ou
 *      `?phone=` présent, construit et enregistre le contexte local
 *      du challenge, sans en faire une preuve backend.
 *   3. **Contexte repris** — `next`, `from`, `org` et `watch_id` sont
 *      conservés dans la session pour survivre au changement de langue
 *      et au rechargement.
 *   4. **Ni session ni URL** → `<EmptyState>` avec lien de retour
 *      vers `/register` (PAS de redirect — le user peut vouloir
 *      revenir en arrière).
 *
 * ⚠️ **Pas de redirect sur "no contact"** — si l'URL est cassée
 *    (ni session ni contact), on affiche un `<EmptyState>` avec un
 *    CTA clair vers le parcours d'inscription.
 *
 * ⚠️ **Fallback URL — pourquoi le garder** — les anciens flows
 *    register et le parcours mot de passe oublié transmettent le
 *    contact dans l'URL. On ne peut PAS exiger une session locale.
 *
 * ⚠️ **Clear session sur succès** — `useVerify.onSuccess`
 *    clear la session `verify` AVANT la redirection (le
 *    hook appelle `options.onSuccess` PUIS navigue vers
 *    `/login?email=...&org=...`). Résultat : après vérification
 *    réussie, un `router.back()` ne peut pas rejouer `/verify`
 *    (session absente → EmptyState).
 *
 * ⚠️ **Resend — met à jour expiresAt AUSSI** — chaque appel
 *    `resend` crée un NOUVEAU `verification_challenge` côté backend.
 *    Le nouveau challenge a une nouvelle `expiresAt` (TTL 10 min
 *    frais) + un nouveau `resendAvailableAt` (cooldown 60 s). Le
 *    backend retourne les deux échéances exactes; on les met à jour
 *    dans la session storage.
 *
 * ⚠️ **`isBooting` — SSR-safe** — au premier render, `sessionStorage`
 *    n'est pas encore lu (SSR). On affiche un loader tant que
 *    `readChallengeSession` n'a pas tourné côté client. Évite un
 *    flash d'EmptyState suivi du form.
 *
 * ⚠️ **Session liée au contact** — une session existante est prioritaire
 *    si les contacts fournis dans l'URL lui correspondent. Si le contact
 *    diffère, le contexte URL remplace l'ancienne session pour éviter
 *    d'afficher le contact d'un précédent parcours.
 *
 * Dépend de :
 *   - `next/navigation` (`useRouter`)
 *   - `react` (`useCallback`, `useEffect`, `useState`)
 *   - `@/components/auth/verify-form`
 *   - `@/components/common/empty-state`
 *   - `@/components/common/loading` (`Spinner`)
 *   - `@/features/auth/hooks/auth/use-verify`
 *     (`useVerify`, `useVerifyResend`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/lib/auth/challenge-session`
 *     (`readChallengeSession`, `storeChallengeSession`,
 *     `clearChallengeSession`, `VerifyChallenge`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/verify/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0024_organization_marketplace` (org context via `orgSlug`)
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import type { PublicOrganizationLookup } from '@workspace/contracts';
import { useTranslations } from 'next-intl';

import type { FormAlertValue } from '@/components/form/form-alert';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { VerifyForm, type VerifyFormValues } from '@/components/auth/verify-form';
import { EmptyState } from '@/components/common/empty-state';
import { Spinner } from '@/components/common/loading';
import { useVerify, useVerifyResend } from '@/features/auth/hooks/auth/use-verify';
import { useVerificationLinkWatch } from '@/features/auth/hooks/auth/use-verification-link-watch';
import { Link } from '@/i18n/navigation';
import {
  clearChallengeSession,
  readChallengeSession,
  storeChallengeSession,
  type VerifyChallenge,
} from '@/lib/auth/challenge';
import { toApiError } from '@/lib/api/errors';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * TTL par défaut du challenge quand on est en fallback URL (legacy)
 * — aligné sur le backend (10 min).
 */
/**
 * Cooldown par défaut du bouton Renvoyer en fallback URL (60 s).
 */
const LEGACY_RESEND_COOLDOWN_MS = 60_000;

/**
 * Vérifie qu'une string est un ISO 8601 valide.
 *
 * @internal
 */
function isValidIso(value: string | undefined): value is string {
  if (!value) return false;
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<VerifyFlow>`.
 *
 * ⚠️ **`email` et `phoneE164` — fallback URL** — la session storage
 *    reste prioritaire, mais les contacts de l'URL permettent aussi
 *    de reprendre le parcours mot de passe oublié après validation.
 */
export interface VerifyFlowProps {
  /** Email du compte (fallback URL — `?email=`). */
  email?: string;
  /** Téléphone E.164 (fallback URL — `?phone=`). */
  phoneE164?: string;
  /** Organisation cible (branding + liens retour register). */
  organization?: PublicOrganizationLookup;
  /** Slug conservé même si le lookup du branding n'a pas abouti. */
  organizationSlug?: string;
  /**
   * `true` si l'utilisateur arrive depuis `/login` (cas
   * `pending_verification`). Transmis au form pour adapter le
   * header (« Activez votre compte » au lieu de « Vérifiez votre
   * compte »).
   *
   * ⚠️ **N'affecte PAS le flow** — seule la présentation change.
   *    Le submit, le resend et les erreurs restent identiques.
   */
  fromLogin?: boolean;
  /** `true` si la livraison du code attend son traitement par le worker. */
  deliveryQueued?: boolean;
  /** `true` si le worker a épuisé les tentatives de livraison. */
  deliveryFailed?: boolean;
  /**
   * Retourner au reset après vérification au lieu du login. Le formulaire
   * utilise cette valeur pour proposer la modification du contact vers
   * `/password/forgot`.
   */
  returnToPasswordReset?: boolean;
  /** UUID opaque de suivi remis avec la demande initiale de vérification. */
  linkWatchId?: string;
  /** Autres UUID de suivi, notamment inscription email + téléphone. */
  linkWatchIds?: string[];

  /**
   * ISO 8601 — cooldown initial du bouton « Renvoyer ». Utilisé lors
   * de la création d'un contexte depuis l'URL si aucune session
   * correspondante n'existe.
   *
   * ⚠️ **Ignoré si une session `verify` correspond au contact** — la
   *    session storage conserve alors son propre `resendAvailableAt`.
   *
   * ⚠️ **Format attendu** — ISO 8601 UTC (`2026-06-01T10:01:00.000Z`).
   *    Si invalide, on fallback sur `now + 60s` (défense).
   */
  initialResendAt?: string;
  /** ISO 8601 — expiration exacte du challenge, si fournie par l'API. */
  initialExpiresAt?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow de vérification de contact complet.
 *
 * Les watch IDs permettent de détecter qu'un lien a été validé sur un
 * autre appareil. Le flow reprend alors le reset demandé ou redirige
 * vers la connexion après l'activation d'un compte.
 *
 * @example Cas nominal (session storage présente)
 *   ```tsx
 *   // register-flow a stocké { contacts, expiresAt, resendAvailableAt }
 *   <VerifyFlow organization={org} />
 *   ```
 *
 * @example Fallback URL (compat backward)
 *   ```tsx
 *   // /verify?email=amina@example.cm (ancien flow, persisté au mount)
 *   <VerifyFlow email="amina@example.cm" />
 *   ```
 *
 * @example Aucun contact (lien cassé)
 *   ```tsx
 *   <VerifyFlow />
 *   // → affiche <EmptyState title="Lien invalide" />
 *   ```
 */
export function VerifyFlow({
  email,
  phoneE164,
  organization,
  organizationSlug,
  fromLogin = false,
  deliveryQueued = false,
  deliveryFailed = false,
  returnToPasswordReset = false,
  linkWatchId,
  linkWatchIds,
  initialResendAt,
  initialExpiresAt,
}: VerifyFlowProps) {
  const router = useRouter();
  const transitionsT = useTranslations('common.authTransitions');
  const commonT = useTranslations('common');
  const verifyT = useTranslations('auth.verify');
  const [error, setError] = useState<FormAlertValue>(null);
  const [challenge, setChallenge] = useState<VerifyChallenge | null>(null);
  const [isBooting, setIsBooting] = useState(true);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [deliveryIsQueued, setDeliveryIsQueued] = useState(deliveryQueued);
  const [deliveryHasFailed, setDeliveryHasFailed] = useState(deliveryFailed);
  const flowEmail = challenge?.contacts.email ?? email;
  const flowPhone = challenge?.contacts.phoneE164 ?? phoneE164;
  const flowOrganizationSlug =
    organization?.slug ?? challenge?.organizationSlug ?? organizationSlug;
  const flowFromLogin = challenge?.fromLogin ?? fromLogin;
  const flowReturnToPasswordReset = challenge?.returnToPasswordReset ?? returnToPasswordReset;
  const flowLinkWatchIds = [
    ...new Set([...(challenge?.linkWatchIds ?? []), ...(linkWatchIds ?? [])]),
  ];

  const handleLinkVerified = useCallback(() => {
    const params = new URLSearchParams({ verified: '1' });
    if (flowReturnToPasswordReset) {
      params.set('resume', '1');
      if (flowEmail) params.set('email', flowEmail);
      if (flowPhone) params.set('phone', flowPhone);
      router.replace(`/password/forgot?${params.toString()}`);
      return;
    }

    if (flowEmail) params.set('email', flowEmail);
    if (flowPhone) params.set('phone', flowPhone);
    if (flowOrganizationSlug) params.set('org', flowOrganizationSlug);
    router.replace(`/login?${params.toString()}`);
  }, [flowEmail, flowOrganizationSlug, flowPhone, flowReturnToPasswordReset, router]);

  useVerificationLinkWatch({
    watchId: linkWatchId ?? flowLinkWatchIds[0],
    watchIds: flowLinkWatchIds,
    expiresAt: challenge?.expiresAt ?? initialExpiresAt,
    enabled: Boolean(linkWatchId || flowLinkWatchIds.length),
    onVerified: handleLinkVerified,
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SESSION GUARD (mount)
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **Ordre de priorité** :
  //    1. Session storage (`readChallengeSession` valide TTL + kind),
  //       si ses contacts correspondent à l'URL.
  //    2. Fallback URL (construit et enregistre le contexte local).
  //    3. Ni l'un ni l'autre → `challenge = null` → EmptyState.
  //
  // ⚠️ **Session valide + URL** — les échéances de la session restent
  //    prioritaires; les métadonnées URL manquantes sont fusionnées.
  useEffect(() => {
    const storedSession = readChallengeSession('verify');
    const urlHasContact = Boolean(email || phoneE164);
    const sessionMatchesUrl =
      !urlHasContact ||
      Boolean(
        storedSession &&
        (!email || storedSession.contacts.email === email) &&
        (!phoneE164 || storedSession.contacts.phoneE164 === phoneE164),
      );

    if (storedSession && sessionMatchesUrl) {
      const merged: VerifyChallenge = {
        ...storedSession,
        returnToPasswordReset:
          storedSession.returnToPasswordReset || returnToPasswordReset || undefined,
        fromLogin: storedSession.fromLogin || fromLogin || undefined,
        organizationSlug: organizationSlug ?? storedSession.organizationSlug,
        linkWatchIds: [
          ...new Set([
            ...(storedSession.linkWatchIds ?? []),
            ...(linkWatchId ? [linkWatchId] : []),
            ...(linkWatchIds ?? []),
          ]),
        ],
      };
      // Sync React state with the sessionStorage snapshot on mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setChallenge(merged);
      storeChallengeSession(merged);
      setIsBooting(false);
      return;
    }

    // ── Fallback URL — compat backward ET cas pending_verification ─
    //
    // ⚠️ **2 sources de fallback** :
    //    1. Register legacy (`?email=` / `?phone=`, pas de `resend_at`)
    //       → cooldown = now + 60s, expiresAt = now + 10 min.
    //    2. Login pending (`?email=&resend_at=&from=login`)
    //       → cooldown = resend_at (vient du backend), expiresAt
    //         approximé à resend_at + 9 min (= createdAt + 10 min).
    if (email || phoneE164) {
      // ── Cooldown — priorité `initialResendAt` (vient de /login) ─
      //
      // ⚠️ **Validation runtime** — `initialResendAt` peut être
      //    absent (register legacy) ou invalide (bug URL).
      //    `isValidIso` garantit un fallback propre.
      const resendAtIso: string = isValidIso(initialResendAt)
        ? initialResendAt
        : new Date(Date.now() + LEGACY_RESEND_COOLDOWN_MS).toISOString();

      // ── expiresAt — approximation depuis `resendAt` ─────────────
      //
      // ⚠️ **Formule** — le backend calcule
      //    `resendAvailableAt = challenge.createdAt + 60s`.
      //    Donc `challenge.createdAt = resendAvailableAt - 60s`.
      //    Et `expiresAt = createdAt + TTL(10min)`, soit
      //    `expiresAt = resendAvailableAt - 60s + 600s` =
      //    `resendAvailableAt + 540s` (= +9 min).
      //
      // ⚠️ **Approximation ACCEPTABLE** — si le backend change le
      //    TTL ou le cooldown, la formule casse, MAIS le backend
      //    reste la source de vérité (il rejette avec
      //    `auth.challenge_expired` si le code est expiré). Le
      //    timer est purement UX.
      const approxExpiresIso = isValidIso(initialExpiresAt)
        ? initialExpiresAt
        : new Date(new Date(resendAtIso).getTime() + 9 * 60_000).toISOString();

      const legacy: VerifyChallenge = {
        kind: 'verify',
        challengeSession: '',
        contacts: { email, phoneE164 },
        expiresAt: approxExpiresIso,
        resendAvailableAt: resendAtIso,
        returnToPasswordReset: returnToPasswordReset || undefined,
        fromLogin: fromLogin || undefined,
        organizationSlug,
        linkWatchIds: [
          ...new Set([...(linkWatchId ? [linkWatchId] : []), ...(linkWatchIds ?? [])]),
        ],
      };
      setChallenge(legacy);
      storeChallengeSession(legacy);
      setIsBooting(false);
      return;
    }

    // ── Ni session ni URL → EmptyState ────────────────────────────
    setIsBooting(false);
  }, [
    email,
    fromLogin,
    initialExpiresAt,
    initialResendAt,
    linkWatchId,
    linkWatchIds,
    organizationSlug,
    phoneE164,
    returnToPasswordReset,
  ]);

  // ══════════════════════════════════════════════════════════════════════════
  // HOOK — useVerify (mutation + redirect vers /login)
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **`onSuccess` — clear la session AVANT navigation** — le hook
  //    appelle `options.onSuccess` PUIS fait `router.push('/login?...')`.
  //    Après redirect, un `router.back()` ne peut pas rejouer le
  //    verify (session absente → EmptyState).
  const verify = useVerify({
    returnToPasswordReset: flowReturnToPasswordReset,
    onSuccess: () => {
      clearChallengeSession('verify');
      setIsRedirecting(true);
    },
    onError: (raw) => {
      setError(toApiError(raw));
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // HOOK — useVerifyResend (cooldown + renvoi de code)
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **`onSuccess` met à jour expiresAt + resendAvailableAt** — le
  //    backend crée un NOUVEAU challenge à chaque resend. On récupère
  //    les deux échéances exactes.
  const resend = useVerifyResend({
    onSuccess: (data) => {
      if (challenge) {
        // ── Échéances du nouveau challenge (source backend) ─────────
        const nextExpiresAt = data.challengeExpiresAt;

        const updated: VerifyChallenge = {
          ...challenge,
          expiresAt: nextExpiresAt,
          resendAvailableAt: data.resendAvailableAt,
        };
        setChallenge(updated);
        storeChallengeSession(updated);
      }
      setDeliveryIsQueued(true);
      setDeliveryHasFailed(false);
      // ── Clear l'erreur précédente (le renvoi a réussi) ────────────
      setError(null);
    },
    onError: (raw) => {
      setError(toApiError(raw));
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // HANDLERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Soumission — reset erreur, envoie `{ email|phone, code }` au hook.
   *
   * ⚠️ **`setError(null)` avant mutate** — efface un éventuel message
   *    précédent (`challenge_invalid` après un 1er essai raté).
   *
   * ⚠️ **`orgSlug` préservé** — pour la redirection finale vers
   *    `/login?org=<slug>` si le register était org-scoped. Le hook
   *    `useVerify` l'injecte dans les query params du redirect
   *    post-succès.
   */
  const handleSubmit = useCallback(
    ({ channel, code }: VerifyFormValues) => {
      if (!challenge) return;
      setError(null);

      if (channel === 'email' && challenge.contacts.email) {
        verify.mutate({
          email: challenge.contacts.email,
          code,
          ...(flowOrganizationSlug ? { orgSlug: flowOrganizationSlug } : {}),
        });
      } else if (channel === 'phone' && challenge.contacts.phoneE164) {
        verify.mutate({
          phoneE164: challenge.contacts.phoneE164,
          code,
          ...(flowOrganizationSlug ? { orgSlug: flowOrganizationSlug } : {}),
        });
      }
    },
    [verify, challenge, flowOrganizationSlug],
  );

  /**
   * Renvoyer — reset erreur, envoie `{ email|phone }` au hook resend.
   *
   * ⚠️ **Priorité email puis phone** — si les deux contacts existent,
   *    on renvoie le code par EMAIL (canal par défaut). Le user peut
   *    toujours basculer via le switch et cliquer à nouveau sur
   *    Renvoyer (mais `resendAvailableAt` est partagé — un seul
   *    renvoi possible toutes les 60 s).
   */
  const handleResend = useCallback(() => {
    if (!challenge) return;
    setError(null);
    const next = flowReturnToPasswordReset ? { next: 'password-reset' as const } : {};
    if (challenge.contacts.email) {
      resend.mutate({ email: challenge.contacts.email, ...next });
    } else if (challenge.contacts.phoneE164) {
      resend.mutate({ phoneE164: challenge.contacts.phoneE164, ...next });
    }
  }, [resend, challenge, flowReturnToPasswordReset]);

  // ══════════════════════════════════════════════════════════════════════════
  // RENDU
  // ══════════════════════════════════════════════════════════════════════════

  // ── Loader (premier render, session pas encore lue) ──────────────
  if (isBooting) {
    return (
      <div aria-busy="true" aria-live="polite" className="flex items-center justify-center py-12">
        <Spinner size="lg" ariaLabel={commonT('states.loading')} />
      </div>
    );
  }

  if (isRedirecting) {
    return <FormTransitionStatus label={transitionsT('contactVerified')} />;
  }

  // ── No contact → EmptyState ───────────────────────────────────────
  if (!challenge) {
    return (
      <EmptyState
        title="Lien invalide"
        description="Aucun contact à vérifier. Retournez à l'inscription pour recevoir un nouveau code."
        action={
          <Link
            href={organization ? `/register/${organization.slug}` : '/register'}
            className="text-primary font-medium underline-offset-4 hover:underline"
          >
            Retour à l'inscription
          </Link>
        }
      />
    );
  }

  // ── Form ─────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-6">
      {flowReturnToPasswordReset && (
        <p className="text-muted-foreground text-sm">{verifyT('passwordResetNotice')}</p>
      )}
      <VerifyForm
        email={challenge.contacts.email}
        phoneE164={challenge.contacts.phoneE164}
        organization={organization}
        onSubmit={handleSubmit}
        onResend={handleResend}
        isPending={verify.isPending}
        isResending={resend.isPending}
        challengeExpiresAt={challenge.expiresAt}
        resendAvailableAt={challenge.resendAvailableAt}
        error={error}
        onDismiss={() => setError(null)}
        fromLogin={flowFromLogin}
        deliveryQueued={deliveryIsQueued}
        deliveryFailed={deliveryHasFailed}
        returnToPasswordReset={flowReturnToPasswordReset}
      />
    </div>
  );
}

VerifyFlow.displayName = 'VerifyFlow';

/**
 * Rôle : **Orchestrateur étape 3** du flow password-reset. Lit le
 * `resetToken` depuis **`challenge.ts`** (`sessionStorage` typé,
 * validé TTL + kind), rend `<ResetPasswordForm>` et délègue à
 * `usePasswordResetConfirm`.
 *
 * **Séquence** :
 *   1. Lit `readChallengeSession('password-reset-token')` au mount.
 *      Retourne `{ kind, resetToken, expiresAt }` ou `null`.
 *   2. Si `null` (absent, expiré, corrompu, mauvais kind) → redirect
 *      `/password/forgot` (défensif — l'user a fermé l'onglet, vidé
 *      le storage, ou forgé l'URL).
 *   3. Rend `<ResetPasswordForm>` (2 champs : nouveau + confirmation).
 *   4. Sur submit → `usePasswordResetConfirm.mutate({ resetToken, newPassword })`.
 *   5. Sur succès → le hook `usePasswordResetConfirm.onSuccess`
 *      appelle `clearChallengeSession('password-reset-token')` +
 *      redirect `/login?reset=1`. **Ce flow ne duplique PAS cette
 *      logique.**
 *   6. Sur erreur :
 *      - `auth.reset_token_invalid` (token HMAC expiré/invalide) →
 *        `clearChallengeSession('password-reset-token')` + redirect
 *        `/password/forgot` (refaire l'étape 1 — le token est mort) ;
 *      - autres (`auth.password_weak`, `5xx`, network) → affiche
 *        `err.problem.detail` dans la bannière du form.
 *
 * ⚠️ **Guard d'entrée strict** — sans `resetToken` valide, on ne
 *    rend PAS le form. Le token est la SEULE preuve que l'étape 2
 *    (vérification du code) a réussi. Rendre le form sans token
 *    serait un mensonge UX (le backend rejetterait de toute façon
 *    avec `auth.reset_token_invalid`).
 *
 * ⚠️ **`readChallengeSession` valide DÉJÀ l'expiration** — pas besoin
 *    de comparer `expiresAt` à `Date.now()` manuellement. Le helper
 *    fait :
 *      - storage disponible (SSR-safe) ;
 *      - JSON parse safe ;
 *      - `kind` matche (`password-reset-token`) ;
 *      - `expiresAt` non dépassé → sinon `clearChallengeSession` +
 *        retourne `null`.
 *    Le flow n'a qu'à tester `null`.
 *
 * ⚠️ **Lecture UNIQUE au mount** — le token est lu dans un
 *    `useEffect` au mount. Il n'est PAS passé en prop au form (le
 *    form est présentation pure, il ne voit jamais le token). Le
 *    flow l'injecte dans `mutate()`.
 *
 * ⚠️ **Pas de `router.refresh()`** — la page `/login` (destination
 *    après succès) est un NOUVEAU render RSC. Aucun cache serveur à
 *    invalider (l'user n'est pas authentifié — pas de session à
 *    propager).
 *
 * ⚠️ **`Loading` — état de chargement** — pendant la lecture
 *    initiale (`isChecking === true`), on affiche `<Loading>` du
 *    catalogue commun. Pas de FOUC, pas de flash de redirect avant
 *    que le `useEffect` ne s'exécute.
 *
 * ⚠️ **Nettoyage idempotent** — le hook `usePasswordResetConfirm.onSuccess`
 *    clear la session APRÈS succès, ce flow clear SUR erreur
 *    `reset_token_invalid`. `clearChallengeSession` est idempotent
 *    (no-op si clé absente), donc pas de race dangereuse.
 *
 * Dépend de :
 *   - `next/navigation` (`useRouter`)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useEffect`, `useState`)
 *   - `@/components/common/loading` (`Loading`)
 *   - `@/components/auth/reset-password-form`
 *     (`ResetPasswordForm`)
 *   - `@/features/auth/hooks/auth/use-password-reset`
 *     (`usePasswordResetConfirm`)
 *   - `@/lib/auth/challenge`
 *     (`readChallengeSession`, `clearChallengeSession`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/password/new/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import type { FormAlertValue } from '@/components/form/form-alert';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { Loading } from '@/components/common/loading';
import { usePasswordResetConfirm } from '@/features/auth/hooks/auth/use-password-reset';
import { clearChallengeSession, readChallengeSession } from '@/lib/auth/challenge';
import { toApiError } from '@/lib/api/errors';
import { useRouter } from '@/i18n/navigation';
import type { PublicOrganizationLookup } from '@workspace/contracts';
import { toast } from '@workspace/ui/components/toast';

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

export interface ResetPasswordFlowProps {
  /** Branding du portail conservé pendant la définition du nouveau mot de passe. */
  organization?: PublicOrganizationLookup;
}

/**
 * Flow étape 3 — lit le token via `challenge.ts`, rend le form nouveau
 * mot de passe.
 *
 * @example Page Next.js
 *   ```tsx
 *   // app/[locale]/(auth)/password/new/page.tsx
 *   import { ResetPasswordFlow } from '@/features/auth/flows/reset-password-flow';
 *
 *   export default function Page() {
 *     return <ResetPasswordFlow />;
 *   }
 *   ```
 */
export function ResetPasswordFlow({ organization }: ResetPasswordFlowProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tStates = useTranslations('common.states');
  const tReset = useTranslations('auth.resetPassword');
  const transitionsT = useTranslations('common.authTransitions');

  const fromLink = searchParams.get('from') === 'link';
  const organizationSlug = organization?.slug ?? searchParams.get('org') ?? undefined;
  const forgotHref = organizationSlug
    ? `/password/forgot?org=${encodeURIComponent(organizationSlug)}`
    : '/password/forgot';

  // ── State ────────────────────────────────────────────────────────
  const [error, setError] = useState<FormAlertValue>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [transitionMessage, setTransitionMessage] = useState<string | null>(null);

  // ── Lecture du token au mount (SSR-safe) ─────────────────────────
  //
  // ⚠️ **`readChallengeSession` fait TOUT** :
  //    - guard SSR (`typeof window`) ;
  //    - lecture `sessionStorage` ;
  //    - JSON parse safe ;
  //    - check `kind === 'password-reset-token'` ;
  //    - check `expiresAt > Date.now()` → sinon clear + null.
  //    Le flow n'a qu'à tester `null`.
  //
  // ⚠️ **Pas de dépendance sur `resetToken`** — on ne lit le storage
  //    qu'UNE fois (au mount). Mettre `resetToken` en dep relancerait
  //    l'effet à chaque update et créerait une boucle.
  useEffect(() => {
    const challenge = readChallengeSession('password-reset-token');

    // ── Absent / expiré / kind invalide → retour étape 1 ──────
    if (!challenge) {
      router.replace(forgotHref);
      return;
    }

    // ── Valide — on peut rendre le form ─────────────────────────
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResetToken(challenge.resetToken);
    setIsChecking(false);
  }, [forgotHref, router]);

  // ── Hook de mutation ──────────────────────────────────────────────
  //
  // ⚠️ **`onError` reçoit DÉJÀ un `ApiError`** — le hook
  //    `usePasswordResetConfirm` fait `toApiError(raw)` avant
  //    d'appeler `options.onError?.(err)`. L'appel à `toApiError()`
  //    dans notre callback est idempotent.
  const confirm = usePasswordResetConfirm({
    organizationSlug,
    onSuccess: () => {
      setTransitionMessage(transitionsT('passwordUpdated'));
      toast.add({ type: 'success', description: transitionsT('passwordUpdated') });
    },
    onError: (raw) => {
      const err = toApiError(raw);

      // ── Token invalide/expiré → retour étape 1 ────────────────
      if (err.problem.code === 'auth.reset_token_invalid') {
        clearChallengeSession('password-reset-token');
        setTransitionMessage(transitionsT('redirectingToPasswordReset'));
        router.replace(forgotHref);
        return;
      }

      // ── Autres erreurs (password_weak, 5xx) → bannière ────────
      setError(err);
    },
  });

  // ── Soumission ────────────────────────────────────────────────────
  const handleSubmit = ({ newPassword }: { newPassword: string }) => {
    if (!resetToken) return;
    setError(null);
    confirm.mutate({ resetToken, newPassword });
  };

  // ── État "vérification du token" — pas de FOUC ────────────────────
  if (isChecking || !resetToken) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loading size="lg" label={tStates('loading')} />
      </div>
    );
  }

  if (transitionMessage) {
    return <FormTransitionStatus label={transitionMessage} />;
  }

  // ── Rendu du form ─────────────────────────────────────────────────
  return (
    <ResetPasswordForm
      organization={organization}
      loginHref={organizationSlug ? `/login/${encodeURIComponent(organizationSlug)}` : '/login'}
      onSubmit={handleSubmit}
      isPending={confirm.isPending}
      notice={fromLink ? tReset('contextFromLink') : tReset('contextFromCode')}
      error={error}
      onDismiss={() => setError(null)}
    />
  );
}

ResetPasswordFlow.displayName = 'ResetPasswordFlow';

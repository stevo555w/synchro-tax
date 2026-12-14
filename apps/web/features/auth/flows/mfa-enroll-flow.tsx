/**
 * Rôle : **Flow d'enrôlement MFA (TOTP)** — orchestre les 3 étapes :
 *
 *   1. **`intro`** — pas encore enrôlé. Affiche un écran d'accueil
 *      (« Activer la MFA ») avec un bouton pour démarrer. La mutation
 *      `useMfaEnroll` est déclenchée au clic (PAS au mount — évite
 *      de créer un facteur orphelin si l'utilisateur ferme l'onglet
 *      avant de scanner).
 *
 *   2. **`scanning`** — le facteur a été créé côté backend (`POST
 *      /v1/me/mfa/factors` a réussi), on a `{ factorId, secret,
 *      otpauthUri, recoveryCodes }`. Affiche `<MfaEnrollForm>` avec le
 *      QR + le champ OTP. Sur submit → `useMfaConfirm.mutate({
 *      factorId, code })`.
 *
 *   3. **`done`** — le facteur est confirmé. Affiche les codes de
 *      secours (one-time, retournés par `useMfaEnroll.onSuccess`).
 *      **L'utilisateur DOIT les sauvegarder maintenant** — ils ne
 *      seront PLUS jamais affichés (hashed en DB, régénérables
 *      uniquement par `POST /v1/me/mfa/recovery-codes`).
 *
 * **State machine explicite** — `step: 'intro' | 'scanning' | 'done'`.
 * Toute transition est provoquée par un événement (clic bouton,
 * mutation success) — pas de dérivation implicite depuis les
 * données. Plus lisible et testable.
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que
 *    `login-form`** — la bannière `<FormAlert>` (uniquement sur l'étape
 *    `intro`) est wrappée dans un `<motion.div>` qui anime `height` +
 *    `marginBottom` + `opacity` + `y`. Le `marginBottom` négatif
 *    (`-2rem`) sur l'exit compense le `gap-8` du parent flex : quand
 *    l'alerte collapse à `height: 0`, elle disparaît **sans faire
 *    sauter** le reste du contenu. Le contenu remonte progressivement
 *    au lieu de "téléporter" à la fin du fade.
 *
 *    **Étapes `scanning` et `done`** — délèguent à `<MfaEnrollForm>`
 *    (qui a sa propre bannière animée) ou n'ont pas d'erreur
 *    (étape `done`). Aucune duplication.
 *
 * ⚠️ **Pas de redirect au mount** — l'utilisateur arrive sur
 *    `/me/security/mfa` avec sa session active. Il choisit explicitement
 *    de démarrer l'enrôlement. Un enroll forcé au mount créerait des
 *    facteurs orphelins (fermeture d'onglet, navigation) → pollution
 *    DB + risque de confusion (« j'ai 3 facteurs actifs sans le
 *    vouloir »).
 *
 * ⚠️ **`factorId` — opaque au form** — le form ne connaît PAS
 *    l'ID (c'est un UUID backend). Le flow le garde en state
 *    (`enrollData.factorId`) et l'injecte dans `confirm.mutate()`.
 *
 * ⚠️ **`recoveryCodes` — one-time display** — reçus de
 *    `useMfaEnroll.onSuccess`, gardés en mémoire locale et affichés
 *    en étape `done` après confirmation du facteur. L'utilisateur
 *    doit les copier/sauvegarder avant de quitter.
 *
 * ⚠️ **`error` reset à chaque transition** — `setError(null)` avant
 *    chaque transition (enroll, confirm). Évite qu'un ancien
 *    message reste affiché.
 *
 * ⚠️ **Redirect final** — après confirmation + sauvegarde des
 *    codes, le flow revient à la destination qui l'a ouvert. En mode
 *    facultatif post-inscription, l'utilisateur peut aussi passer
 *    l'étape avant de créer un facteur.
 *
 * ⚠️ **`organization` absent** — MFA est user-scoped (pas
 *    org-scoped). Le branding d'une éventuelle org active est
 *    géré par le layout `(app)/layout.tsx` — pas dans ce flow.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next/navigation` (`useRouter`)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useCallback`, `useState`)
 *   - `@/components/auth/mfa-enroll-form` (`MfaEnrollForm`,
 *     `MfaEnrollFormValues`)
 *   - `@/components/common/copy-button` (`CopyButton`)
 *   - `@/components/form/form-alert` (`FormAlert`, `FormAlertValue`)
 *   - `@/components/form/form-submit-button` (`FormSubmitButton`)
 *   - `@/features/auth/hooks/me/use-mfa-factors`
 *     (`useMfaEnroll`, `useMfaConfirm`)
 *   - `@/lib/api/errors` (`toApiError`)
 *   - `@hugeicons/core-free-icons` (`Shield01Icon`,
 *     `CheckmarkCircle02Icon`, `Alert02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/mfa/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (`mfa_factors`, `recovery_codes`)
 *   - `0019_channels_security` (TOTP secret rotation, recovery codes TTL)
 */

'use client';

import { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Alert02Icon, CheckmarkCircle02Icon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { MfaEnrollForm, type MfaEnrollFormValues } from '@/components/auth/mfa-enroll-form';
import { CopyButton } from '@/components/common/copy-button';
import { FormSubmitButton } from '@/components/form/form-submit-button';
import { useMfaConfirm, useMfaEnroll } from '@/features/auth/hooks/me/use-mfa-factors';
import { Button } from '@workspace/ui/components/button';
import { toApiError } from '@/lib/api/errors';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * État de la state machine.
 *
 *   - `'intro'`    — avant l'enrôlement, écran d'accueil ;
 *   - `'scanning'` — facteur créé, QR + OTP affichés ;
 *   - `'done'`     — facteur confirmé, recovery codes à sauvegarder.
 */
type EnrollStep = 'intro' | 'scanning' | 'done';

/**
 * Données retournées par `useMfaEnroll.onSuccess` — nécessaires au
 * `<MfaEnrollForm>`.
 *
 * ⚠️ **`factorId`** — UUID backend, jamais exposé au form. Le flow
 *    le garde en state et l'injecte dans `useMfaConfirm.mutate()`.
 *
 * ⚠️ **Pas de `recoveryCodes` ici** — ils sont conservés dans le state
 *    séparé `recoveryCodes`, défini par `useMfaEnroll.onSuccess`.
 */
interface EnrollData {
  /** UUID du facteur TOTP créé (pending confirmation). */
  factorId: string;
  /** Secret base32 (affichage manuel). */
  secret: string;
  /** URL `otpauth://` (QR génération locale). */
  otpauthUrl: string;
}

/**
 * Props du `<MfaEnrollFlow>`.
 *
 * ⚠️ **Props facultatives** — `optional` active l'offre post-login;
 *    `returnTo` conserve la destination initiale. Pas d'org context
 *    (MFA user-scoped).
 */
export interface MfaEnrollFlowProps {
  /** Affiche l'action « Passer » pour le parcours post-inscription. */
  optional?: boolean;
  /** Destination de l'utilisateur après la configuration ou son abandon. */
  returnTo?: '/' | '/dashboard';
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow d'enrôlement MFA — 3 étapes (intro → scan → done).
 *
 * @example Page settings
 *   ```tsx
 *   // app/[locale]/(app)/me/security/mfa/page.tsx
 *   <MfaEnrollFlow />
 *   ```
 */
export function MfaEnrollFlow({ optional = false, returnTo = '/' }: MfaEnrollFlowProps) {
  const t = useTranslations('auth.mfaEnroll');
  const router = useRouter();

  // ── State machine ────────────────────────────────────────────────
  const [step, setStep] = useState<EnrollStep>('intro');
  const [enrollData, setEnrollData] = useState<EnrollData | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<FormAlertValue>(null);

  // ══════════════════════════════════════════════════════════════════════════
  // HOOKS — useMfaEnroll + useMfaConfirm
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enrôlement — crée un facteur TOTP en `pending`. Retourne le secret,
   * l'URI otpauth et les codes de secours one-time.
   */
  const enroll = useMfaEnroll({
    onSuccess: (data) => {
      setEnrollData({
        factorId: data.factorId,
        secret: data.secret,
        otpauthUrl: data.otpauthUri,
      });
      setRecoveryCodes(data.recoveryCodes);
      setError(null);
      setStep('scanning');
    },
    onError: (err) => {
      const apiErr = toApiError(err);
      setError(apiErr);
    },
  });

  /**
   * Confirmation — valide le code TOTP saisi. Sur succès →
   * `step='done'`, où les codes reçus à l'enrôlement sont affichés.
   */
  const confirm = useMfaConfirm({
    onSuccess: () => {
      setError(null);
      setStep('done');
    },
    onError: (err) => {
      const apiErr = toApiError(err);
      setError(apiErr);
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // HANDLERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Démarre l'enrôlement — clic sur « Activer la MFA » (step intro).
   */
  const handleStartEnroll = useCallback(() => {
    setError(null);
    enroll.mutate({});
  }, [enroll]);

  /**
   * Soumet le code TOTP — clic sur « Vérifier le code » (step scanning).
   *
   * ⚠️ **`factorId` du state** — le form ne le connaît pas. Le flow
   *    l'injecte dans `mutate()`.
   */
  const handleConfirm = useCallback(
    ({ code }: MfaEnrollFormValues) => {
      if (!enrollData) return;
      setError(null);
      confirm.mutate({
        factorId: enrollData.factorId,
        code,
      });
    },
    [confirm, enrollData],
  );

  /**
   * Termine le flow — clic sur « J'ai sauvegardé mes codes » (step
   * done). Revient à la destination d'origine en mode facultatif,
   * sinon à la page sécurité, puis rafraîchit le rendu serveur.
   */
  const handleFinish = useCallback(() => {
    router.push(optional ? returnTo : '/me/security');
    router.refresh();
  }, [optional, returnTo, router]);

  const handleSkip = useCallback(() => {
    router.push(returnTo);
    router.refresh();
  }, [returnTo, router]);

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER — Étape 1 : INTRO
  // ══════════════════════════════════════════════════════════════════════════

  if (step === 'intro') {
    return (
      <div className="flex flex-col gap-8">
        <header className="space-y-3 text-left">
          <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
            {t('intro.eyebrow')}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{t('intro.title')}</h1>
          <p className="text-muted-foreground max-w-sm text-sm">
            {t(optional ? 'intro.optionalDescription' : 'intro.description')}
          </p>
        </header>

        {/* ════════════════════════════════════════════════════════════════
         *  BANNIÈRE ERREUR ANIMÉE — même pattern que login-form
         *
         *  ⚠️ `height: 0 → 'auto'` + `marginBottom: 0 → -2rem` (exit) —
         *     le `-2rem` compense le `gap-8` du parent flex. Sans ça,
         *     le contenu sauterait de 32 px vers le haut à la fin du fade.
         * ════════════════════════════════════════════════════════════════ */}
        <AnimatePresence initial={false}>
          {error && (
            <motion.div
              key="error"
              initial={{ height: 0, opacity: 0, y: -6 }}
              animate={{ height: 'auto', opacity: 1, y: 0, marginBottom: 0 }}
              exit={{ height: 0, opacity: 0, y: -6, marginBottom: '-2rem' }}
              transition={{
                height: { duration: 0.24, ease: 'easeInOut' },
                marginBottom: { duration: 0.24, ease: 'easeInOut' },
                opacity: { duration: 0.16, ease: 'easeOut' },
                y: { duration: 0.2, ease: 'easeOut' },
              }}
              className="overflow-hidden"
            >
              <FormAlert alert={error} onDismiss={() => setError(null)} />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="border-border bg-muted/30 flex items-start gap-3 rounded-md border p-4">
          <HugeiconsIcon
            icon={Shield01Icon}
            className="text-primary mt-0.5 size-5 shrink-0"
            aria-hidden="true"
          />
          <div className="space-y-1 text-sm">
            <p className="font-medium">{t('intro.benefitTitle')}</p>
            <p className="text-muted-foreground">{t('intro.benefitDescription')}</p>
          </div>
        </div>

        <FormSubmitButton
          type="button"
          isPending={enroll.isPending}
          pendingLabel={t('intro.starting')}
          onClick={handleStartEnroll}
          className="h-12 w-full rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
        >
          {t('intro.start')}
        </FormSubmitButton>
        {optional && (
          <Button
            type="button"
            variant="ghost"
            onClick={handleSkip}
            disabled={enroll.isPending}
            className="w-full"
          >
            {t('intro.skip')}
          </Button>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER — Étape 2 : SCANNING
  // ══════════════════════════════════════════════════════════════════════════

  if (step === 'scanning' && enrollData) {
    return (
      <MfaEnrollForm
        otpauthUrl={enrollData.otpauthUrl}
        secret={enrollData.secret}
        onSubmit={handleConfirm}
        isPending={confirm.isPending}
        error={error}
        onDismiss={() => setError(null)}
      />
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER — Étape 3 : DONE
  // ══════════════════════════════════════════════════════════════════════════

  if (step === 'done') {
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
            {t('done.eyebrow')}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{t('done.title')}</h1>
          <p className="text-muted-foreground max-w-sm text-sm">{t('done.description')}</p>
        </header>

        {recoveryCodes && recoveryCodes.length > 0 && (
          <div className="space-y-3">
            <div className="border-border bg-muted/30 flex items-start gap-3 rounded-md border p-3">
              <HugeiconsIcon
                icon={Alert02Icon}
                className="mt-0.5 size-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
                {t('done.codesWarning')}
              </p>
            </div>

            <div className="border-border bg-background space-y-2 rounded-md border p-4">
              <div className="grid grid-cols-2 gap-2 font-mono text-sm">
                {recoveryCodes.map((code, index) => (
                  <code
                    key={index}
                    className="border-border bg-muted/30 rounded border px-2 py-1.5 text-center tabular-nums"
                  >
                    {code}
                  </code>
                ))}
              </div>
              <div className="flex justify-end pt-2">
                <CopyButton
                  value={recoveryCodes.join('\n')}
                  variant="outline"
                  size="sm"
                  label={t('done.copyAll')}
                />
              </div>
            </div>
          </div>
        )}

        <Button
          type="button"
          onClick={handleFinish}
          className="h-12 w-full rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
        >
          <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden="true" />
          {t('done.finish')}
        </Button>
      </div>
    );
  }

  return null;
}

MfaEnrollFlow.displayName = 'MfaEnrollFlow';

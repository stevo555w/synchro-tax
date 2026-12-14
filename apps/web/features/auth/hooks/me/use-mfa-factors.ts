/**
 * Rôle : **Hooks TanStack Query pour la gestion des facteurs MFA
 * (TOTP)** — couvre les 6 opérations du cycle de vie :
 *
 *   1. **`useMfaFactors()`** (query) — liste des facteurs (confirmés +
 *      pending). Affichée sur `/me/security` (carte « MFA »).
 *
 *   2. **`useMfaEnroll(options?)`** (mutation) — crée un facteur TOTP
 *      en statut `pending`. Retourne le secret, l'URI otpauth et les
 *      codes de secours one-time. **Le facteur n'est PAS actif**
 *      jusqu'à `confirm`.
 *
 *   3. **`useMfaConfirm(options?)`** (mutation) — valide le premier
 *      code TOTP et active le facteur.
 *
 *   4. **`useRevokeMfaFactor(options?)`** (mutation) — révoque un
 *      facteur. Anti-lockout backend (422 `mfa.last_factor`).
 *
 *   5. **`useRecoveryCodes()`** (query) — métadonnées des codes de
 *      secours (count, lastRegeneratedAt — **PAS les codes eux-mêmes**,
 *      hashed en DB).
 *
 *   6. **`useRegenerateRecoveryCodes(options?)`** (mutation) —
 *      régénère les 10 codes de secours. **Invalide les anciens**.
 *
 * **Flow complet — enrôlement** (voir `mfa-enroll-flow.tsx`) :
 *   ```text
 *   1. useMfaEnroll.mutate({}) → { factorId, secret, otpauthUri, recoveryCodes }
 *   2. <MfaEnrollForm> scanne le QR + saisit code TOTP
 *   3. useMfaConfirm.mutate({ factorId, code }) → facteur confirmé
 *   4. Afficher les codes reçus à l'enrôlement → utiliser sauvegarde
 *   5. router.push('/me/security')
 *   ```
 *
 * ⚠️ **`recoveryCodes` — one-time display** — retournés par
 *    `useMfaEnroll.onSuccess` et `useRegenerateRecoveryCodes.onSuccess`.
 *    **Ne JAMAIS les stocker en cache TanStack** — le backend ne les
 *    renvoie qu'une fois (hashed en DB après). Le flow `mfa-enroll-flow`
 *    les garde en `useState` local, affichés au step `'done'` avec un
 *    avertissement visuel. Une fois le flow quitté, ils sont perdus
 *    pour toujours (à régénérer via `useRegenerateRecoveryCodes`).
 *
 * ⚠️ **Invalidations ciblées** — chaque mutation invalide UNIQUEMENT
 *    les clés affectées :
 *      - `useMfaEnroll` → `mfaFactors.all()` + `recoveryCodes.all()`
 *        (nouveau facteur pending + codes émis) ;
 *      - `useMfaConfirm` → `mfaFactors.all()` (facteur activé) ;
 *      - `useRevokeMfaFactor` → `mfaFactors.all()` + `recoveryCodes.all()`
 *        (facteur retiré → codes peut-être invalidés) ;
 *      - `useRegenerateRecoveryCodes` → `recoveryCodes.all()`.
 *    Ne PAS invalider `authKeys.me()` — le profil user n'est pas modifié.
 *
 * ⚠️ **`isPending` par hook** — chaque mutation a son propre
 *    `isPending`. Le flow `mfa-enroll-flow` combine les deux :
 *    `intro` → `enroll.isPending`, `scanning` → `confirm.isPending`,
 *    `done` → aucune mutation en cours. Pas de state global à gérer.
 *
 * ⚠️ **Pas de `setSession` / `setQueryData(authKeys.me())`** — activer
 *    un facteur MFA n'affecte PAS la session courante (le backend
 *    n'invalide PAS les sessions actives après enroll, contrairement
 *    à `changePassword`). Seul le profil a un nouveau facteur, mais
 *    ce n'est pas exposé dans `UserResponse`.
 *
 * ⚠️ **Pas de `router.refresh()` dans les hooks** — c'est le flow
 *    (`mfa-enroll-flow.tsx`) qui appelle `router.refresh()` à la fin
 *    du flow pour re-fetch le RSC. Les hooks sont purement réseau.
 *
 * ⚠️ **Types contractuels** — `EnrollTotpRequest`, `EnrollTotpResponseDto`,
 *    `ConfirmTotpRequest`, `MfaFactorResponseDto`, `RevokeMfaFactorRequest`,
 *    `RecoveryCodesListResponseDto`, `RegenerateRecoveryCodesRequest`,
 *    `RegenerateRecoveryCodesResponseDto` viennent de `@workspace/contracts`.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useQuery`, `useMutation`, `useQueryClient`)
 *   - `@workspace/contracts` (types bodies + responses)
 *   - `@/features/auth/mfa-factors/api` (`mfaFactorsApi`)
 *   - `@workspace/contracts` (`ConfirmTotpResponse`,
 *     `RevokeMfaFactorResponse`)
 *   - `@/lib/api/errors` (`toApiError`, `getErrorMessage`)
 *   - `@/lib/state/query-keys` (`authKeys.mfaFactors`, `authKeys.recoveryCodes`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/page.tsx` — carte MFA (liste + état)
 *   - `app/[locale]/(app)/me/security/mfa/page.tsx` — page d'enrôlement
 *   - `features/auth/flows/mfa-enroll-flow.tsx` — `useMfaEnroll`, `useMfaConfirm`
 *   - `features/auth/components/mfa-factor-list.tsx` — `useMfaFactors`,
 *     `useRevokeMfaFactor`
 *   - `features/auth/components/recovery-codes-section.tsx` —
 *     `useRecoveryCodes`, `useRegenerateRecoveryCodes`
 *
 * Migrations d'origine :
 *   - `0002_identity` (`mfa_factors`, `recovery_codes`)
 *   - `0019_channels_security` (TOTP secret rotation, recovery codes TTL)
 */

'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type {
  ConfirmTotpRequest,
  EnrollTotpRequest,
  EnrollTotpResponseDto,
  MfaFactorResponseDto,
  RecoveryCodesListResponseDto,
  RegenerateRecoveryCodesRequest,
  RegenerateRecoveryCodesResponseDto,
  RevokeMfaFactorRequest,
} from '@workspace/contracts';

import { mfaFactorsApi } from '@/features/auth/mfa-factors/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { authKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES — OPTIONS DES HOOKS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks optionnels de `useMfaEnroll`.
 *
 * ⚠️ **`onSuccess` reçoit le DTO complet** — le caller extrait
 *    `{ id, secret, otpauthUrl, qrCodeUrl? }` pour le flow
 *    d'enrôlement (voir `mfa-enroll-flow.tsx`).
 */
export interface UseMfaEnrollOptions {
  /**
   * Appelé sur succès — AVANT l'invalidation de `authKeys.mfaFactors`.
   * Le caller garde `{ id, secret, otpauthUrl, qrCodeUrl? }` en state
   * local (voir `mfa-enroll-flow.tsx` step `'scanning'`).
   */
  onSuccess?: (data: EnrollTotpResponseDto) => void;
  /**
   * Appelé sur erreur — `ApiError` normalisée. Cas typiques :
   * 409 `mfa.already_enrolled` (1 TOTP actif max par défaut).
   */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels de `useMfaConfirm`.
 */
export interface UseMfaConfirmOptions {
  /**
   * Appelé sur succès — reçoit le facteur MFA confirmé.
   */
  onSuccess?: (data: MfaFactorResponseDto & { recoveryCodes: string[] }) => void;
  /**
   * Appelé sur erreur — cas typiques :
   * 400 `mfa.invalid_code` (code TOTP faux/expiré) ;
   * 404 `mfa.factor_not_found` (ID inconnu) ;
   * 409 `mfa.already_confirmed` (déjà confirmé).
   */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels de `useRevokeMfaFactor`.
 */
export interface UseRevokeMfaFactorOptions {
  /** Appelé sur succès — reçoit `{ ok: true, revoked: boolean }`. */
  onSuccess?: (data: MfaFactorResponseDto) => void;
  /**
   * Appelé sur erreur — cas typiques :
   * 404 `mfa.factor_not_found` ;
   * 422 `mfa.last_factor` (dernier moyen d'auth d'un compte OAuth-only).
   */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels de `useRegenerateRecoveryCodes`.
 */
export interface UseRegenerateRecoveryCodesOptions {
  /**
   * Appelé sur succès — reçoit `{ codes: string[] }` (10 codes).
   *
   * ⚠️ **Invalide les anciens codes** — l'utilisateur DOIT re-sauvegarder
   *    les nouveaux immédiatement.
   */
  onSuccess?: (data: RegenerateRecoveryCodesResponseDto) => void;
  /**
   * Appelé sur erreur — cas typiques :
   * 422 `mfa.not_enrolled` (aucun TOTP confirmé).
   */
  onError?: (error: unknown) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Liste les facteurs MFA du user (confirmés + pending).
 *
 * ⚠️ **`MfaFactorResponseDto[]` — `[]` si aucun facteur** — cas
 *    normal pour un compte jamais enrôlé. La page sécurité affiche
 *    alors la carte « Activer la MFA » au lieu de la liste.
 *
 * ⚠️ **`kind: 'totp'` aujourd'hui** — les champs `sms`, `email`,
 *    `webauthn` sont réservés au contrat mais pas encore implémentés.
 *    Filtrer côté UI si besoin (`factors.filter(f => f.kind === 'totp')`).
 *
 * ⚠️ **Pas de `staleTime` explicite** — hérite du `staleTime: 30_000`
 *    du `QueryProvider`. Les mutations (enroll, confirm, revoke)
 *    invalident le cache → refetch automatique.
 *
 * @returns `UseQueryResult<MfaFactorResponseDto[]>` — `{ data, isLoading, error, refetch }`.
 *
 * @example
 *   ```tsx
 *   const { data: factors = [], isLoading } = useMfaFactors();
 *   if (isLoading) return <Skeleton />;
 *   if (factors.length === 0) return <EnableMfaCard />;
 *   return <MfaFactorList factors={factors} />;
 *   ```
 */
export function useMfaFactors(): UseQueryResult<MfaFactorResponseDto[]> {
  return useQuery<MfaFactorResponseDto[]>({
    // ⚠️ **`authKeys.mfaFactors.list()`** — clé stable (singleton liste).
    //    Utilisée par les mutations enroll/confirm/revoke pour invalider.
    queryKey: authKeys.mfaFactors.list(),

    // ⚠️ **`mfaFactorsApi.list`** — GET `/v1/me/mfa/factors` (session
    //    requise, self-service). Retourne `MfaFactorResponseDto[]`.
    queryFn: () => mfaFactorsApi.list(),
  });
}

/**
 * Charge les métadonnées des codes de secours (count + date de
 * dernière régénération) — **PAS les codes eux-mêmes** (hashed en DB).
 * *

 * ⚠️ **`data.count`** — nombre de codes restants (0 = aucun).
 *    `data.lastRegeneratedAt` — ISO 8601, date de la dernière
 *    régénération. Utilisés par `<RecoveryCodesSection>` pour
 *    afficher l'état.
 *
 * ⚠️ **`data.codes` JAMAIS présent** — la réponse est
 *    `{ count: number, lastRegeneratedAt: string | null }`. Les
 *    codes en clair ne sont accessibles QU'à l'enrôlement
 *    (`useMfaEnroll.onSuccess`) ou à leur régénération
 *    (`useRegenerateRecoveryCodes.onSuccess`).
 *
 * @returns `UseQueryResult<RecoveryCodesListResponseDto>`.
 *
 * @example
 *   ```tsx
 *   const { data } = useRecoveryCodes();
 *   return <p>{data?.count ?? 0} codes de secours restants</p>;
 *   ```
 */
export function useRecoveryCodes(): UseQueryResult<RecoveryCodesListResponseDto> {
  return useQuery<RecoveryCodesListResponseDto>({
    queryKey: authKeys.recoveryCodes.list(),
    queryFn: () => mfaFactorsApi.listRecoveryCodes(),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Enrôle un nouveau facteur TOTP en statut `pending`.
 *
 * ⚠️ **Facteur PENDING** — pas encore actif pour login. Confirmer
 *    via `useMfaConfirm.mutate({ factorId, code })` avec un code TOTP.
 *
 * ⚠️ **Codes de secours one-time** — ils sont émis dès l'enrôlement
 *    et doivent rester dans l'état local du flow jusqu'à leur affichage.
 *
 * ⚠️ **Invalidations ciblées** — la liste des facteurs reflète le
 *    nouveau facteur pending et les métadonnées des codes de secours
 *    reflètent les codes émis. Pas d'invalidation de `authKeys.me()`.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `UseMutationResult<EnrollTotpResponseDto, Error, EnrollTotpRequest>`.
 *
 * @example Flow d'enrôlement
 *   ```tsx
 *   const enroll = useMfaEnroll({
 *     onSuccess: (data) => {
 *       setEnrollData({
 *         factorId: data.factorId,
 *         secret: data.secret,
 *         otpauthUrl: data.otpauthUri,
 *       });
 *       setRecoveryCodes(data.recoveryCodes);
 *       setStep('scanning');
 *     },
 *   });
 *
 *   <Button onClick={() => enroll.mutate({})}>Activer la MFA</Button>
 *   ```
 */
export function useMfaEnroll(
  options: UseMfaEnrollOptions = {},
): UseMutationResult<EnrollTotpResponseDto, Error, EnrollTotpRequest> {
  const queryClient = useQueryClient();

  return useMutation<EnrollTotpResponseDto, Error, EnrollTotpRequest>({
    mutationFn: (body) => mfaFactorsApi.enroll(body),

    onSuccess: (data) => {
      options.onSuccess?.(data);
      // ⚠️ **Invalidation ciblée** — la liste des facteurs reflète le
      //    nouveau facteur pending. `void` = fire-and-forget (le caller
      //    affiche déjà `enroll.isPending`).
      void queryClient.invalidateQueries({
        queryKey: authKeys.mfaFactors.all(),
      });
      void queryClient.invalidateQueries({
        queryKey: authKeys.recoveryCodes.all(),
      });
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-mfa-enroll] erreur:', getErrorMessage(err));
    },
  });
}

/**
 * Valide le premier code TOTP et active le facteur.
 *
 * ⚠️ Le backend renvoie le facteur (`MfaFactorResponseDto`). Les codes
 *    de secours ont été livrés à l'enrôlement (`useMfaEnroll.onSuccess`).
 *
 * ⚠️ **Variables `{ factorId, code }`** — le `factorId` vient du
 *    state du flow (retourné par `useMfaEnroll.onSuccess`), le `code`
 *    vient du form OTP (`<MfaEnrollForm>`).
 *
 * ⚠️ **Invalidation `mfaFactors.all()`** — le facteur passe de
 *    `pending` à `confirmed`. Les métadonnées des codes ont été
 *    invalidées lors de l'enrôlement.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `UseMutationResult<MfaFactorResponseDto, Error, { factorId: string; code: string }>`.
 *
 * @example Confirmation dans le flow
 *   ```tsx
 *   const confirm = useMfaConfirm({
 *     onSuccess: () => {
 *       setStep('done');
 *     },
 *   });
 *
 *   confirm.mutate({ factorId: enrollData.factorId, code: userCode });
 *   ```
 */
export function useMfaConfirm(
  options: UseMfaConfirmOptions = {},
): UseMutationResult<
  MfaFactorResponseDto & { recoveryCodes: string[] },
  Error,
  { factorId: string; code: string }
> {
  const queryClient = useQueryClient();

  return useMutation<
    MfaFactorResponseDto & { recoveryCodes: string[] },
    Error,
    { factorId: string; code: string }
  >({
    mutationFn: ({ factorId, code }) =>
      mfaFactorsApi.confirm(factorId, { code } satisfies ConfirmTotpRequest),

    onSuccess: (data) => {
      options.onSuccess?.(data);
      // Le statut du facteur passe de pending à confirmé.
      void queryClient.invalidateQueries({
        queryKey: authKeys.mfaFactors.all(),
      });
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-mfa-confirm] erreur:', getErrorMessage(err));
    },
  });
}

/**
 * Révoque un facteur MFA (confirmé ou pending).
 *
 * ⚠️ **Anti-lockout backend** — refuse 422 `mfa.last_factor` si c'est
 *    le SEUL facteur d'un compte sans mot de passe (OAuth-only).
 *
 * ⚠️ **Idempotent** — 200 même si déjà révoqué (`revoked: false`).
 *    Ne PAS utiliser cet état pour inférer un bug (comportement
 *    documenté).
 *
 * ⚠️ **Invalidation `mfaFactors.all()` + `recoveryCodes.all()`** —
 *    révoquer un facteur peut invalider les recovery codes associés
 *    (dépend du backend). Les deux queries re-fetchent par sécurité.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `UseMutationResult<RevokeMfaFactorResponse, Error, { factorId: string; reason?: string }>`.
 *
 * @example Bouton « Révoquer » sur la liste
 *   ```tsx
 *   const revoke = useRevokeMfaFactor({
 *     onSuccess: () => toast.success('Facteur révoqué'),
 *   });
 *
 *   <Button onClick={() => revoke.mutate({ factorId: f.id })}>Révoquer</Button>
 *   ```
 */
export function useRevokeMfaFactor(
  options: UseRevokeMfaFactorOptions = {},
): UseMutationResult<MfaFactorResponseDto, Error, { factorId: string; reason?: string }> {
  const queryClient = useQueryClient();

  return useMutation<MfaFactorResponseDto, Error, { factorId: string; reason?: string }>({
    mutationFn: ({ factorId, reason }) =>
      mfaFactorsApi.revoke(factorId, {
        ...(reason ? { reason } : {}),
      } satisfies RevokeMfaFactorRequest),

    onSuccess: (data) => {
      options.onSuccess?.(data);
      void queryClient.invalidateQueries({
        queryKey: authKeys.mfaFactors.all(),
      });
      void queryClient.invalidateQueries({
        queryKey: authKeys.recoveryCodes.all(),
      });
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-revoke-mfa-factor] erreur:', getErrorMessage(err));
    },
  });
}

/**
 * Régénère les 10 codes de secours MFA.
 *
 * ⚠️ **Invalide les ANCIENS codes** — l'utilisateur DOIT re-sauvegarder
 *    les nouveaux. Le backend ne renvoie les codes EN CLAIR qu'UNE
 *    SEULE FOIS (cette réponse).
 *
 * ⚠️ **`data.codes` — one-time display** — le caller DOIT les
 *    afficher immédiatement (dialog modal, copier-coller). Ne PAS
 *    les stocker en cache / localStorage.
 *
 * ⚠️ **Prérequis** — au moins UN facteur TOTP confirmé. Sinon 422
 *    `mfa.not_enrolled` (le caller affiche « Activez d'abord la MFA »).
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `UseMutationResult<RegenerateRecoveryCodesResponseDto, Error, { reason?: string } | void>`.
 *
 * @example Bouton « Régénérer les codes »
 *   ```tsx
 *   const regenerate = useRegenerateRecoveryCodes({
 *     onSuccess: (data) => {
 *       setNewCodes(data.codes);
 *       setDialogOpen(true);
 *     },
 *   });
 *
 *   <Button onClick={() => regenerate.mutate()}>Régénérer</Button>
 *   ```
 */
export function useRegenerateRecoveryCodes(
  options: UseRegenerateRecoveryCodesOptions = {},
): UseMutationResult<RegenerateRecoveryCodesResponseDto, Error, { reason?: string } | void> {
  const queryClient = useQueryClient();

  return useMutation<RegenerateRecoveryCodesResponseDto, Error, { reason?: string } | void>({
    mutationFn: (vars) =>
      mfaFactorsApi.regenerateRecoveryCodes((vars ?? {}) satisfies RegenerateRecoveryCodesRequest),

    onSuccess: (data) => {
      options.onSuccess?.(data);
      // ⚠️ **Invalidation ciblée** — seule la query recoveryCodes change
      //    (les facteurs restent identiques).
      void queryClient.invalidateQueries({
        queryKey: authKeys.recoveryCodes.all(),
      });
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-regenerate-recovery-codes] erreur:', getErrorMessage(err));
    },
  });
}

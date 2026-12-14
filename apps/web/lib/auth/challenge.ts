/**
 * Rôle : **Contract "challenge session"** — preuve, stockée en
 * `sessionStorage`, qu'un challenge OTP a été ÉMIS par le backend
 * (code envoyé par email/SMS, challengeToken signé HMAC, resetToken
 * après vérification).
 *
 * **Pourquoi ce module existe** — Sans lui, n'importe qui peut
 * naviguer vers `/password/reset?email=victim@example.com` ou
 * `/mfa?token=fake` et voir le formulaire. Même si le backend rejette
 * tout code invalide, l'UX est mauvaise (formulaire trompeur) et
 * certaines pages comme `/password/new` ne PEUVENT PAS afficher leur
 * form sans un `resetToken` valide en session. Ce module formalise ce
 * contrat :
 *
 *   1. **Étape 1** (`POST /request`, `POST /register`, `POST /login`
 *      sur MFA) → backend retourne un jeton signé (HMAC) qui PROUVE
 *      qu'un challenge a été créé. **Même shape que le compte existe
 *      ou non** (anti-énumération).
 *   2. **Frontend stocke** le jeton dans `sessionStorage` (portée
 *      onglet, PAS de fuite Referer/historique, PAS de persistance
 *      cross-session).
 *   3. **Étape 2** (`/password/reset`, `/mfa`, `/verify`)
 *      → lit le jeton, valide sa forme + TTL, garde la page sinon
 *      redirect vers l'étape 1.
 *   4. **Après succès** → clear le jeton (idempotence), stocke le
 *      jeton suivant (ex. `resetToken` après `verify-code`).
 *
 * **4 kinds de challenge session** :
 *
 *   - **`'verify'`** — créé après register. Contient
 *     `challengeSession` (HMAC opaque), `contacts`, `expiresAt`,
 *     `resendAvailableAt` et, pour la reprise après rechargement,
 *     le contexte de navigation du flow. Utilisé par `/verify`.
 *   - **`'mfa-challenge'`** — créé quand login renvoie 401
 *     `auth.mfa_required`. Contient `challengeToken`, `expiresAt`.
 *     Utilisé par `/mfa`.
 *   - **`'password-reset-code'`** — contexte local créé après
 *     `POST /request`. Contient le contact et les limites d'affichage
 *     du formulaire, mais ne prouve PAS qu'un challenge existe. Seul
 *     le backend peut valider le code.
 *   - **`'password-reset-token'`** — créé après `verify-code`.
 *     Contient `resetToken`, `expiresAt`. Utilisé par
 *     `/password/new`. **Sans ceci, `/password/new` ne peut PAS
 *     afficher son form.**
 *
 * ⚠️ **Sécurité — pourquoi `sessionStorage` et PAS `localStorage`** :
 *    - **portée onglet** — un onglet fermé = session perdue (l'utilisateur
 *      refait l'étape 1, plus sûr) ;
 *    - **pas de sync cross-onglet** — évite qu'un attaquant ouvre
 *      un onglet malveillant qui lirait le token ;
 *    - **pas de persistance** — un redémarrage navigateur = perte,
 *      forçant la revalidation backend.
 *
 * ⚠️ **TTL — validation locale best-effort** — le backend re-validera
 *    l'expiration à chaque appel. La validation locale évite
 *    simplement un aller-retour inutile quand on SAIT que le token
 *    est mort (user a laissé l'onglet ouvert 15 min).
 *
 * ⚠️ **Compatibilité backward** — les pages `/mfa` et
 *    `/verify` acceptent AUSSI la voie URL (pas de session
 *    storage), pour ne pas casser les flows déjà déployés. La
 *    transition vers "session-only" se fera quand le backend
 *    retournera les jetons signés (champ `challengeSession` dans
 *    register / password-reset / login-MFA responses).
 *
 * Dépend de : rien (module pur, safe côté client).
 *
 * Utilisé par :
 *   - `features/auth/flows/verify-flow.tsx`
 *   - `features/auth/flows/mfa-challenge-flow.tsx`
 *   - `features/auth/flows/verify-reset-code-flow.tsx`
 *   - `features/auth/flows/reset-password-flow.tsx`
 *   - `features/auth/flows/register-flow.tsx` (écrit
 *     `verify` à la sortie)
 *   - `features/auth/flows/password-reset-request-flow.tsx` (écrit
 *     `password-reset-code`)
 *   - `features/auth/hooks/auth/use-login.ts` (écrit
 *     `mfa-challenge` sur 401)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (mfa_factors)
 */

'use client';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Discriminant des 4 kinds de challenge session.
 */
export type ChallengeSessionKind =
  'verify' | 'mfa-challenge' | 'password-reset-code' | 'password-reset-token';

/**
 * Contact cible d'un challenge (email ou téléphone).
 */
export interface ChallengeContact {
  /** Type de contact. */
  kind: 'email' | 'phone';
  /** Valeur du contact (`amina@example.com` ou `+237...`). */
  value: string;
}

/**
 * Session `'verify'` — créée après `POST /register`.
 *
 * ⚠️ **Le backend DOIT inclure `challengeSession`** dans la réponse
 *    register (champ additionnel, à implémenter). Sans lui, on retombe
 *    sur la voie URL (backward compat).
 */
export interface VerifyChallenge {
  /** Discriminant (kind de la session). */
  kind: 'verify';
  /** Jeton HMAC opaque — preuve backend qu'un challenge existe. */
  challengeSession: string;
  /** Contacts disponibles (email, téléphone, ou les deux). */
  contacts: {
    email?: string;
    phoneE164?: string;
  };
  /** ISO 8601 — fin de validité du challenge. */
  expiresAt: string;
  /** ISO 8601 — date/heure avant laquelle un resend est refusé. */
  resendAvailableAt: string;
  /** Reprendre le flow mot de passe oublié après vérification. */
  returnToPasswordReset?: boolean;
  /** Adapter le header au parcours de connexion. */
  fromLogin?: boolean;
  /** Slug d'organisation à conserver après vérification. */
  organizationSlug?: string;
  /** IDs de suivi des liens de vérification. */
  linkWatchIds?: string[];
}

/**
 * Session `'mfa-challenge'` — créée quand login renvoie 401.
 */
export interface MfaChallengeSession {
  /** Discriminant (kind de la session). */
  kind: 'mfa-challenge';
  /** Jeton HMAC opaque — preuve backend. */
  challengeToken: string;
  /** ISO 8601 — fin de validité. */
  expiresAt: string;
}

/**
 * Contexte local `'password-reset-code'` — navigation après
 * `POST /request`. Ce contexte n'est jamais une preuve d'identité ni
 * d'existence d'un challenge; le backend valide le code.
 */
export interface PasswordResetCodeChallenge {
  /** Discriminant (kind de la session). */
  kind: 'password-reset-code';
  /** ID opaque permettant d'observer la validation du lien sur un autre appareil. */
  linkWatchId?: string;
  /** Contact saisi lors de la demande. */
  contact: ChallengeContact;
  /** ISO 8601 — limite d'affichage locale, non autorité côté serveur. */
  expiresAt: string;
  /** ISO 8601 — limite d'affichage locale, non autorité côté serveur. */
  resendAvailableAt: string;
}

export const DEFAULT_CHALLENGE_TTL_MS = 10 * 60_000;
export const DEFAULT_RESEND_COOLDOWN_MS = 60_000;

export function createPasswordResetCodeChallenge(
  contact: ChallengeContact,
  now = Date.now(),
): PasswordResetCodeChallenge {
  return {
    kind: 'password-reset-code',
    contact,
    expiresAt: new Date(now + DEFAULT_CHALLENGE_TTL_MS).toISOString(),
    resendAvailableAt: new Date(now + DEFAULT_RESEND_COOLDOWN_MS).toISOString(),
  };
}

/**
 * Session `'password-reset-token'` — créée après validation du code ou
 * du lien de réinitialisation.
 *
 * ⚠️ **OBLIGATOIRE pour `/password/new`** — sans ce jeton, la page
 *    ne peut pas afficher son form (redirect `/password/forgot`).
 */
export interface PasswordResetTokenChallenge {
  /** Discriminant (kind de la session). */
  kind: 'password-reset-token';
  /** Reset token HMAC — preuve backend que le code a été validé. */
  resetToken: string;
  /** Contact utilisé pour préremplir le formulaire de connexion après le reset. */
  contact?: ChallengeContact;
  /** ISO 8601 — fin de validité. */
  expiresAt: string;
}

/**
 * Union discriminée de toutes les sessions.
 */
export type ChallengeSession =
  VerifyChallenge | MfaChallengeSession | PasswordResetCodeChallenge | PasswordResetTokenChallenge;

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Préfixe des clés `sessionStorage` — évite les collisions avec
 * d'autres libs de l'app.
 */
const STORAGE_PREFIX = 'guc.challenge.';

/**
 * Mapping kind → clé `sessionStorage`.
 */
const STORAGE_KEYS: Record<ChallengeSessionKind, string> = {
  verify: `${STORAGE_PREFIX}verify`,
  'mfa-challenge': `${STORAGE_PREFIX}mfa-challenge`,
  'password-reset-code': `${STORAGE_PREFIX}password-reset-code`,
  'password-reset-token': `${STORAGE_PREFIX}password-reset-token`,
};

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Guard SSR-safe — `sessionStorage` n'existe pas côté serveur.
 *
 * ⚠️ **`typeof window === 'undefined'`** — au premier render SSR
 *    (Server Component → hydration client), `window` peut être
 *    undefined. Le guard évite un `ReferenceError` qui casserait
 *    l'hydratation.
 */
function isStorageAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined';
}

/**
 * Parse JSON safe — retourne `null` en cas d'erreur (JSON corrompu,
 * données altérées par un devtool).
 */
function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Valide qu'une session (déjà parsée) n'est pas expirée localement.
 *
 * ⚠️ **Best-effort** — le backend re-validera. Ce check évite
 *    seulement les allers-retours inutiles.
 */
function isExpired(expiresAt: string | undefined): boolean {
  if (!expiresAt) return true;
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return true;
  return ts <= Date.now();
}

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Écrit une challenge session en `sessionStorage`.
 *
 * ⚠️ **Écrase** la session existante du même kind (si présente). Le
 *    flow qui appelle `storeChallengeSession` a la responsabilité
 *    de clear l'ancienne avant (ou de laisser l'écrasement — les
 *    données ne sont pas sensibles à récupérer).
 *
 * ⚠️ **No-op SSR** — au premier render (SSR), la fonction retourne
 *    silencieusement. Le flow doit re-appeler côté client (dans un
 *    `useEffect` ou callback de mutation) si nécessaire.
 *
 * @param session - Session discriminée par `kind`.
 */
export function storeChallengeSession(session: ChallengeSession): void {
  if (!isStorageAvailable()) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEYS[session.kind], JSON.stringify(session));
  } catch {
    // Quota dépassé, mode privé Safari → fail silently. Le flow
    // fonctionnera via URL params (backward compat).
  }
}

/**
 * Lit et valide une challenge session.
 *
 * Retourne `null` si :
 *   - `sessionStorage` indisponible (SSR) ;
 *   - clé absente ;
 *   - JSON corrompu ;
 *   - session expirée (`expiresAt` dépassé) ;
 *   - `kind` ne matche pas (sécurité — un token MFA ne peut pas
 *     être utilisé comme token password-reset).
 *
 * @param kind - Kind attendu.
 * @returns La session validée, ou `null`.
 */
export function readChallengeSession<K extends ChallengeSessionKind>(
  kind: K,
): Extract<ChallengeSession, { kind: K }> | null {
  if (!isStorageAvailable()) return null;
  const raw = window.sessionStorage.getItem(STORAGE_KEYS[kind]);
  const parsed = safeJsonParse<ChallengeSession>(raw);
  if (!parsed) return null;
  if (parsed.kind !== kind) return null;
  if (isExpired(parsed.expiresAt)) {
    clearChallengeSession(kind);
    return null;
  }
  return parsed as Extract<ChallengeSession, { kind: K }>;
}

/**
 * Supprime une challenge session.
 *
 * ⚠️ **Idempotent** — pas d'erreur si la clé est absente.
 *
 * @param kind - Kind à clear.
 */
export function clearChallengeSession(kind: ChallengeSessionKind): void {
  if (!isStorageAvailable()) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEYS[kind]);
  } catch {
    /* quota / mode privé — fail silent */
  }
}

/**
 * Clear TOUTES les challenge sessions (utile pour logout / reset).
 */
export function clearAllChallengeSessions(): void {
  if (!isStorageAvailable()) return;
  for (const key of Object.values(STORAGE_KEYS)) {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* fail silent */
    }
  }
}

/**
 * Calcule le nombre de secondes avant qu'un resend soit autorisé.
 *
 * Retourne `0` si `resendAvailableAt` est absent, malformé, ou déjà
 * dépassé. Le composant form utilise ce nombre pour piloter le
 * countdown du bouton "Renvoyer".
 *
 * @param resendAvailableAt - ISO 8601 (optionnel).
 * @returns Secondes restantes, `0` si resend immédiatement autorisé.
 */
export function computeResendCooldownSeconds(resendAvailableAt: string | undefined): number {
  if (!resendAvailableAt) return 0;
  const ts = Date.parse(resendAvailableAt);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.ceil((ts - Date.now()) / 1000));
}

/**
 * Calcule le nombre de secondes avant l'expiration du challenge.
 *
 * Retourne `0` si `expiresAt` est absent ou malformé.
 *
 * @param expiresAt - ISO 8601.
 * @returns Secondes restantes, `0` si expiré.
 */
export function computeExpiryCountdownSeconds(expiresAt: string | undefined): number {
  if (!expiresAt) return 0;
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.ceil((ts - Date.now()) / 1000));
}

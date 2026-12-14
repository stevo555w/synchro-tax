/**
 * Rôle : Orchestrateur du flux de connexion (email/téléphone + mot de
 * passe → session OU challenge MFA OU pending_verification).
 *
 * Le flow est en 2 étapes pour les comptes actifs :
 *   1. `POST /v1/auth/login` (ce use-case) — vérifie le mot de passe.
 *      Si TOTP enrôlé → lève **401 `auth.mfa_required` + `challengeToken`**
 *      (HMAC signé, TTL 5 min). **Aucune session n'est créée** à cette
 *      étape ; le mot de passe n'est **pas** re-validé à l'étape 2.
 *   2. `POST /v1/auth/mfa/challenge` (`MfaChallengeUseCase`) — consomme
 *      le `challengeToken`, vérifie le code TOTP/recovery, crée la
 *      session.
 *
 * **3 branches de sortie** :
 *   - **Succès** — session créée, cookie posé (mot de passe OK, pas de MFA).
 *   - **MFA requise** — 401 `auth.mfa_required` + `challengeToken`.
 *   - **Compte non activé** — 403 `auth.pending_verification` +
 *     `email` / `phoneE164` / `resendAvailableAt` (voir section 4bis).
 *
 * ⚠️ **Compte `pending_verification`** — un utilisateur qui a créé un
 *    compte via `POST /v1/auth/register` mais n'a pas encore validé
 *    son code de vérification ne peut PAS se connecter. Le login
 *    détecte ce statut APRÈS avoir validé le mot de passe (pour
 *    éviter l'énumération d'états sans credentials), puis :
 *      - cherche un challenge `signup` **actif et non consommé** via
 *        `challenges.findActiveByPurpose(ctx, userId, 'signup')` ;
 *      - s'il existe → retourne `resendAvailableAt` calculé depuis
 *        `challenge.createdAt + AUTH_RESEND_COOLDOWN_SECONDS` (le
 *        challenge créé à l'inscription reste valide) ;
 *      - s'il n'existe pas (expiré, consommé, jamais créé) → crée un
 *        NOUVEAU challenge et une livraison chiffrée dans la même
 *        transaction, puis laisse le worker envoyer le code ;
 *      - retourne 403 `auth.pending_verification` avec `email`,
 *        `phoneE164`, `resendAvailableAt` et `requiresVerification:
 *        true`.
 *    Le frontend redirige alors l'utilisateur vers
 *    `/verify?email=...&phone=...&org=...&resend_at=...&from=login`
 *    pour qu'il saisisse le code reçu.
 *
 * ⚠️ **Signature `findActiveByPurpose`** — la méthode prend 3
 *    arguments (`ctx`, `userId`, `purpose`), PAS 2. Le `ctx` doit
 *    porter `userId = user.id` (RLS + scope de la requête), ET
 *    `userId` doit être passé explicitement (le service utilise
 *    `userId` pour construire le `WHERE user_id = $1`). Les deux
 *    DOIVENT correspondre — un mismatch renverrait `null` même si
 *    le challenge existe (la RLS filtre par `ctx.userId`, la query
 *    filtre par `userId`).
 *
 * ⚠️ **Anti-énumération** — email inconnu et mot de passe faux
 *    renvoient la même erreur `auth.invalid_credentials` (401), même
 *    forme, même code. Un hash argon2 factice (`DUMMY_HASH`) est
 *    vérifié sur email inconnu pour garder le temps de réponse
 *    constant (anti-timing).
 *
 * ⚠️ **Ordre des contrôles** — l'ordre importe pour la sécurité :
 *    1. Résolution user (fake hash si inconnu)
 *    2. Statut `disabled` / `locked` / `anonymized`
 *    3. Vérification mot de passe (record failed si KO)
 *    4. Reset compteur + rehash
 *    5. **Pending verification** ← ICI, après mot de passe OK
 *    6. Détection MFA → 401
 *    7. Création session
 *
 *    Placer le pending check APRÈS le password empêche un attaquant
 *    d'énumérer les comptes en attente SANS credentials. Il doit
 *    fournir le bon mot de passe pour découvrir que le compte est
 *    pending.
 *
 * ⚠️ **Lock-out progressif** — après `MAX_FAILED_ATTEMPTS` (5) échecs
 *    consécutifs sur le mot de passe, le compte passe `locked` pour
 *    `LOCK_SECONDS` (900 s = 15 min). Le compteur est réinitialisé
 *    dès que le mot de passe est correct (AVANT la détection MFA ou
 *    pending).
 *
 * ⚠️ **Rehash silencieux** — si `password.needsRehash(hash)` est vrai,
 *    on rehashe et on met à jour `users.password_hash` (migration
 *    transparente).
 *
 * ⚠️ **`touchLastLogin` uniquement sur succès complet** — ce use-case
 *    met à jour `last_login_at` SEULEMENT s'il crée la session. Pour
 *    MFA / pending, `last_login_at` n'est PAS touché (ce n'est pas
 *    un login effectif).
 *
 * ⚠️ **Org context préservé** — `input.organizationId` est embarqué
 *    dans le payload du challenge token MFA (signé HMAC). La session
 *    créée par `MfaChallengeUseCase` portera le bon `organizationId`.
 *    Pour pending_verification, le frontend récupère `orgSlug` depuis
 *    ses propres `variables` (le hook le sait), donc pas besoin de
 *    le faire passer dans le problem details.
 *
 * ⚠️ **Code OTP en clair — JAMAIS loggé** — il est transmis uniquement
 *    au gateway du canal sélectionné. Les échecs de livraison sont
 *    journalisés sans inclure le code ni le contact.
 *
 * Dépend de :
 *   - `../users/users.repository.ts` (`findByEmail`, `findByPhone`,
 *     `recordFailedLogin`, `resetFailedLogin`, `touchLastLogin`,
 *     `updatePasswordHash`)
 *   - `../sessions/sessions.service.ts` (`createForUser`)
 *   - `../mfa-factors/mfa-factors.service.ts` (`hasConfirmedTotp`)
 *   - `../verification-challenges/verification-challenges.service.ts`
 *     (`findActiveByPurpose(ctx, userId, purpose)`,
 *     `createForDelivery()`)
 *   - `../auth-email.service.ts` (notification de nouvel appareil)
 *   - `./mfa-challenge-token.service.ts` (`generate`)
 *   - `../../../auth/password.service.ts` (`verify`, `hash`,
 *     `needsRehash`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées : `users`, `user_sessions`, `mfa_factors`,
 *   `verification_challenges` (via services/repositories).
 *
 * Migration d'origine : 0002_identity, 0019_channels_security
 */

import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { PasswordService } from '../../../auth/password.service';
import type { TenantContext } from '../../../database/tenant-context';
import {
  AUTH_RESEND_COOLDOWN_SECONDS,
  type LoginUseCaseInput,
} from '../auth.dto';
import { MfaFactorsService } from '../mfa-factors/mfa-factors.service';
import type { SessionResponseDto } from '../sessions/sessions.dto';
import { SessionsService } from '../sessions/sessions.service';
import type { UserResponse } from '../users/users.service';
import { UsersRepository, type UserRow } from '../users/users.repository';
import type { ChallengeChannel } from '../verification-challenges/verification-challenges.dto';
import { VerificationChallengesService } from '../verification-challenges/verification-challenges.service';
import { MfaChallengeTokenService } from '../../../auth/mfa-challenge-token.service';
import { AuthEmailService } from '../auth-email.service';
import { AuthLinkWatchService } from '../auth-link-watch.service';
import { DevicesService } from '../devices/devices.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Nombre d'échecs mot de passe consécutifs avant verrouillage du compte.
 *
 * ⚠️ **Compteur REMIS À ZÉRO à chaque password OK** (avant détection
 *    MFA / pending) — voir étape 4 de `execute()`. Un échec MFA ou un
 *    état pending n'accumule PAS de compteur (ce n'est pas un échec
 *    d'authentification).
 *
 * ⚠️ **Compteur stocké côté DB** (`users.failed_login_count`) —
 *    incrémenté de manière atomique via
 *    `UsersRepository.recordFailedLogin` (UPDATE `SET failed_login_count
 *    = failed_login_count + 1 WHERE id = $1`). Résiste au restart
 *    serveur et au multi-instance.
 */
const MAX_FAILED_ATTEMPTS = 5;

/**
 * Durée du verrouillage automatique après `MAX_FAILED_ATTEMPTS` échecs
 * (secondes) — 15 min.
 *
 * ⚠️ **Stocké en DB** (`users.locked_until`) — un restart serveur ne
 *    lève PAS le verrou. Seul un admin (via endpoint dédié) ou le
 *    passage du temps peut le lever.
 */
const LOCK_SECONDS = 900;

/**
 * Hash argon2id factice pour timing-safe anti-énumération.
 *
 * Généré une fois avec les paramètres OWASP 2023 (`m=19456,t=2,p=1`).
 * `argon2.verify()` sur ce hash échoue toujours mais prend le même
 * temps qu'un vrai hash — un attaquant ne peut pas distinguer
 * « email inconnu » de « mot de passe faux » par le timing.
 *
 * ⚠️ **Ne PAS régénérer** — le hash n'a pas besoin de correspondre à
 *    un mot de passe réel. Il sert uniquement à consommer du CPU
 *    argon2 pour l'anti-timing. Un hash écrit à la main (`DUMMY_HASH
 *    = '$argon2id$...'`) est acceptable puisque `argon2.verify()` ne
 *    valide QUE la structure du hash, pas son contenu.
 */
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$' +
  'wJ8+8K9YhTT6gKK0W3nMjJHvWL4gT5U8IyJ6vXBsY1E';

/** Noms fermés des étapes chronométrées, sans donnée utilisateur. */
type LoginTimingStage =
  | 'user_lookup'
  | 'dummy_password_verify'
  | 'password_verify'
  | 'record_failed_login'
  | 'reset_failed_login'
  | 'password_rehash'
  | 'store_password_rehash'
  | 'mfa_factor_lookup'
  | 'device_resolution'
  | 'recent_organization_lookup'
  | 'session_creation'
  | 'touch_last_login';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Résultat de `LoginUseCase.execute()` en cas de succès.
 *
 * **Discriminant `kind: 'session'`** — le type est une union fermée à
 * une seule variante pour l'instant. Si un jour un nouveau flow
 * (ex. `kind: 'mfa_challenge'` retourné au lieu d'une exception)
 * doit être introduit, l'union sera étendue ici. En attendant, la
 * présence de `kind` documente l'intention et rend impossible la
 * confusion avec les branches d'erreur (qui sont des exceptions).
 *
 * ⚠️ **Les cas MFA et pending_verification NE SONT PAS des variants**
 *    de `LoginResult` — ils remontent en exception (401 / 403) avec
 *    un `code` spécifique. Le controller n'a qu'à gérer la branche
 *    `session`, les autres cas passent par `ProblemDetailsFilter`.
 *    Ce choix évite d'exposer au controller des types internes au
 *    use-case et garde la signature de retour simple
 *    (`Promise<LoginResult>`).
 */
export type LoginResult = {
  /**
   * Discriminant de succès — toujours `'session'` dans cette version.
   * Si un futur variant est ajouté, le type deviendra
   * `LoginResult = { kind: 'session', ... } | { kind: '...', ... }`
   * et le controller fera un `switch (result.kind)`.
   */
  kind: 'session';

  /**
   * Jeton de session brut (32 bytes base64url). **À poser dans le
   * cookie httpOnly par le controller** — ne JAMAIS retourner dans
   * le body JSON (fuite XSS).
   *
   * ⚠️ **Source de vérité** — c'est ce token qui est stocké hashé en
   *    DB (`user_sessions.token_hash`). Le client ne le voit
   *    qu'une fois (Set-Cookie). Une rotation (`POST /v1/auth/refresh`)
   *    génère un nouveau token et invalide l'ancien.
   */
  token: string;

  /**
   * Métadonnées de session sérialisées — `id`, `createdAt`,
   * `expiresAt`, `lastSeenAt`, `isCurrent: true`.
   *
   * ⚠️ **Pas de `token`** — voir JSDoc de `SessionResponseDto`. Le
   *    token voyage UNIQUEMENT dans `token` ci-dessus (Set-Cookie).
   */
  session: SessionResponseDto;

  /**
   * Profil utilisateur — projection publique (`UserResponse`) qui
   * retire `passwordHash`, `failedLoginCount`, `lockedUntil`,
   * `identityProvider`, `identitySubject`.
   *
   * ⚠️ **Ne PAS retourner `UserRow` directement** — fuite de hash
   *    password / compteur / verrou. Le mapper `toUserResponse()`
   *    ci-dessous fait la projection.
   */
  user: UserResponse;
};

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class LoginUseCase {
  /**
   * Logger NestJS scopé à la classe — préfixe automatique dans les
   * logs (`[LoginUseCase]`).
   */
  private readonly logger = new Logger(LoginUseCase.name);

  constructor(
    /**
     * Accès SQL à `users` (findByEmail, findByPhone,
     * recordFailedLogin, resetFailedLogin, touchLastLogin,
     * updatePasswordHash).
     */
    private readonly users: UsersRepository,

    /**
     * Création de session en DB (`user_sessions`) + retour du token
     * brut. Le service fait : INSERT + `argon2`-like hash du token
     * (HMAC-SHA256 en réalité) + retour du token en clair.
     */
    private readonly sessions: SessionsService,

    /**
     * Détection MFA (`hasConfirmedTotp`) — vérifie si l'utilisateur a
     * au moins un facteur TOTP `confirmed_at IS NOT NULL`.
     *
     * ⚠️ **N'EXÉCUTE PAS de code TOTP** — la validation se fait dans
     *    `MfaChallengeUseCase`. Ici, on ne fait QUE détecter.
     */
    private readonly mfa: MfaFactorsService,

    /**
     * Hash + vérification + rehash des mots de passe. Politique de
     * robustesse appliquée via `validate()` (mais PAS ici — `login`
     * n'applique pas la politique, il accepte les anciens mots de
     * passe faibles).
     */
    private readonly password: PasswordService,

    /**
     * Émission et vérification de tokens HMAC signés pour les
     * challenges MFA.
     *
     * ⚠️ **Utilisé UNIQUEMENT pour `generate()`** — la vérification
     *    du token (côté `MfaChallengeUseCase`) utilise `verify()`.
     *    Un login ne consomme jamais de challenge MFA token, il en
     *    émet un.
     */
    private readonly challengeToken: MfaChallengeTokenService,
    private readonly authEmail: AuthEmailService,

    /**
     * Gestion des challenges de vérification OTP (`signup`,
     * `password_reset`, `contact_change`, `mfa_recovery`).
     *
     * ⚠️ **Utilisé dans la branche pending_verification** (étape 4bis)
     *    pour détecter ou émettre un challenge `signup`.
     */
    private readonly challenges: VerificationChallengesService,
    private readonly devices: DevicesService,
    private readonly linkWatch: AuthLinkWatchService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // EXECUTE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Exécute le flux de login.
   *
   * @param ctx   Contexte tenant (anonyme : `userId = null`,
   *              `organizationIds = []`). RLS : les SELECT sur
   *              `users`/`mfa_factors`/`verification_challenges`
   *              sont anonymes (policies permissives sur ces tables
   *              pour le flux login). Le `ctx.userId` est posé à
   *              `user.id` UNIQUEMENT après résolution, pour les
   *              opérations qui en ont besoin (`resetFailedLogin`,
   *              `findActiveByPurpose`, `createForUser`).
   *
   * @param input Body + métadonnées HTTP (IP, UA, deviceId, ttl,
   *              organizationId). Voir `LoginUseCaseInput`.
   *
   * @returns `LoginResult` — session créée (utilisateur actif sans MFA).
   *
   * @throws `UnauthorizedException` (401) :
   *   - `auth.invalid_credentials` — email/téléphone inconnu, mot de
   *     passe faux, compte anonymisé, ou compte sans mot de passe lors
   *     d'une connexion par téléphone ;
   *   - `auth.password_login_unavailable` — email vérifié d'un compte
   *     sans mot de passe local (OAuth-only). Ce message explicite
   *     volontairement le mode d'authentification disponible ;
   *   - `auth.mfa_required` — mot de passe OK + TOTP enrôlé → le
   *     client doit appeler `POST /v1/auth/mfa/challenge` avec
   *     `challengeToken` + code.
   *
   * @throws `ForbiddenException` (403) :
   *   - `auth.user_disabled` — compte désactivé ;
   *   - `auth.user_locked` — compte verrouillé (5 échecs) ;
   *   - `auth.pending_verification` — mot de passe OK mais compte
   *     non encore activé (email/téléphone à vérifier). La réponse
   *     contient `email`, `phoneE164`, `resendAvailableAt`,
   *     `deliveryQueued`, `deliveryFailed` et
   *     `requiresVerification: true`.
   */
  async execute(
    ctx: TenantContext,
    input: LoginUseCaseInput,
  ): Promise<LoginResult> {
    // ── 1. Résolution de l'utilisateur ──────────────────────────────────
    //
    // ⚠️ **Résolution AVANT le password check** — un email inconnu
    //    doit passer par le même chemin (fake hash + rejection) qu'un
    //    mot de passe faux pour l'anti-timing.
    const user = await this.measureLoginStage('user_lookup', () =>
      input.email
        ? this.users.findByEmail(ctx, input.email)
        : this.users.findByPhone(ctx, input.phoneE164 ?? ''),
    );

    if (!user) {
      await this.measureLoginStage('dummy_password_verify', () =>
        this.password.verify(input.password, DUMMY_HASH),
      );
      throw this.invalidCredentials();
    }

    // ── 2. Contrôle du statut du compte ────────────────────────────────
    //
    // ⚠️ **AVANT le password** — économie CPU (pas de vérif argon2
    //    sur un compte disabled) ET cohérence : un compte disabled
    //    doit renvoyer 403 même si le mot de passe est correct
    //    (sinon un attaquant apprend que le password est bon).
    if (user.status === 'disabled') {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/auth-user-disabled',
        title: 'Compte désactivé',
        status: 403,
        detail: 'Ce compte a été désactivé. Contactez le support.',
        code: 'auth.user_disabled',
      });
    }
    if (
      user.status === 'locked' &&
      user.lockedUntil &&
      user.lockedUntil > new Date()
    ) {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/auth-user-locked',
        title: 'Compte verrouillé',
        status: 403,
        detail: `Trop de tentatives. Réessayez après ${user.lockedUntil.toISOString()}.`,
        code: 'auth.user_locked',
      });
    }
    if (user.status === 'anonymized') {
      // Un compte anonymisé est indistinguable d'un compte inexistant.
      throw this.invalidCredentials();
    }

    // ── 3. Vérification du mot de passe ────────────────────────────────
    if (!user.passwordHash) {
      // Only email login explains that this account must use its linked
      // provider; phone login keeps the generic response.
      await this.measureLoginStage('dummy_password_verify', () =>
        this.password.verify(input.password, DUMMY_HASH),
      );
      if (input.email && user.emailVerifiedAt) {
        throw new UnauthorizedException({
          type: 'https://guc.cm/errors/auth-password-login-unavailable',
          title: 'Unauthorized',
          status: 401,
          detail: 'Unauthorized',
          code: 'auth.password_login_unavailable',
        });
      }
      throw this.invalidCredentials();
    }

    const passwordOk = await this.measureLoginStage('password_verify', () =>
      this.password.verify(input.password, user.passwordHash!),
    );

    if (!passwordOk) {
      const failed = await this.measureLoginStage('record_failed_login', () =>
        this.users.recordFailedLogin(
          ctx,
          user.id,
          MAX_FAILED_ATTEMPTS,
          LOCK_SECONDS,
        ),
      );
      if (failed?.status === 'locked') {
        if (user.email && user.emailVerifiedAt) {
          await this.authEmail.send({
            template: 'account-locked',
            to: user.email,
            locale: user.locale,
            translationParams: {
              firstName: user.fullName.trim().split(/\s+/)[0] ?? user.fullName,
              minutes: LOCK_SECONDS / 60,
              count: MAX_FAILED_ATTEMPTS,
            },
            data: {
              email: user.email,
              maxAttempts: String(MAX_FAILED_ATTEMPTS),
              unlockTime: new Date(
                Date.now() + LOCK_SECONDS * 1000,
              ).toLocaleString(user.locale, {
                timeZone: 'Africa/Douala',
                dateStyle: 'long',
                timeStyle: 'short',
              }),
              occurredAt: new Date().toLocaleString(user.locale, {
                timeZone: 'Africa/Douala',
                dateStyle: 'long',
                timeStyle: 'short',
              }),
              ipAddress:
                input.ipAddress ??
                this.authEmail.commonText('unknownValue', user.locale),
            },
          });
        }
        throw new ForbiddenException({
          type: 'https://guc.cm/errors/auth-user-locked',
          title: 'Compte verrouillé',
          status: 403,
          detail: `Trop de tentatives. Réessayez dans ${LOCK_SECONDS / 60} minutes.`,
          code: 'auth.user_locked',
        });
      }
      throw this.invalidCredentials();
    }

    // ── 4. Mot de passe OK — reset compteurs + rehash ──────────────────
    //
    // ⚠️ Reset AVANT la détection MFA / pending : le compteur protège
    //    uniquement contre le bruteforce du mot de passe. Un
    //    utilisateur qui connaît son mot de passe mais rate son TOTP
    //    (ou n'a pas encore activé son compte) ne doit PAS accumuler
    //    un lockout sur le mot de passe.
    // Pour un compte actif, la remise à zéro du compteur et la lecture MFA
    // sont indépendantes. Les exécuter en parallèle enlève un aller-retour
    // PostgreSQL du chemin de login sans déplacer le contrôle du mot de passe.
    // Un compte en attente conserve l'ordre existant et ne déclenche pas la
    // lecture MFA.
    let hasTotp = false;
    if (user.status === 'pending_verification') {
      await this.measureLoginStage('reset_failed_login', () =>
        this.users.resetFailedLogin(ctx, user.id),
      );
    } else {
      const [, totpEnabled] = await Promise.all([
        this.measureLoginStage('reset_failed_login', () =>
          this.users.resetFailedLogin(ctx, user.id),
        ),
        this.measureLoginStage('mfa_factor_lookup', () =>
          this.mfa.hasConfirmedTotp(ctx, user.id),
        ),
      ]);
      hasTotp = totpEnabled;
    }

    if (this.password.needsRehash(user.passwordHash)) {
      const newHash = await this.measureLoginStage('password_rehash', () =>
        this.password.hash(input.password),
      );
      await this.measureLoginStage('store_password_rehash', () =>
        this.users.updatePasswordHash(ctx, user.id, newHash),
      );
      this.logger.log(`Rehash silencieux (user=${user.id})`);
    }

    // ── 4bis. Pending verification → retour à /verify ──────────
    //
    // ⚠️ **Placement APRÈS le password** — voir le JSDoc d'en-tête.
    //    Un attaquant doit connaître le mot de passe pour découvrir
    //    que le compte est pending (anti-énumération d'états).
    //
    // ⚠️ **Signature `findActiveByPurpose`** — 3 arguments OBLIGATOIRES :
    //      `(ctx, userId, purpose)`. Passer `(ctx, purpose)` seul
    //      ferait passer `purpose` comme `userId` et `undefined`
    //      comme `purpose` → la requête ne matcherait rien
    //      (`purpose::text = NULL` → NULL) et retournerait toujours
    //      `null` (création systématique d'un nouveau challenge,
    //      écrasement de l'ancien potentiellement valide).
    if (user.status === 'pending_verification') {
      // ⚠️ `ctx.userId` DOIT être posé pour que la RLS
      //    (`verification_challenges.user_id = app.user_id`) autorise
      //    la lecture/écriture. On construit un sous-contexte dédié
      //    pour ne PAS polluer le `ctx` du reste du flux.
      const userCtx: TenantContext = { ...ctx, userId: user.id };

      const active = await this.challenges.findActiveByPurpose(
        userCtx,
        user.id,
        'signup',
      );

      /**
       * Timestamp à partir duquel le bouton « Renvoyer » du frontend
       * doit être activé. Format ISO 8601 (UTC).
       *
       * ⚠️ **Peut être dans le passé** — si le challenge existant a
       *    été créé il y a > 60 s, `createdAt + cooldown` est déjà
       *    passé, donc le bouton est immédiatement actif. C'est
       *    correct : l'utilisateur n'a pas à attendre pour renvoyer
       *    s'il a déjà attendu à l'inscription.
       */
      let resendAvailableAt: string;
      let linkWatchId: string;
      let deliveryQueued = false;
      let deliveryFailed = false;

      if (active) {
        linkWatchId = await this.linkWatch.issue(active.id);
        deliveryQueued = active.deliveryPending ?? false;
        deliveryFailed = active.deliveryFailed ?? false;
        // ── Cas A — Challenge encore valide ────────────────────────────
        //
        // Le challenge créé à register est TOUJOURS valide tant qu'il
        // est actif et non consommé. On réutilise
        // `createdAt` pour calculer quand un NOUVEAU renvoi est
        // autorisé (cooldown partagé avec `POST /verify/resend`).
        resendAvailableAt = new Date(
          active.createdAt.getTime() + AUTH_RESEND_COOLDOWN_SECONDS * 1000,
        ).toISOString();

        this.logger.debug(
          `Login pending_verification, challenge actif ` +
            `(user=${user.id}, challenge=${active.id}, ` +
            `created=${active.createdAt.toISOString()}, ` +
            `expires=${active.expiresAt.toISOString()})`,
        );
      } else {
        // ── Cas B — Aucun challenge actif (expiré, consommé, jamais créé)
        //
        // On crée un challenge et une demande de livraison durable dans
        // une transaction. Le worker envoie le code hors du chemin HTTP.
        // Le cooldown repart de zéro (le frontend verra
        // `resendAvailableAt = now + 60s`).
        //
        // ⚠️ **Canal préféré = email** si présent, sinon phone.
        //    Un utilisateur inscrit via email + phone verra le code
        //    envoyé sur son EMAIL (canal principal de vérification).
        //    Si l'email est null (inscription téléphone uniquement),
        //    on utilise le phone.
        const channel: ChallengeChannel = user.email ? 'email' : 'phone';

        // ⚠️ **Non-null assertion** — à ce stade, l'utilisateur a
        //    forcément au moins un des deux contacts (`RegisterSchema`
        //    Zod l'impose). Si `user.email` ET `user.phoneE164` sont
        //    null, c'est un bug DB à corriger, pas un cas à gérer
        //    ici. Le `!` documente cette invariant.
        const target = (user.email ?? user.phoneE164)!;

        const created = await this.challenges.createForDelivery(userCtx, {
          userId: user.id,
          channel,
          target,
          purpose: 'signup',
        });
        linkWatchId = await this.linkWatch.issue(created.challengeId);
        deliveryQueued = true;

        resendAvailableAt = new Date(
          created.createdAt.getTime() + AUTH_RESEND_COOLDOWN_SECONDS * 1000,
        ).toISOString();
      }
      // ── 403 avec tout ce qu'il faut pour rediriger ────────────────
      //
      // ⚠️ **Le code OTP n'est JAMAIS dans la réponse** — le client
      //    ne peut pas le lire, il doit attendre le SMS/email. La
      //    seule info exposée est `resendAvailableAt` (UX du bouton).
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/auth-pending-verification',
        title: 'Activation requise',
        status: 403,
        detail: deliveryQueued
          ? 'Votre demande de vérification est prise en compte. Le code sera envoyé sous peu.'
          : deliveryFailed
            ? 'La livraison du code a échoué. Vous pourrez demander un nouvel envoi lorsque le délai de sécurité sera écoulé.'
            : user.email
              ? 'Votre compte n’est pas activé. Vérifiez votre email.'
              : 'Votre compte n’est pas activé. Vérifiez votre téléphone.',
        code: 'auth.pending_verification',
        requiresVerification: true,
        email: user.email,
        phoneE164: user.phoneE164,
        resendAvailableAt,
        linkWatchId,
        deliveryQueued,
        deliveryFailed,
      });
    }

    // ── 5. Détection MFA — TOTP enrôlé ? ───────────────────────────────
    //
    // ⚠️ Le use-case ne valide JAMAIS de code TOTP. Il émet juste un
    //    challenge token signé (HMAC, TTL 5 min) qui transporte
    //    l'userId ET l'organizationId (si login org-scoped) au client
    //    pour l'étape 2 (`POST /v1/auth/mfa/challenge`).
    //
    // ✅ L'`organizationId` est embarqué dans le payload SIGNÉ — il
    //    ne peut pas être forgé par le client, et
    //    `MfaChallengeUseCase` l'utilisera pour créer la session avec
    //    le bon contexte.
    if (hasTotp) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-mfa-required',
        title: 'Code MFA requis',
        status: 401,
        detail:
          'Un second facteur est requis. Utilisez `POST /v1/auth/mfa/challenge` ' +
          'avec le `challengeToken` + un code TOTP ou un code de secours.',
        code: 'auth.mfa_required',
        requiresMfa: true,
        challengeToken: this.challengeToken.generate(
          user.id,
          input.organizationId ?? null,
          input.ipAddress,
          input.userAgent,
        ),
      });
    }

    // ── 6. Création de session (utilisateur sans MFA) ──────────────────
    const sessionCtx: TenantContext = { ...ctx, userId: user.id };
    const devicePromise = this.measureLoginStage('device_resolution', () =>
      this.devices.ensureForLogin(sessionCtx, user.id, input.deviceId),
    );
    const organizationPromise = input.organizationId
      ? Promise.resolve(input.organizationId)
      : this.measureLoginStage('recent_organization_lookup', () =>
          this.sessions.findLatestOrganizationForClientDevice(
            sessionCtx,
            user.id,
            input.deviceId,
          ),
        );
    const [device, preferredOrganizationId] = await Promise.all([
      devicePromise,
      organizationPromise,
    ]);
    const organizationId =
      input.organizationId ?? preferredOrganizationId ?? null;
    const { token, session } = await this.measureLoginStage(
      'session_creation',
      () =>
        this.sessions.createForUser(sessionCtx, {
          userId: user.id,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          deviceId: device.deviceId,
          ttlSeconds: input.ttlSeconds,
          organizationId,
        }),
    );

    // ── 7. Touch last_login (uniquement sur succès complet) ────────────
    //
    // ⚠️ **Placement APRÈS création session** — si `createForUser`
    //    échoue (DB down), on ne veut PAS avoir marqué
    //    `last_login_at` (ce serait un login raté compté comme réussi).
    void this.measureLoginStage('touch_last_login', () =>
      this.users.touchLastLogin(ctx, user.id),
    ).catch((error: unknown) => {
      this.logger.warn(
        `Mise à jour last_login échouée (user=${user.id}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
    if (device.isNew && user.email && user.emailVerifiedAt) {
      void this.sendNewDeviceNotification(
        sessionCtx,
        user,
        user.email,
        input.ipAddress,
        input.userAgent,
      );
    }

    this.logger.log(`Login réussi (user=${user.id}, session=${session.id})`);

    return {
      kind: 'session',
      token,
      session,
      user: this.toUserResponse(user),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mesure une étape du login pour distinguer la latence DB, le calcul
   * du mot de passe et la création de session dans les logs.
   *
   * Les noms d'étape sont fixes et aucune donnée d'identité ou credential
   * n'est ajoutée au log. Le `finally` conserve la mesure si l'étape échoue.
   *
   * @param stage Nom stable de l'étape, sans donnée utilisateur.
   * @param operation Opération asynchrone à mesurer.
   * @returns Le résultat de l'opération, sans modification.
   * @throws Toute erreur de l'opération est propagée après journalisation.
   * @internal
   */
  private async measureLoginStage<T>(
    stage: LoginTimingStage,
    operation: () => Promise<T>,
  ): Promise<T> {
    const startedAt = Date.now();
    try {
      return await operation();
    } finally {
      this.logger.debug(
        `Login timing stage=${stage} duration_ms=${Date.now() - startedAt}`,
      );
    }
  }

  /**
   * Construit l'exception générique anti-énumération.
   *
   * **Le même code et la même forme** pour :
   *   - email/téléphone inconnu ;
   *   - mot de passe faux ;
   *   - compte anonymisé ;
   *   - compte sans mot de passe lors d'une connexion par téléphone.
   *
   * ⚠️ **Exception demandée pour l'UX** — un email vérifié de compte
   *    OAuth-only reçoit `auth.password_login_unavailable`. Cette
   *    distinction révèle qu'un compte existe; elle est limitée à
   *    l'adresse email pour orienter vers le fournisseur attendu.
   *
   * ⚠️ **Ne PAS personnaliser le `detail`** selon le cas — la moindre
   *    différence ouvre une énumération. Le message est figé.
   *
   * @internal
   */
  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      type: 'https://guc.cm/errors/auth-invalid-credentials',
      title: 'Identifiants invalides',
      status: 401,
      detail: 'Email/téléphone ou mot de passe incorrect.',
      code: 'auth.invalid_credentials',
    });
  }

  /**
   * Envoie la notification de nouvel appareil hors du chemin critique
   * de connexion : la session est déjà créée et le cookie peut être
   * délivré sans attendre le comptage des sessions ni le fournisseur email.
   */
  private async sendNewDeviceNotification(
    ctx: TenantContext,
    user: UserRow,
    email: string,
    ipAddress: string | null,
    userAgent: string | null,
  ): Promise<void> {
    try {
      const activeSessions = await this.sessions.countActiveForUser(
        ctx,
        user.id,
      );
      await this.authEmail.sendNewDeviceNotification({
        to: email,
        locale: user.locale,
        fullName: user.fullName,
        ipAddress,
        userAgent,
        activeSessions,
      });
    } catch (error) {
      this.logger.error(
        `Notification nouvel appareil échouée (user=${user.id}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Mappe `UserRow` (row DB complète) → `UserResponse` (projection
   * publique pour la réponse HTTP).
   *
   * **Champs retirés** : `passwordHash`, `failedLoginCount`,
   * `lockedUntil`, `identityProvider`, `identitySubject`. Ces champs
   * ne doivent JAMAIS sortir du serveur (fuite hash / compteur /
   * verrou exploitable par un attaquant).
   *
   * **Champs `Date` sérialisés** — `.toISOString()` sur tous les
   * `Date | null` pour garantir un JSON cohérent (les `Date` JS sont
   * sérialisés en ISO 8601 par `JSON.stringify`, mais on le fait
   * EXPLICITEMENT pour typer correctement le retour).
   *
   * @internal
   */
  private toUserResponse(row: UserRow): UserResponse {
    return {
      /** UUID du compte (immuable, jamais réutilisé). */
      id: row.id,
      /** Nom complet affiché (header, factures, cartes de membre). */
      fullName: row.fullName,
      /** Email (peut être `null` si inscription téléphone uniquement). */
      email: row.email,
      /** URL de l’avatar de l’utilisateur. `null` si aucun avatar n’a été défini. */
      avatarUrl: row.avatarUrl,
      /** Timestamp ISO 8601 de vérification email, ou `null` si pending. */
      emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
      /** Téléphone E.164 (peut être `null` si inscription email uniquement). */
      phoneE164: row.phoneE164,
      /** Timestamp ISO 8601 de vérification téléphone, ou `null` si pending. */
      phoneVerifiedAt: row.phoneVerifiedAt?.toISOString() ?? null,
      /** Statut du compte — `active` après ce login (sinon on aurait rejecté). */
      status: row.status,
      /** Locale préférée (`fr`, `en`, `es`, `pt`, `ar`). */
      locale: row.locale,
      /**
       * Timestamp ISO 8601 du dernier login réussi avant celui-ci.
       * `null` si premier login.
       */
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      /** Timestamp ISO 8601 de création du compte. */
      createdAt: row.createdAt.toISOString(),
      /** Timestamp ISO 8601 de dernière mise à jour (profil, password…). */
      updatedAt: row.updatedAt.toISOString(),
      /**
       * Timestamp ISO 8601 de l'anonymisation RGPD. Toujours `null`
       * ici (les comptes anonymisés sont rejetés en amont).
       */
      anonymizedAt: row.anonymizedAt?.toISOString() ?? null,
    };
  }
}

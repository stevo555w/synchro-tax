/**
 * Rôle : Cas d'usage **étape 1** du flow "changement de contact
 * sécurisé" — `POST /v1/me/contact-change/request`. Couvre email ET
 * phone via le discriminant `channel` (un seul endpoint unifié).
 *
 * **Séquence** :
 *   1. Vérifie `ctx.userId` (session requise).
 *   2. Charge l'utilisateur courant.
 *   3. **Détermine si `currentPassword` est requis** — requis si
 *      `user.passwordHash !== null` (mode CHANGE — protection
 *      anti-XSS), interdit si null (mode SET — OAuth-only).
 *   4. Vérifie `currentPassword` (argon2id) si requis.
 *   5. Résout `newValue` selon `channel` :
 *      - `email` → `newEmail` (lowercase)
 *      - `phone` → `newPhoneE164`
 *   6. Rejette 400 si `newValue === currentValue` (contact inchangé).
 *   7. Rejette 409 si `newValue` déjà utilisé par un AUTRE compte.
 *   8. Crée un challenge `contact_change` (TTL 15 min, 5 tentatives)
 *      et sa demande de livraison durable dans une seule opération. Un
 *      nouveau challenge remplace l'ancien challenge actif du même user
 *      et purpose.
 *   9. Génère `cancelToken` pour le lien d'annulation de la notification
 *      de sécurité à l'ancien contact.
 *  10. **Envoie la notification** à l'ANCIEN contact — si
 *      `user.email !== null` ET différent du nouveau (pour email
 *      change, l'ancien email est différent du nouveau ; pour phone
 *      change, l'email reste inchangé) :
 *      - `channel='email'` → mail `email-change-notify` via `AuthEmailService`
 *        (contient cancelUrl).
 *      - `channel='phone'` → mail `phone-change-notify` via `AuthEmailService`
 *        (contient cancelUrl).
 *      Cette alerte reste synchrone et n'est pas couverte par l'outbox OTP.
 *  11. Retourne `{ ok, channel, expiresAt, resendAvailableAt }`.
 *
 * ⚠️ **`currentPassword` — RÈGLE STRICTE (décision validée)** :
 *      - `passwordHash !== null` + `currentPassword` absent → **400
 *        `auth.password_required`** (CHANGE mode — protège contre
 *        XSS qui aurait volé le session token).
 *      - `passwordHash === null` + `currentPassword` fourni → **400
 *        `auth.password_unexpected`** (SET mode — le user OAuth-only
 *        ne doit pas fournir un password qu'il n'a pas, sinon
 *        confusion UX).
 *      - `passwordHash !== null` + `currentPassword` fourni →
 *        **401 `auth.invalid_credentials`** si argon2id rejette
 *        (message générique, pas de leak « password incorrect »).
 *
 * ⚠️ **Anti-énumération modérée** — l'endpoint est session-required
 *    (le user est déjà authentifié), donc la présence/absence de
 *    l'email cible est vérifiée via la contrainte UNIQUE de `users`
 *    (409 si pris par un autre). Pas d'inquiétude d'énumération
 *    publique (l'attaquant a déjà un compte).
 *
 * ⚠️ **Idempotence NON garantie** — si le user refait `request` avec
 *    le même `newValue` (ex. double clic), un NOUVEAU challenge est
 *    créé, invalidant le précédent, ET un nouveau code est mis en file.
 *    Le use-case ne dédoublonne pas. Le rate-limit (`AUTH_CONTACT_
 *    CHANGE_RESEND_COOLDOWN_SECONDS`, 60 s) n'est pas appliqué ici
 *    (contrairement à `/password-reset/resend-code`) — c'est la
 *    même philosophie que `/password-reset/request` : 1 demande =
 *    1 envoi. Le frontend doit désactiver le bouton pendant
 *    `resendAvailableAt`.
 *
 * ⚠️ **`revokeAllExceptCurrent` N'EST PAS appelé ici** — la
 *    révocation est faite après le verify réussi (le change effectif
 *    est l'événement significatif). Si un attaquant vole la session
 *    et déclenche `request`, aucun dégât (juste un email à la
 *    victime qui peut cancel).
 *
 * ⚠️ **Audit best-effort** — `auth.contact_change_requested` est
 *    émis en WARN si échec (jamais bloquant). À implémenter Phase E
 *    (dans ce fichier, une simple méthode `audit()` avec INSERT
 *    best-effort dans `audit_events`).
 *
 * ⚠️ La livraison du code de vérification est asynchrone et durable.
 *    La notification de sécurité à l'ancien email reste synchrone afin
 *    de ne pas perdre l'alerte ni son lien d'annulation; elle peut encore
 *    contribuer à la latence de cet endpoint.
 *
 * Dépend de :
 *   - `../users/users.repository.ts` (`findById`, `findByEmail`,
 *     `findByPhone`)
 *   - `../verification-challenges/verification-challenges.service.ts`
 *     (`createForDelivery`)
 *   - `../sessions/sessions.service.ts` — **NON UTILISÉ** (voir
 *     JSDoc : révocation au verify)
 *   - `../../../auth/password.service.ts` (`verify`)
 *   - `../../../auth/contact-change-token.service.ts`
 *     (`generateChangeToken`, `generateCancelToken`)
 *   - `../auth-email.service.ts` (`AuthEmailService`)
 *   - le worker de `auth_verification_deliveries` (livraison OTP)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT via `findById`, `findByEmail`, `findByPhone`)
 *   - `verification_challenges` et `auth_verification_deliveries`
 *     (INSERT atomique via `challenges.createForDelivery`)
 *
 * Migrations d'origine : `0002_identity`, `0019_channels_security`,
 *   `0026_auth_verification_delivery`.
 *
 * Utilisé par :
 *   - `apps/api/src/features/auth/sessions/me.controller.ts`
 *     (`POST /v1/me/contact-change/request`)
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ContactChangeTokenService } from '../../../auth/contact-change-token.service';
import { PasswordService } from '../../../auth/password.service';
import type { TenantContext } from '../../../database/tenant-context';
import { AuthEmailService } from '../auth-email.service';
import {
  AUTH_CONTACT_CHANGE_RESEND_COOLDOWN_SECONDS,
  AUTH_CONTACT_CHANGE_TTL_SECONDS,
  RequestContactChangeBody,
  RequestContactChangeResponse,
} from '../auth.dto';
import { UsersRepository } from '../users/users.repository';
import { VerificationChallengesService } from '../verification-challenges/verification-challenges.service';

// ══════════════════════════════════════════════════════════════════════════════
// META HTTP (décorrélé de TenantContext)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Métadonnées HTTP passées au use-case (IP, User-Agent) — utilisées
 * uniquement pour la notification (affichage « appareil » / « IP »
 * dans le mail à l'ancien contact). Découplé de `TenantContext`
 * (qui ne porte que `userId` + `organizationIds`).
 */
export interface ContactChangeHttpMeta {
  /** IP source de la requête (peut être null si proxy non configuré). */
  ipAddress: string | null;
  /** User-Agent brut (peut être null si client non-HTTP). */
  userAgent: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class RequestContactChangeUseCase {
  private readonly logger = new Logger(RequestContactChangeUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly challenges: VerificationChallengesService,
    private readonly password: PasswordService,
    private readonly tokens: ContactChangeTokenService,
    private readonly authEmail: AuthEmailService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // POINT D'ENTRÉE PUBLIC
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Étape 1 — demande de changement de contact.
   *
   * @param ctx   Contexte tenant — `userId` requis (session).
   * @param input `{ channel, newEmail? | newPhoneE164?, currentPassword? }`
   *              (discriminated union Zod).
   * @param meta  `{ ipAddress, userAgent }` — pour le mail à l'ancien
   *              contact.
   * @returns `{ ok, channel, expiresAt, resendAvailableAt }`.
   *
   * @throws `UnauthorizedException` (401) :
   *   - `auth.session_required` — `ctx.userId` absent (bug câblage) ;
   *   - `auth.invalid_credentials` — `currentPassword` incorrect
   *     (mode CHANGE).
   * @throws `BadRequestException` (400) :
   *   - `auth.password_required` — password requis mais absent ;
   *   - `auth.password_unexpected` — password fourni sur compte
   *     OAuth-only ;
   *   - `auth.contact_unchanged` — newValue === currentValue.
   * @throws `ConflictException` (409) :
   *   - `auth.email_taken` — newEmail déjà utilisé par un autre compte ;
   *   - `auth.phone_taken` — newPhoneE164 déjà utilisé.
   * @throws `InternalServerErrorException` (500) :
   *   - `auth.contact_change_challenge_missing` — challenge non retourné
   *     n'a pas retourné de challengeId (bug interne).
   */
  async execute(
    ctx: TenantContext,
    input: RequestContactChangeBody,
    meta: ContactChangeHttpMeta,
  ): Promise<RequestContactChangeResponse> {
    // ── 1. Garde-fou session ─────────────────────────────────────────
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Authentification requise',
        status: 401,
        detail:
          'Le changement de contact nécessite une session active. ' +
          'Reconnectez-vous.',
        code: 'auth.session_required',
      });
    }

    // ── 2. Charger l'utilisateur ─────────────────────────────────────
    const user = await this.users.findById(ctx, ctx.userId);
    if (!user) {
      // Race rare : session valide mais user supprimé entre-temps.
      throw new InternalServerErrorException({
        type: 'https://guc.cm/errors/internal',
        title: 'Compte introuvable',
        status: 500,
        detail:
          'Votre compte est introuvable. Reconnectez-vous ou contactez ' +
          'le support.',
        code: 'auth.user_not_found',
      });
    }

    // ── 3. Distinguer SET (OAuth) vs CHANGE (password) ───────────────
    const hasPassword = user.passwordHash !== null;

    if (hasPassword && !input.currentPassword) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Mot de passe requis',
        status: 400,
        detail:
          'Vous devez fournir votre mot de passe actuel pour modifier ' +
          'votre contact. Si vous ne le connaissez plus, utilisez le ' +
          'flow « Mot de passe oublié ».',
        code: 'auth.password_required',
      });
    }

    if (!hasPassword && input.currentPassword) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Mot de passe inattendu',
        status: 400,
        detail:
          'Votre compte n’a pas de mot de passe. Ne fournissez pas ' +
          '`currentPassword` pour modifier votre contact.',
        code: 'auth.password_unexpected',
      });
    }

    // ── 4. Vérifier `currentPassword` (mode CHANGE) ──────────────────
    if (hasPassword && user.passwordHash && input.currentPassword) {
      const ok = await this.password.verify(
        input.currentPassword,
        user.passwordHash,
      );
      if (!ok) {
        // Message générique — pas de leak « password incorrect ».
        throw new UnauthorizedException({
          type: 'https://guc.cm/errors/auth-invalid-credentials',
          title: 'Identifiants invalides',
          status: 401,
          detail: 'Le mot de passe actuel est incorrect.',
          code: 'auth.invalid_credentials',
        });
      }
    }

    // ── 5. Résoudre `newValue` selon `channel` ───────────────────────
    const channel = input.channel;
    const newValue = channel === 'email' ? input.newEmail : input.newPhoneE164;

    if (!newValue) {
      // Le schéma Zod discriminated union garantit que newValue est
      // défini, mais défense en profondeur.
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Valeur manquante',
        status: 400,
        detail: `Le champ ${channel === 'email' ? 'newEmail' : 'newPhoneE164'} est requis pour le canal "${channel}".`,
        code: 'auth.contact_value_missing',
      });
    }

    // ── 6. Rejeter si newValue === currentValue (contact inchangé) ────
    const currentValue = channel === 'email' ? user.email : user.phoneE164;

    if (currentValue === newValue) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Contact inchangé',
        status: 400,
        detail:
          'La nouvelle valeur est identique à la valeur actuelle. ' +
          'Aucune modification à effectuer.',
        code: 'auth.contact_unchanged',
      });
    }

    // ── 7. Vérifier la disponibilité (uniqueness) ────────────────────
    const existing =
      channel === 'email'
        ? await this.users.findByEmail(ctx, newValue)
        : await this.users.findByPhone(ctx, newValue);

    if (existing && existing.id !== user.id) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Valeur déjà utilisée',
        status: 409,
        detail:
          channel === 'email'
            ? 'Cette adresse email est déjà associée à un autre compte.'
            : 'Ce numéro de téléphone est déjà associé à un autre compte.',
        code: channel === 'email' ? 'auth.email_taken' : 'auth.phone_taken',
      });
    }

    // ── 8. Créer le challenge `contact_change` ───────────────────────
    //
    // ⚠️ `challenges.createForDelivery()` remplace les challenges actifs du même
    //    (user, purpose) avant d'insérer. Un nouveau request annule
    //    donc l'ancien (et envoie un NOUVEAU code — l'ancien devient
    //    invalide). C'est intentionnel : 1 demande = 1 code valide.
    const userCtx: TenantContext = { ...ctx, userId: user.id };
    const created = await this.challenges.createForDelivery(userCtx, {
      userId: user.id,
      channel,
      target: newValue,
      purpose: 'contact_change',
      ttlSeconds: AUTH_CONTACT_CHANGE_TTL_SECONDS,
    });

    if (!created.challengeId) {
      // Le service garantit un `challengeId` en retour, mais défense
      // en profondeur — un bug interne casserait tout le flow.
      throw new InternalServerErrorException({
        type: 'https://guc.cm/errors/internal',
        title: 'Erreur interne',
        status: 500,
        detail:
          'Impossible de créer le challenge de changement de contact. ' +
          'Contactez le support si le problème persiste.',
        code: 'auth.contact_change_challenge_missing',
      });
    }

    // ── 9. Générer les 2 tokens (verify + cancel) ────────────────────
    const { token: cancelToken } = this.tokens.generateCancelToken(
      user.id,
      created.challengeId,
    );
    const challengeExpiresAt = created.expiresAt.toISOString();

    // ── 10. Code en file, notification de sécurité à l'ancien contact ─
    const firstName = extractFirstName(user.fullName);
    const locale = user.locale;

    // ── 11. Envoyer la notification à l'ANCIEN contact (si applicable) ─
    //
    // ⚠️ Cas d'envoi :
    //    - channel='email' : le user a forcément un email actuel
    //      (c'est celui qu'on change). Notifier cet ancien email.
    //    - channel='phone' : le user peut avoir ou non un email. Si
    //      oui, notifier cet email. Si non (compte phone-only), pas
    //      de notification possible — skip.
    if (user.email && user.email !== newValue) {
      await this.sendChangeNotifyEmail({
        to: user.email,
        firstName,
        channel,
        oldEmail: channel === 'email' ? user.email : null,
        newEmail: channel === 'email' ? newValue : null,
        oldPhone: channel === 'phone' ? user.phoneE164 : null,
        newPhone: channel === 'phone' ? newValue : null,
        cancelToken,
        meta,
        locale,
      });
    }

    // ── 12. Retour ───────────────────────────────────────────────────
    const resendAvailableAt = new Date(
      Date.now() + AUTH_CONTACT_CHANGE_RESEND_COOLDOWN_SECONDS * 1000,
    ).toISOString();

    this.logger.log(
      `Contact change requested (user=${user.id}, channel=${channel}, ` +
        `challenge=${created.challengeId})`,
    );

    return {
      ok: true,
      channel,
      expiresAt: challengeExpiresAt,
      resendAvailableAt,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Notification de sécurité
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Envoie le mail de notification à l'ANCIEN email.
   *
   * Le lien `cancelUrl` mène à la page publique
   * `/contact-change/cancel` : l'ancien contact peut annuler la demande
   * depuis n'importe quel appareil, sans session.
   *
   * @internal
   */
  private async sendChangeNotifyEmail(params: {
    to: string;
    firstName: string;
    channel: 'email' | 'phone';
    oldEmail: string | null;
    newEmail: string | null;
    oldPhone: string | null;
    newPhone: string | null;
    cancelToken: string;
    meta: ContactChangeHttpMeta;
    locale: string;
  }): Promise<void> {
    const isEmailChange = params.channel === 'email';
    const occurredAt = new Date().toLocaleString(params.locale, {
      timeZone: 'Africa/Douala',
      dateStyle: 'long',
      timeStyle: 'short',
    });
    await this.authEmail.send({
      template: isEmailChange ? 'email-change-notify' : 'phone-change-notify',
      to: params.to,
      locale: params.locale,
      translationParams: { firstName: params.firstName },
      data: {
        email: params.to,
        occurredAt,
        deviceName: describeUserAgent(params.meta.userAgent, (key) =>
          this.authEmail.commonText(key, params.locale),
        ),
        ipAddress:
          params.meta.ipAddress ??
          this.authEmail.commonText('unknownValue', params.locale),
        oldEmail: params.oldEmail ?? '',
        newEmail: params.newEmail ?? '',
        oldPhone: params.oldPhone ?? '',
        newPhone: params.newPhone ?? '',
        cancelUrl: `${this.authEmail.localizedUrl('/contact-change/cancel', params.locale)}?token=${encodeURIComponent(params.cancelToken)}`,
      },
    });
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Extrait le premier mot du nom complet — utilisé pour le greeting
 * `Bonjour {{firstName}},`.
 *
 * @internal
 */
function extractFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (trimmed.length === 0) return 'vous';
  const parts = trimmed.split(/\s+/);
  return parts[0] ?? trimmed;
}

/**
 * Décrit un User-Agent en langage naturel (best-effort, V1).
 *
 * ⚠️ **V1 — parsing rudimentaire** — détecte les navigateurs et OS
 *    principaux. En V2, utiliser `ua-parser-js` pour un rendu propre
 *    (`Chrome · macOS`, `Safari · iOS 17`, etc.).
 *
 * @internal
 */
function describeUserAgent(
  userAgent: string | null,
  translate: (key: string) => string,
): string {
  if (!userAgent) return translate('unknownDevice');

  const browser = /Firefox\/[\d.]+/.test(userAgent)
    ? 'Firefox'
    : /Edg\/[\d.]+/.test(userAgent)
      ? 'Edge'
      : /Chrome\/[\d.]+/.test(userAgent)
        ? 'Chrome'
        : /Safari\/[\d.]+/.test(userAgent)
          ? 'Safari'
          : translate('unknownBrowser');

  const os = /Mac OS X/.test(userAgent)
    ? 'macOS'
    : /Windows/.test(userAgent)
      ? 'Windows'
      : /Android/.test(userAgent)
        ? 'Android'
        : /iPhone|iPad/.test(userAgent)
          ? 'iOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : translate('unknownOs');

  return `${browser} · ${os}`;
}

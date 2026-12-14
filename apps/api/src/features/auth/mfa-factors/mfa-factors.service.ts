/**
 * Rôle : Règles métier de `mfa_factors` : enrôlement TOTP (génération
 * du secret + QR + codes de secours), confirmation, révocation,
 * challenge (login MFA), mapping `MfaFactorRow` → `MfaFactorResponseDto`.
 *
 * Ne fait aucun SQL — toutes les requêtes passent par
 * `MfaFactorsRepository`. La génération du secret TOTP est déléguée à
 * `MfaTotpService` (infrastructure transverse). La génération des codes
 * de secours est déléguée à `MfaRecoveryCodesService`.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/mfa-factors/mfa-factors.repository.ts`
 *   - `apps/api/src/features/auth/mfa-recovery-codes/mfa-recovery-codes.service.ts`
 *   - `apps/api/src/auth/mfa-totp.service.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *   - `apps/api/src/common/secrets/secret-vault.service.ts`
 *
 * Ressources DB touchées : `mfa_factors`, `mfa_recovery_codes` (via les
 * services/repositories).
 *
 * Opérations exposées :
 *   - `listForUser(ctx, userId, query)` → `MfaFactorResponseDto[]`
 *   - `enrollTotp(ctx, userId, dto)` → `EnrollTotpResponseDto` (one-shot)
 *   - `confirmTotp(ctx, userId, factorId, dto)` → `MfaFactorResponseDto`
 *   - `revoke(ctx, userId, id, dto)` → `MfaFactorResponseDto`
 *   - `verifyTotpForLogin(ctx, userId, code)` → `{ ok: true }` | `{ ok: false }`
 *
 * À respecter :
 *   - **Un seul TOTP actif par utilisateur** — `enrollTotp` refuse (409)
 *     si un TOTP confirmé existe déjà. Les TOTP non confirmés (orphan
 *     enrollments) sont révoqués avant ré-enrôlement.
 *   - **Secret jamais exposé en réponse après le retour d'enrôlement**.
 *     `secret_reference` reste côté serveur.
 *   - **Codes de secours** : 10 codes générés à l'enrôlement, jamais
 *     ré-affichés (l'utilisateur doit les sauvegarder). `regenerate`
 *     les remplace.
 *   - **Révocation TOTP** → supprime le secret Vault dans la même
 *     transaction PostgreSQL que la révocation, puis supprime les codes
 *     de secours restants.
 *   - **Erreurs** : `BadRequestException` (challenge invalide),
 *     `ConflictException` (déjà enrôlé), `NotFoundException` (facteur
 *     introuvable).
 *
 * Migrations d'origine : 0002_identity, 0019_channels_security
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { MfaTotpService } from '../../../auth/mfa-totp.service';
import type { TenantContext } from '../../../database/tenant-context';
import { MfaRecoveryCodesService } from '../mfa-recovery-codes/mfa-recovery-codes.service';
import type {
  ConfirmTotpDto,
  EnrollTotpDto,
  EnrollTotpResponseDto,
  ListMfaFactorsQuery,
  MfaFactorResponseDto,
  RevokeMfaFactorDto,
} from './mfa-factors.dto';
import {
  MfaFactorsRepository,
  type MfaFactorRow,
} from './mfa-factors.repository';
import { SecretVaultService } from '../../../common/secrets/secret-vault.service.js';
import { UsersRepository } from '../users/users.repository';
import { AuthEmailService } from '../auth-email.service';

const VAULT_REFERENCE_PATTERN =
  /^vault:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class MfaFactorsService {
  private readonly logger = new Logger(MfaFactorsService.name);

  constructor(
    private readonly repo: MfaFactorsRepository,
    private readonly totp: MfaTotpService,
    private readonly recoveryCodes: MfaRecoveryCodesService,
    private readonly secretVault: SecretVaultService,
    private readonly users: UsersRepository,
    private readonly authEmail: AuthEmailService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les facteurs MFA d'un utilisateur.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur (typiquement `ctx.userId`)
   * @param query  Filtre `includeRevoked`
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
    query: ListMfaFactorsQuery,
  ): Promise<MfaFactorResponseDto[]> {
    const rows = await this.repo.listForUser(ctx, userId, query.includeRevoked);
    return rows.map((row) => this.toResponse(row));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENRÔLEMENT TOTP
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enrôle un facteur TOTP pour un utilisateur.
   *
   * Étapes :
   *   1. Vérifie qu'aucun TOTP confirmé n'existe (409 sinon).
   *   2. Révoque les TOTP non confirmés orphelins (enrôlement abandonné).
   *   3. Génère un secret base32 via `MfaTotpService.generateSecret()`.
   *   4. Génère 10 codes de secours via `MfaRecoveryCodesService`.
   *   5. Insère le facteur (non confirmé) — un 23505 concurrent → 409.
   *   6. Retourne `{ factorId, otpauthUri, secret, recoveryCodes }`.
   *
   * ⚠️ Le retour contient `secret` et `recoveryCodes` en clair — le
   * client doit les afficher à l'utilisateur AVANT que `confirm` ne
   * soit appelé. Aucun endpoint ne permet de les re-récupérer.
   *
   * ⚠️ **`options.accountName`** : passé par `MfaEnrollUseCase` avec
   * l'email réel de l'utilisateur. Utilisé UNIQUEMENT dans l'URI
   * `otpauth://` (accountName lisible dans Google Authenticator). Si
   * absent, fallback sur `userId` (défense : ne devrait arriver que si
   * un autre caller n'a pas l'email sous la main — l'UUID reste
   * fonctionnel, juste moins lisible).
   *
   * @param ctx     Contexte tenant
   * @param userId  UUID de l'utilisateur (typiquement `ctx.userId`)
   * @param dto     Label optionnel
   * @param options `accountName` optionnel (email pour l'URI otpauth)
   * @throws ConflictException (409) si un TOTP confirmé existe déjà
   */
  async enrollTotp(
    ctx: TenantContext,
    userId: string,
    dto: EnrollTotpDto,
    options?: { accountName?: string },
  ): Promise<EnrollTotpResponseDto> {
    // 1. Vérifie qu'aucun TOTP confirmé n'existe.
    const existing = await this.repo.findConfirmedTotpForUser(ctx, userId);
    if (existing) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/auth-mfa-already-enrolled',
        title: 'TOTP déjà enrôlé',
        status: 409,
        detail:
          'Un facteur TOTP est déjà actif pour ce compte. Révoquez-le ' +
          'avant d’en enrôler un nouveau.',
        code: 'auth.mfa_already_enrolled',
      });
    }

    // 2. Révoque les TOTP orphelins et retire leurs secrets Vault.
    const orphans = await this.repo.listForUser(ctx, userId, false);
    for (const orphan of orphans) {
      if (orphan.kind === 'totp' && orphan.confirmedAt === null) {
        await this.repo.revoke(ctx, userId, orphan.id);
      }
    }

    // 3. Génère secret + URI otpauth.
    //    `accountName` = email de l'utilisateur (passé par le use-case)
    //    → l'utilisateur voit « GUC:amina@example.cm » dans son app
    //    d'authentification au lieu de « GUC:<uuid> ».
    const secret = this.totp.generateSecret();
    const otpauthUri = this.totp.buildOtpAuthUri({
      accountName: options?.accountName ?? userId,
      secret,
    });

    // 4. Génère les codes de secours (retournés en clair une seule fois).
    const recoveryCodes = await this.recoveryCodes.generateForUser(ctx, userId);

    // 5. Insère la référence opaque; le secret reste dans Supabase Vault.
    const secretReference = await this.secretVault.store(
      secret,
      'mfa-totp-factor',
      'TOTP secret for an MFA factor',
    );

    let row: MfaFactorRow;
    try {
      row = await this.repo.create(ctx, {
        userId,
        kind: 'totp',
        label: dto.label ?? null,
        secretReference,
      });
    } catch (err) {
      try {
        await this.secretVault.delete(secretReference);
      } catch {
        this.logger.error(
          `Vault cleanup failed after MFA enrollment failure (user=${userId})`,
        );
      }
      if (
        typeof err === 'object' &&
        err !== null &&
        (err as { code?: string }).code === '23505'
      ) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/auth-mfa-already-enrolled',
          title: 'TOTP déjà enrôlé',
          status: 409,
          detail:
            'Un facteur TOTP est déjà actif pour ce compte (course détectée).',
          code: 'auth.mfa_already_enrolled',
        });
      }
      throw err;
    }

    this.logger.log(
      `TOTP enrôlé (user=${userId}, factor=${row.id}, label=${row.label ?? '∅'})`,
    );

    return {
      factorId: row.id,
      otpauthUri,
      secret,
      recoveryCodes,
    };
  }

  /**
   * Confirme un facteur TOTP après un premier code valide.
   *
   * L'utilisateur a scanné le QR code et son authenticator a généré un
   * premier code. Ce code prouve qu'il a bien enrôlé le secret ; on
   * marque le facteur comme confirmé.
   *
   * @param ctx      Contexte tenant
   * @param userId   UUID de l'utilisateur
   * @param factorId UUID du facteur à confirmer
   * @param dto      Code TOTP à 6 chiffres
   * @throws NotFoundException (404) si le facteur n'existe pas (ou déjà
   *         confirmé, ou révoqué)
   * @throws BadRequestException (400) si le code est invalide
   */
  async confirmTotp(
    ctx: TenantContext,
    userId: string,
    factorId: string,
    dto: ConfirmTotpDto,
  ): Promise<MfaFactorResponseDto> {
    // 1. Charge le facteur (avec secret).
    const factor = await this.repo.findByIdForUser(ctx, userId, factorId);
    if (!factor) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Facteur introuvable',
        status: 404,
        detail: 'Aucun facteur MFA ne correspond à cet identifiant.',
        code: 'mfa.factor_not_found',
      });
    }

    // 2. Recharge avec secret (findByIdForUser ne le sélectionne pas).
    const full = await this.repo.findConfirmedTotpForUser(ctx, userId);
    const secretReference = full?.secretReference ?? null;
    if (!secretReference) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-mfa-invalid',
        title: 'Facteur non initialisé',
        status: 400,
        detail: 'Le secret du facteur est introuvable. Ré-enrôlez-le.',
        code: 'auth.mfa_invalid',
      });
    }
    // Résolution directe du secret depuis Vault.
    const secret = await this.resolveStoredSecret(secretReference);

    // 3. Vérifie le code TOTP.
    if (!this.totp.verifyCode(secret, dto.code)) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-mfa-invalid',
        title: 'Code MFA invalide',
        status: 400,
        detail: 'Le code saisi est incorrect.',
        code: 'auth.mfa_invalid',
      });
    }

    // 4. Marque confirmé.
    const updated = await this.repo.confirm(ctx, userId, factorId);
    if (!updated) {
      // Course : quelqu'un a confirmé/révoqué entre-temps.
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Facteur introuvable',
        status: 404,
        code: 'mfa.factor_not_found',
      });
    }

    this.logger.log(`TOTP confirmé (user=${userId}, factor=${factorId})`);

    await this.notifySecurityEvent(ctx, userId, 'mfa-enabled', {
      method: 'TOTP',
    });

    return this.toResponse(updated);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RÉVOCATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque un facteur MFA.
   *
   * Si le facteur est TOTP, ses codes de secours restants sont supprimés
   * dans la foulée (l'utilisateur n'en a plus besoin).
   *
   * @param ctx Contexte tenant
   * @param userId UUID de l'utilisateur
   * @param id   UUID du facteur
   * @param dto  Motif optionnel
   * @throws NotFoundException si le facteur n'existe pas ou est déjà révoqué
   */
  async revoke(
    ctx: TenantContext,
    userId: string,
    id: string,
    dto: RevokeMfaFactorDto,
  ): Promise<MfaFactorResponseDto> {
    const revoked = await this.repo.revoke(ctx, userId, id);
    if (!revoked) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Facteur introuvable',
        status: 404,
        detail:
          'Aucun facteur actif ne correspond à cet identifiant (déjà révoqué ?).',
        code: 'mfa.factor_not_found',
      });
    }

    // Suppression des codes de secours associés (TOTP uniquement).
    if (revoked.kind === 'totp') {
      await this.recoveryCodes.deleteAllForUser(ctx, userId);
    }

    this.logger.log(
      `Facteur révoqué (user=${userId}, factor=${id}, kind=${revoked.kind}, reason=${dto.reason ?? '∅'})`,
    );

    await this.notifySecurityEvent(ctx, userId, 'mfa-disabled');

    return this.toResponse(revoked);
  }

  private async notifySecurityEvent(
    ctx: TenantContext,
    userId: string,
    template: 'mfa-enabled' | 'mfa-disabled',
    extraData: Record<string, string> = {},
  ): Promise<void> {
    const user = await this.users.findById(ctx, userId);
    if (!user?.email || !user.emailVerifiedAt) return;

    await this.authEmail.send({
      template,
      to: user.email,
      locale: user.locale,
      translationParams: {
        firstName: user.fullName.trim().split(/\s+/)[0] ?? user.fullName,
        ...extraData,
      },
      data: {
        email: user.email,
        occurredAt: new Date().toLocaleString(user.locale, {
          timeZone: 'Africa/Douala',
          dateStyle: 'long',
          timeStyle: 'short',
        }),
        deviceName: this.authEmail.commonText('unknownDevice', user.locale),
        ipAddress: this.authEmail.commonText('unknownValue', user.locale),
        ...extraData,
      },
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CHALLENGE (login MFA)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie un code TOTP au login (`MfaChallengeUseCase`).
   *
   * Retourne `{ ok: true, factorId }` si le code est valide. Sinon
   * `{ ok: false }` — le use-case traduit en 401 `auth.mfa_invalid`.
   *
   * ⚠️ N'incrémente PAS de compteur d'échec (contrairement à
   * `verification_challenges`). Le rate-limit est géré au niveau de
   * l'endpoint `/v1/auth/login` (par utilisateur + IP).
   *
   * ⚠️ Met à jour `last_used_at` en best-effort après succès.
   *
   * @returns `{ ok: true, factorId }` ou `{ ok: false }`
   */
  async verifyTotpForLogin(
    ctx: TenantContext,
    userId: string,
    code: string,
  ): Promise<{ ok: true; factorId: string } | { ok: false }> {
    const factor = await this.repo.findConfirmedTotpForUser(ctx, userId);
    if (!factor || !factor.secretReference) {
      return { ok: false };
    }
    let secret: string;
    try {
      secret = await this.resolveStoredSecret(factor.secretReference);
    } catch {
      // Secret invalide ou Vault indisponible : journaliser sans exposer
      // l'état interne au client.
      this.logger.error(
        `verifyTotpForLogin(): secret resolution failed (user=${userId}, factor=${factor.id})`,
      );
      return { ok: false };
    }
    if (!this.totp.verifyCode(secret, code)) {
      return { ok: false };
    }

    // Best-effort, ne bloque pas le login.
    await this.repo.touchLastUsed(ctx, userId, factor.id);
    return { ok: true, factorId: factor.id };
  }

  /**
   * Résout uniquement une référence Vault. Toute ancienne valeur chiffrée
   * ou brute est refusée : les secrets MFA sont stockés exclusivement dans
   * Supabase Vault.
   *
   * @param reference Référence opaque `vault://<uuid>`.
   * @returns Secret TOTP en mémoire uniquement.
   * @throws Error si la valeur n'est pas une référence Vault valide.
   */
  private async resolveStoredSecret(reference: string): Promise<string> {
    if (!VAULT_REFERENCE_PATTERN.test(reference)) {
      throw new Error('Unsupported MFA secret reference format');
    }
    return this.secretVault.resolve(reference);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE LÉGÈRE (cross-use-case)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie si l'utilisateur a un TOTP confirmé et actif.
   *
   * Utilisé par `LoginUseCase` pour distinguer :
   *   - **pas de TOTP** → le login peut réussir sans second facteur
   *   - **TOTP enrôlé** → login exige `mfaCode` (ou 401 `auth.mfa_required`)
   *
   * ⚠️ Retourne un booléen, JAMAIS le secret. Contrairement à
   * `verifyTotpForLogin()` qui retourne `{ ok: false }` dans les deux cas
   * (pas de TOTP / code faux), cette méthode permet au use-case de
   * **décider quoi faire** avant de demander un code.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur
   * @returns `true` si un TOTP confirmé existe, `false` sinon
   */
  async hasConfirmedTotp(ctx: TenantContext, userId: string): Promise<boolean> {
    const factor = await this.repo.findConfirmedTotpForUser(ctx, userId);
    return factor !== null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MAPPING
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mappe `MfaFactorRow` → `MfaFactorResponseDto`.
   *
   * Retire `secretReference` et `credentialId` (jamais exposés).
   */
  private toResponse(row: MfaFactorRow): MfaFactorResponseDto {
    return {
      id: row.id,
      kind: row.kind,
      label: row.label,
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
    };
  }
}

/**
 * Rôle : Règles métier de `user_sessions` : liste, révocation ciblée,
 * révocation globale (« log out everywhere else »), création (via
 * `LoginUseCase`), mapping `SessionRow` → `SessionResponseDto` (flag
 * `isCurrent`).
 *
 * Ne fait aucun SQL — toutes les requêtes passent par
 * `SessionsRepository`. La génération du jeton de session est
 * déléguée à `SessionTokenService` (infrastructure transverse).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/sessions/sessions.repository.ts`
 *   - `apps/api/src/auth/session-token.service.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `user_sessions` (délégué au repository).
 *
 * À implémenter :
 *   - `listForUser(ctx, userId, query, currentSessionId)`
 *   - `revokeSession(ctx, userId, id, dto, currentSessionId)`
 *   - `revokeAllExceptCurrent(ctx, userId, currentSessionId, dto)`
 *   - `createForUser(ctx, input)` → `{ token, session }`
 *
 * À respecter :
 *   - **Ne jamais retourner `token_hash`** — le `SessionResponseDto`
 *     n'expose que les champs non sensibles.
 *   - `isCurrent` compare `session.id === currentSessionId`.
 *   - `revokeSession` refuse (404) de révoquer une session qui n'appartient
 *     pas à l'utilisateur — le contrôle est déjà fait par le SQL
 *     (`WHERE user_id = $2`), donc un `null` renvoyé = 404.
 *   - `revokeAllExceptCurrent` exige `currentSessionId` non-null
 *     (SessionGuard requis) → 400 sinon.
 *
 * Migrations d'origine : 0002_identity
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { SessionTokenService } from '../../../auth/session-token.service';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  ListSessionsQuery,
  RevokeSessionDto,
  SetCurrentOrganizationDto,
  SessionResponseDto,
} from './sessions.dto';
import { SessionsRepository, type SessionRow } from './sessions.repository';
import { truncateUserAgent } from '../user-agent.js';
import { MyOrganizationsService } from '../organizations/organizations.service';

/**
 * Entrée de `createForUser()` — appelée par `LoginUseCase`.
 */
export interface CreateForUserInput {
  /** UUID de l'utilisateur qui vient de s'authentifier. */
  userId: string;
  /** IP de la requête (`req.ip`). */
  ipAddress: string | null;
  /** User-Agent tronqué à 512 chars. */
  userAgent: string | null;
  /** UUID de l'appareil (nullable). */
  deviceId: string | null;
  /** UUID de l'organisation (nullable). */
  organizationId: string | null;
  /** TTL absolu de la session (secondes). */
  ttlSeconds: number;
}

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly repo: SessionsRepository,
    private readonly sessionToken: SessionTokenService,
    private readonly myOrganizations: MyOrganizationsService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les sessions de l'utilisateur courant.
   *
   * @param ctx              Contexte tenant
   * @param userId           UUID de l'utilisateur (typiquement `ctx.userId`)
   * @param query            Filtre (`includeRevoked`)
   * @param currentSessionId ID de la session qui émet la requête (pour `isCurrent`)
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
    query: ListSessionsQuery,
    currentSessionId: string | null,
  ): Promise<SessionResponseDto[]> {
    const rows = await this.repo.listForUser(ctx, userId, query.includeRevoked);
    return rows.map((row) => this.toResponse(row, currentSessionId));
  }

  /**
   * Récupère une session précise pour une fiche utilisateur plateforme.
   *
   * @param ctx Contexte authentifié de l'administrateur.
   * @param userId UUID du compte propriétaire.
   * @param sessionId UUID de la session.
   * @returns La session sans `token_hash`, ou 404 si elle n'appartient pas au compte.
   */
  async findSessionForUser(
    ctx: TenantContext,
    userId: string,
    sessionId: string,
  ): Promise<SessionResponseDto> {
    const row = await this.repo.findByIdForUser(ctx, userId, sessionId);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/auth-session-not-found',
        title: 'Session introuvable',
        status: 404,
        detail: "Cette session n'existe pas pour cet utilisateur.",
        code: 'auth.session_not_found',
      });
    }

    return this.toResponse(row, null);
  }

  /**
   * Enregistre ou désélectionne l'organisation active sur la session
   * courante. Une sélection est vérifiée contre les accès de l'utilisateur.
   *
   * @throws UnauthorizedException si aucune session courante n'est fournie.
   * @throws NotFoundException si l'organisation est inaccessible ou la
   *         session n'est plus active.
   */
  async setCurrentOrganization(
    ctx: TenantContext,
    userId: string,
    currentSessionId: string | null,
    input: SetCurrentOrganizationDto,
  ): Promise<SessionResponseDto> {
    if (!currentSessionId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-session-required',
        title: 'Session requise',
        status: 401,
        code: 'auth.session_required',
      });
    }

    if (input.organizationId !== null) {
      const organizations = await this.myOrganizations.list(ctx);
      if (
        !organizations.items.some(
          (organization) => organization.id === input.organizationId,
        )
      ) {
        throw new NotFoundException({
          type: 'https://guc.cm/errors/organization-not-found',
          title: 'Organisation introuvable',
          status: 404,
          code: 'organization.not_found',
        });
      }
    }

    const updated = await this.repo.setCurrentOrganization(
      ctx,
      userId,
      currentSessionId,
      input.organizationId,
    );
    if (!updated) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/auth-session-not-found',
        title: 'Session ou organisation introuvable',
        status: 404,
        detail:
          'La session courante ou cette organisation n’est plus disponible.',
        code: 'auth.session_not_found',
      });
    }
    return this.toResponse(updated, currentSessionId);
  }

  /**
   * Récupère la préférence d'organisation de l'appareil et l'ignore si
   * l'utilisateur n'a plus accès à cette organisation.
   *
   * @returns L'identifiant accessible, ou `null` sans appareil/préférence.
   */
  async findLatestOrganizationForDevice(
    ctx: TenantContext,
    userId: string,
    deviceId: string | null,
  ): Promise<string | null> {
    if (!deviceId) return null;

    // Le repository vérifie la préférence et l'accès courant dans la même
    // transaction RLS. Cela évite une seconde acquisition de connexion pour
    // vérifier les memberships puis l'état ouvert de l'organisation.
    return this.repo.findLatestOrganizationForDevice(ctx, userId, deviceId);
  }

  /**
   * Récupère la préférence d'organisation à partir de l'identifiant appareil
   * fourni par le client. Peut s'exécuter en parallèle de la résolution du
   * device interne pendant un login.
   */
  async findLatestOrganizationForClientDevice(
    ctx: TenantContext,
    userId: string,
    clientDeviceId: string | null,
  ): Promise<string | null> {
    if (!clientDeviceId) return null;

    return this.repo.findLatestOrganizationForClientDevice(
      ctx,
      userId,
      clientDeviceId,
    );
  }

  async countActiveForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<number> {
    return this.repo.countActiveForUser(ctx, userId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RÉVOCATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque une session précise de l'utilisateur courant.
   *
   * @param ctx              Contexte tenant
   * @param userId           UUID de l'utilisateur (typiquement `ctx.userId`)
   * @param id               UUID de la session à révoquer
   * @param dto              Motif optionnel
   * @param currentSessionId ID de la session courante (pour `isCurrent`)
   * @throws NotFoundException (404) si la session n'existe pas ou
   *         n'appartient pas à l'utilisateur.
   */
  async revokeSession(
    ctx: TenantContext,
    userId: string,
    id: string,
    dto: RevokeSessionDto,
    currentSessionId: string | null,
  ): Promise<SessionResponseDto> {
    const updated = await this.repo.revoke(ctx, userId, id, dto.reason ?? null);
    if (!updated) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/auth-session-not-found',
        title: 'Session introuvable',
        status: 404,
        detail:
          "Cette session n'existe pas ou n'appartient pas à votre compte.",
        code: 'auth.session_not_found',
      });
    }
    this.logger.log(`Session révoquée (user=${userId}, session=${id})`);
    return this.toResponse(updated, currentSessionId);
  }

  /**
   * Révoque toutes les sessions **sauf** la session courante.
   *
   * Équivalent d'un « logout everywhere else » — utile après détection
   * d'une compromission (mot de passe fuité, appareil perdu, etc.).
   *
   * @param ctx              Contexte tenant
   * @param userId           UUID de l'utilisateur
   * @param currentSessionId ID de la session à conserver (obligatoire)
   * @param dto              Motif optionnel
   * @throws BadRequestException si `currentSessionId` est null (guards manquants).
   */
  async revokeAllExceptCurrent(
    ctx: TenantContext,
    userId: string,
    currentSessionId: string | null,
    dto: RevokeSessionDto,
  ): Promise<{ revoked: number }> {
    if (!currentSessionId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-session-context-missing',
        title: 'Contexte de session manquant',
        status: 400,
        detail:
          'Cette opération nécessite une session courante. Utilisez ' +
          '`POST /v1/auth/logout` pour fermer la session courante.',
        code: 'auth.session_context_missing',
      });
    }
    const revoked = await this.repo.revokeAllExcept(
      ctx,
      userId,
      currentSessionId,
      dto.reason ?? null,
    );
    this.logger.log(
      `Révocation globale (user=${userId}, except=${currentSessionId}, count=${revoked})`,
    );
    return { revoked };
  }

  /**
   * Révoque TOUTES les sessions actives d'un utilisateur, sans exception.
   *
   * Utilisé par `PasswordResetUseCase.executeConfirm()` — après un reset
   * réussi, aucune session n'est présumée sûre (le compte était
   * potentiellement compromis).
   *
   * ⚠️ **Pas de `currentSessionId`** — l'appelant est anonyme (endpoint
   * public `POST /v1/auth/password-reset/confirm`).
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur
   * @param reason Motif journalisé (`password_reset` par défaut)
   * @returns Nombre de sessions révoquées
   */
  async revokeAllForUser(
    ctx: TenantContext,
    userId: string,
    reason?: string,
  ): Promise<number> {
    const revoked = await this.repo.revokeAllForUser(
      ctx,
      userId,
      reason ?? 'password_reset',
    );
    this.logger.log(
      `Révocation totale (user=${userId}, reason=${reason ?? 'password_reset'}, count=${revoked})`,
    );
    return revoked;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CRÉATION (appelée par LoginUseCase)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle session pour un utilisateur authentifié.
   *
   * Génère un jeton opaque via `SessionTokenService`, stocke son
   * empreinte SHA-256 dans `user_sessions.token_hash`, retourne le jeton
   * brut pour le `Set-Cookie` de la réponse HTTP.
   *
   * ⚠️ **Le `ctx.userId` DOIT être positionné au `input.userId`** —
   * c'est la responsabilité du `LoginUseCase` (RLS).
   *
   * @param ctx   Contexte tenant
   * @param input Identité + device + TTL
   * @returns `{ token, session }` — `token` à mettre dans le cookie,
   *          `session` à renvoyer au client.
   */
  async createForUser(
    ctx: TenantContext,
    input: CreateForUserInput,
  ): Promise<{ token: string; session: SessionResponseDto }> {
    const { token, tokenHash } = this.sessionToken.generate();
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);

    const row = await this.repo.create(ctx, {
      userId: input.userId,
      tokenHash,
      ipAddress: input.ipAddress,
      userAgent: truncateUserAgent(input.userAgent),
      deviceId: input.deviceId,
      organizationId: input.organizationId,
      expiresAt,
    });

    this.logger.log(
      `Session créée (user=${input.userId}, session=${row.id}, expiresAt=${expiresAt.toISOString()})`,
    );

    return { token, session: this.toResponse(row, row.id) };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MAPPING
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mappe `SessionRow` → `SessionResponseDto`. Aucun champ sensible
   * n'apparaît dans la réponse (`token_hash` n'est jamais sélectionné
   * par le repository).
   */
  private toResponse(
    row: SessionRow,
    currentSessionId: string | null,
  ): SessionResponseDto {
    return {
      id: row.id,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
      revocationReason: row.revocationReason,
      deviceId: row.deviceId,
      organizationId: row.organizationId,
      taxCountryCode: row.taxCountryCode,
      isCurrent: currentSessionId !== null && row.id === currentSessionId,
    };
  }
}

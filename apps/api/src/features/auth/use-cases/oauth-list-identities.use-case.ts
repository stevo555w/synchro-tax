/**
 * Rôle : Cas d'usage « lister les liens OAuth de l'utilisateur courant »
 * — endpoint `GET /v1/me/oauth/identities`. Self-service, session
 * requise (`SessionGuard`).
 *
 * ⚠️ **Pendant de `OAuthAuthorizeUseCase`** — les 2 endpoints
 *    `/v1/me/oauth/*` sont des use-cases (symétrie), tandis que les
 *    endpoints `/v1/auth/oauth/*` passent par `OAuthService`.
 *    Séparation cohérente : préfixe `/me/*` → use-case dédié.
 *
 * ⚠️ **Projection publique** — `subject` JAMAIS exposé (identifiant
 *    immuable chez le provider → corrélation cross-service). Map
 *    `UserIdentityProviderRow` → `OAuthIdentityResponse`.
 *
 * ⚠️ **Pas de pagination** — 3 rows max (un par provider whitelisté).
 *
 * Dépend de :
 *   - `../oauth/oauth.repository.ts` (`findByUserId`)
 *   - `../oauth/oauth.dto.ts` (`ListOAuthIdentitiesResponseDto`,
 *     `OAuthIdentityResponse`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *   - `@nestjs/common`
 *
 * Ressources DB touchées : `user_identity_providers` (SELECT).
 *
 * Utilisé par :
 *   - `apps/api/src/features/auth/sessions/me.controller.ts`
 *
 * Migrations d'origine : `0002_identity`, `0011_row_level_security`.
 */

import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import type {
  ListOAuthIdentitiesResponseDto,
  OAuthIdentityResponse,
} from '../oauth/oauth.dto';
import {
  OAuthRepository,
  type UserIdentityProviderRow,
} from '../oauth/oauth.repository';

@Injectable()
export class OAuthListIdentitiesUseCase {
  private readonly logger = new Logger(OAuthListIdentitiesUseCase.name);

  constructor(private readonly identities: OAuthRepository) {}

  /**
   * Liste les liens OAuth actifs de l'utilisateur courant.
   *
   * @param ctx Contexte tenant — `userId` requis (SessionGuard).
   * @returns `ListOAuthIdentitiesResponseDto` — `{ items }`.
   *
   * @throws UnauthorizedException (401, `auth.session_required`) si
   *         `ctx.userId` absent (bug de câblage SessionGuard).
   */
  async execute(ctx: TenantContext): Promise<ListOAuthIdentitiesResponseDto> {
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Authentification requise',
        status: 401,
        detail:
          'La consultation de vos liens OAuth nécessite une session ' +
          'authentifiée. Reconnectez-vous puis réessayez.',
        code: 'auth.session_required',
      });
    }

    const rows = await this.identities.findByUserId(ctx);

    this.logger.debug(
      `OAuth list identities (user=${ctx.userId}, count=${rows.length})`,
    );

    return { items: rows.map(toIdentityResponse) };
  }

  /**
   * Liste les liens OAuth d'un utilisateur **arbitraire** — scope admin
   * (`GET /v1/platform/users/:id/oauth-identities`).
   *
   * ⚠️ **Pendant admin de `execute()`** — `execute()` retourne les liens
   *    de `ctx.userId` (self-service). Cette méthode retourne ceux de
   *    `targetUserId` (admin consult un AUTRE compte). Le `ctx.userId`
   *    reste l'admin authentifié (traçabilité), pas le compte cible.
   *
   * ⚠️ **Bypass RLS côté repo** — `findByUserIdSystem` (pool admin). Un
   *    `findByUserId(ctx)` classique retournerait les liens de l'ADMIN
   *    (RLS `user_id = app_user_id()`), pas du compte ciblé.
   *
   * ⚠️ **Permission plateforme requise en amont** — `PlatformRoleGuard`
   *    au niveau du contrôleur. Le use-case ne re-vérifie pas — il fait
   *    confiance au contexte validé. Un appel direct sans guard =
   *    faille d'exposition, mais le contrôleur est le seul entry point
   *    (`PlatformUsersController` est décoré `@UseGuards(PlatformRoleGuard)`).
   *
   * ⚠️ **Aucune vérification que `targetUserId` existe** — c'est le
   *    rôle du contrôleur (il fait `await this.users.findById(ctx, id)`
   *    AVANT d'appeler ce use-case). Le use-case retourne `{ items: [] }`
   *    si le compte n'a aucun lien — pas d'erreur.
   *
   * @param ctx          Contexte tenant — `userId` = admin authentifié.
   * @param targetUserId UUID du compte cible (PAS `ctx.userId`).
   * @returns `ListOAuthIdentitiesResponseDto` — `{ items }`.
   *
   * @throws UnauthorizedException (401, `auth.session_required`) si
   *         `ctx.userId` absent (bug de câblage SessionGuard).
   */
  async executeForUser(
    ctx: TenantContext,
    targetUserId: string,
  ): Promise<ListOAuthIdentitiesResponseDto> {
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Authentification requise',
        status: 401,
        detail:
          'La consultation des liens OAuth nécessite une session ' +
          'authentifiée.',
        code: 'auth.session_required',
      });
    }

    const rows = await this.identities.findByUserIdSystem(targetUserId);

    this.logger.debug(
      `OAuth list identities (admin=${ctx.userId}, target=${targetUserId}, ` +
        `count=${rows.length})`,
    );

    return { items: rows.map(toIdentityResponse) };
  }
}

/**
 * Mappe `UserIdentityProviderRow` → `OAuthIdentityResponse` (DTO public).
 *
 * ⚠️ **`subject` exclu** — identifiant immuable du provider (`sub`
 *    OIDC ou `id` Facebook). Sa présence côté HTTP permettrait à un
 *    attaquant de corréler les comptes entre services.
 *
 * ⚠️ **`lastUsedAt` nullable** — `null` si le lien n'a jamais servi
 *    pour un login. Mise à jour par `OAuthCallbackUseCase`.
 */
function toIdentityResponse(
  row: UserIdentityProviderRow,
): OAuthIdentityResponse {
  return {
    provider: row.provider,
    email: row.email,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    linkedAt: row.linkedAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

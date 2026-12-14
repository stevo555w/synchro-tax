/**
 * Rôle : Cas d'usage « révoquer un accès (grant) » — retire un rôle
 * attribué à un membre d'une organisation (`access_grants`) avec un
 * motif journalisé. La révocation est **terminale** : le grant passe en
 * `status='revoked'` et ne peut plus être réactivé (pour redonner
 * l'accès, il faut créer un nouveau grant).
 *
 * ⚠️ **Garde-fou dernier `org_owner`** : le trigger DB
 *    `access_grants_keep_owner` refuse la révocation du dernier grant
 *    `org_owner` actif d'une organisation — un org sans owner ne peut
 *    plus être administré. Le trigger lève **SQLSTATE 23514**
 *    (`check_violation`) ; le `ProblemDetailsFilter` mappe en **409
 *    Conflict**. Pas de pré-check applicatif pour éviter les race
 *    conditions (deux révocations concurrentes contourneraient un
 *    pré-check séquentiel).
 *
 * ⚠️ **Idempotence côté service** : révoquer un grant déjà révoqué
 *    retourne `null` (le repo filtre `WHERE status='active'`). Le
 *    use-case mappe en **404** — on ne révèle pas à un appelant non
 *    autorisé l'existence d'un grant révoqué (anti-énumération).
 *
 * ⚠️ **Le motif (`reason`)** est un champ DTO **obligatoire** (3–200
 *    chars) mais **non persisté en base** — il n'existe pas de colonne
 *    `revocation_reason` sur `access_grants`. Il est :
 *      - journalisé en `debug` dans les logs Nest (traçabilité dev) ;
 *      - ajouté au contexte de `AuditInterceptor` (audit `grant.revoked`)
 *        côté middleware — voir la docstring du DTO.
 *
 * ⚠️ **Contexte org-scoped obligatoire** : `ctx.organizationId` doit être
 *    posé par `OrganizationGuard` (route
 *    `DELETE /v1/organizations/:organizationId/access-grants/:grantId`).
 *    Son absence est un bug de câblage → **500**.
 *
 * ⚠️ **RLS de `access_grants`** : la policy filtre via
 *    `membership_id IN (SELECT id FROM organization_memberships WHERE
 *    organization_id = ANY(app_organization_ids()))`. Un grant d'une
 *    autre organisation → `null` (404) — pas de fuite cross-tenant.
 *
 * Dépend de :
 *   - `../access-grants/access-grants.repository.ts` (`revoke`)
 *   - `../access-grants/access-grants.dto.ts` (`RevokeAccessGrantDto`,
 *     `AccessGrantResponse` — **import direct depuis la source**, pas
 *     depuis une façade agrégée)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `access_grants` (UPDATE), `organization_memberships`
 *   (via la policy RLS).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccessGrantResponse,
  RevokeAccessGrantDto,
} from '../grants/grants.dto';
import {
  AccessGrantsRepository,
  type AccessGrantsRow,
} from '../grants/grants.repository';

@Injectable()
export class RevokeAccessUseCase {
  private readonly logger = new Logger(RevokeAccessUseCase.name);

  constructor(private readonly grants: AccessGrantsRepository) {}

  /**
   * Révoque un access grant actif (statut `active` → `revoked`).
   *
   * @param ctx     Contexte tenant (`organizationId` + `userId` requis)
   * @param grantId UUID du grant à révoquer (path param)
   * @param dto     Motif de révocation (3–200 chars) — journalisé, non
   *                stocké en base
   * @returns Le DTO du grant révoqué
   *
   * @throws InternalServerErrorException (500) si `organizationId` ou
   *         `userId` absent (bug de câblage côté contrôleur)
   * @throws NotFoundException (404) si le grant est introuvable, déjà
   *         révoqué, ou hors du périmètre de l'organisation (RLS)
   * @throws ConflictException (409) — remontée par le `ProblemDetailsFilter`
   *         si le trigger `access_grants_keep_owner` rejette (dernier
   *         `org_owner` actif)
   */
  async execute(
    ctx: RequestContext,
    grantId: string,
    dto: RevokeAccessGrantDto,
  ): Promise<AccessGrantResponse> {
    const orgId = this.requireOrgId(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'RevokeAccessUseCase : userId manquant (SessionGuard ?)',
      );
    }

    // ── 1. Révocation via le repo (filtre status='active' + RLS) ──────
    //    Le trigger `access_grants_keep_owner` peut rejeter la mutation
    //    si c'est le dernier owner — SQLSTATE 23514 → filtre global → 409.
    const row = await this.grants.revoke(ctx, grantId, ctx.userId);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Accès introuvable',
        status: 404,
        detail:
          'Aucun accès actif ne correspond à cet identifiant ' +
          '(déjà révoqué, introuvable ou hors de votre organisation).',
        code: 'access_grants.not_found_or_revoked',
      });
    }

    // ── 2. Log (le motif n'est pas en base — traçabilité logs Nest) ──
    this.logger.log(
      `Accès révoqué (id=${grantId}, org=${orgId}, by=${ctx.userId}, ` +
        `reason=${dto.reason})`,
    );

    // ── 3. Mapping vers le DTO OpenAPI ────────────────────────────────
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par
   * `OrganizationGuard` avant d'atteindre le use-case. Son absence est
   * un bug de câblage (endpoint sans `OrganizationGuard`) → 500.
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'RevokeAccessUseCase : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Mappe `AccessGrantsRow` → `AccessGrantResponse` (DTO OpenAPI).
   *
   * ⚠️ Duplication volontaire du mapping porté par
   *    `AccessGrantsService.toResponse` (privé). Le use-case reste
   *    autonome — pas de dépendance au service.
   */
  private toResponse(row: AccessGrantsRow): AccessGrantResponse {
    return {
      id: row.id,
      membershipId: row.membershipId,
      roleId: row.roleId,
      status: row.status,
      periodFrom: row.periodFrom,
      periodTo: row.periodTo,
      validUntil: row.validUntil?.toISOString() ?? null,
      grantedBy: row.grantedBy,
      grantedAt: row.grantedAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
      revokedBy: row.revokedBy,
    };
  }
}

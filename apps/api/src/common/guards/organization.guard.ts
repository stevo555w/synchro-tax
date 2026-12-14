/**
 * Rôle : Lit `:organizationId` du path, vérifie que l'utilisateur a une
 * appartenance active à cette organisation, construit la liste d'organisations
 * accessibles pour la RLS multi-org, et enrichit `request.context`.
 *
 * Dépend de :
 *   - apps/api/src/database/tenant-context.ts (TenantContextRunner)
 *   - apps/api/src/common/decorators/current-context.decorator.ts
 *   - apps/api/src/common/guards/session.guard.ts (doit être exécuté AVANT)
 *
 * Ressources DB touchées : organization_memberships
 *
 * À respecter :
 *   - Lit `:organizationId` depuis `req.params` (jamais depuis le body).
 *   - Charge TOUTES les organisations de l'utilisateur (`organizationIds`)
 *     pour que la RLS multi-org fonctionne — un utilisateur peut avoir
 *     plusieurs orgs et le contexte les porte toutes.
 *   - Vérifie l'appartenance active à l'org cible : `status = 'active'`.
 *   - Refus → 404 (JAMAIS 403) : ne pas révéler l'existence de l'org.
 *   - Pose `organizationId`, `organizationIds`, `membershipId` dans le
 *     contexte (partagé avec `PermissionsGuard`).
 *   - Routes sans `:organizationId` (ex. `/v1/me/*`) : le guard est un
 *     no-op (laisse passer si l'utilisateur est authentifié).
 *
 * ⚠️ Hypothèse RLS : `organization_memberships` doit autoriser SELECT quand
 * `user_id = current_setting('app.user_id')`. On pose donc le `userId` connu
 * (chargé par SessionGuard) avant la lookup — contrairement à SessionGuard,
 * ici le contexte est déjà partiel.
 *
 * Migrations d'origine : 0003_organizations_access
 */

import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { TenantContextRunner } from '../../database/tenant-context';
import { getOrInitContext } from '../decorators/current-context.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  ANY_PERMISSION_METADATA_KEY,
  PERMISSION_METADATA_KEY,
} from '../decorators/require-permission.decorator';

/**
 * Ligne de membership active retournée par la lookup.
 */
interface MembershipRow {
  /** `organization_memberships.id` */
  membership_id: string;
  /** `organization_memberships.organization_id` */
  organization_id: string;
}

@Injectable()
export class OrganizationGuard implements CanActivate {
  private readonly logger = new Logger(OrganizationGuard.name);

  constructor(
    private readonly runner: TenantContextRunner,
    private readonly reflector: Reflector,
  ) {}

  /**
   * Vérifie l'appartenance et enrichit le contexte multi-org.
   *
   * @param context Contexte d'exécution Nest
   * @returns `true` si l'accès est autorisé
   * @throws UnauthorizedException si `SessionGuard` n'a pas posé `userId`
   * @throws NotFoundException si `:organizationId` est absent du membership
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // ── Bypass @Public() ────────────────────────────────────────────────
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const ctx = getOrInitContext(req);

    // ── 1. Prérequis : SessionGuard a posé userId ──────────────────────
    if (ctx.userId === null) {
      // Erreur de configuration (guard manquant) → 401 explicite
      throw new UnauthorizedException();
    }

    // ── 2. Route sans :organizationId → no-op ──────────────────────────
    const pathOrgId = (req.params as Record<string, string | undefined>)
      .organizationId;
    const anyRequired = this.reflector.getAllAndOverride<string[]>(
      ANY_PERMISSION_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    const required = this.reflector.getAllAndOverride<string[]>(
      PERMISSION_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiresOrganizationContext = [
      ...(anyRequired ?? []),
      ...(required ?? []),
    ].some((permission) => !permission.startsWith('platform.'));

    if (!pathOrgId && !requiresOrganizationContext) {
      return true;
    }
    const targetOrganizationId = pathOrgId ?? ctx.organizationId;
    if (!targetOrganizationId) return true;

    // ── 3. Charge TOUTES les memberships actives de l'utilisateur ──────
    //    `organizationIds` sert à la RLS multi-org (toutes les orgs
    //    accessibles, pas seulement celle du path).
    const memberships = await this.runner.run(
      { userId: ctx.userId, organizationIds: [] },
      async (q) => {
        const { rows } = await q.query<MembershipRow>(
          `SELECT om.id AS membership_id, om.organization_id
             FROM organization_memberships om
            WHERE om.user_id = $1
              AND om.status = 'active'`,
          [ctx.userId],
        );
        return rows;
      },
    );

    // ── 4. Vérifie l'org cible parmi les memberships ───────────────────
    const target = memberships.find(
      (m) => m.organization_id === targetOrganizationId,
    );
    if (!target) {
      if (
        pathOrgId &&
        req.method === 'GET' &&
        (anyRequired?.includes('platform.manage_users') ||
          required?.includes('platform.manage_users'))
      ) {
        ctx.organizationId = targetOrganizationId;
        ctx.organizationIds = [
          ...new Set([
            ...memberships.map((m) => m.organization_id),
            targetOrganizationId,
          ]),
        ];
        ctx.membershipId = null;
        return true;
      }

      // 404 et non 403 : ne pas révéler que l'org existe
      this.logger.debug(
        `Refus org : user=${ctx.userId} n'appartient pas à ${targetOrganizationId} (${memberships.length} memberships actives)`,
      );
      throw new NotFoundException();
    }

    // ── 5. Pose le contexte multi-org ──────────────────────────────────
    ctx.organizationId = targetOrganizationId;
    ctx.membershipId = target.membership_id;
    ctx.organizationIds = memberships.map((m) => m.organization_id);

    return true;
  }
}

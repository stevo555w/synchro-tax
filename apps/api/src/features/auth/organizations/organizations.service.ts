/**
 * Rôle : Agrégat « mes organisations » — projection + sérialisation
 * (staff + client + fournisseur).
 *
 * ⚠️ **Fix RLS sur `/v1/me/*`** : `OrganizationGuard` est no-op (pas de
 *    `:organizationId` dans le path), donc `ctx.organizationIds = []`.
 *    Le JOIN `organizations × organization_memberships` retournerait
 *    0 ligne (RLS bloque tout sauf les orgs publiées).
 *
 *    Solution : pré-charger les IDs d'orgs accessibles via
 *    `repo.listUserOrgIds(ctx, userId)` (RLS-safe : policies
 *    `organization_memberships_self_read` et `business_parties_self_read`
 *    filtrées par `user_id = app_user_id()`),
 *    puis construire un `TenantContext` scopé pour `listForUser`.
 *
 * ⚠️ **Ne PAS construire un `RequestContext` complet** — le repo
 *    consomme `TenantContext`, pas la surface complète (`permissions`,
 *    `organizationId`, etc. n'ont pas de sens ici).
 *
 * ⚠️ **Un user peut apparaître DEUX FOIS** pour la même org (staff ET
 *    client). Le frontend doit router selon `kind`.
 *
 * Dépend de :
 *   - `./organizations.repository.ts`
 *   - `./organizations.dto.ts`
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 *   - `0030_organization_memberships_self_read`
 */

import {
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';

import { RedisCacheService } from '../../../common/redis/redis-cache.service';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  ListMyOrganizationsResponseDto,
  MyOrganizationActivityEventDto,
  MyOrganizationItemDto,
} from './organizations.dto';
import {
  MyOrganizationsRepository,
  type MyOrganizationRow,
} from './organizations.repository';

@Injectable()
export class MyOrganizationsService {
  private readonly logger = new Logger(MyOrganizationsService.name);

  constructor(
    private readonly repo: MyOrganizationsRepository,
    @Optional() private readonly cache?: RedisCacheService,
  ) {}

  /**
   * Liste toutes les organisations accessibles au compte authentifié
   * (staff + client + fournisseur).
   *
   * ⚠️ Le tri est appliqué par le repo (`joinedAt DESC, displayName ASC`).
   *
   * @param ctx Contexte tenant self-service (`{ userId, organizationIds: [] }`)
   * @throws UnauthorizedException (401) si `ctx.userId` absent
   */
  async list(ctx: TenantContext): Promise<ListMyOrganizationsResponseDto> {
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-required',
        title: 'Authentification requise',
        status: 401,
        code: 'auth.required',
      });
    }

    // 1. Charge les IDs d'orgs accessibles (RLS-safe)
    const orgIds = await this.repo.listUserOrgIds(ctx, ctx.userId);

    // 2. Contexte scopé pour le JOIN sur `organizations`
    const scopedCtx: TenantContext = {
      userId: ctx.userId,
      organizationIds: orgIds,
    };

    // 3. Les lectures partagent le même scope mais sont indépendantes.
    const [rows, recentActivity] = await Promise.all([
      this.repo.listForUser(scopedCtx, ctx.userId),
      orgIds.length > 0
        ? this.repo.listRecentActivity(scopedCtx, ctx.userId)
        : Promise.resolve([]),
    ]);

    this.logger.debug(
      `Mes organisations (user=${ctx.userId}, ${rows.length} entrées, ` +
        `${orgIds.length} orgs distinctes)`,
    );

    return {
      items: rows.map((r) => this.toItem(r)),
      recentActivity: recentActivity.map(
        (event): MyOrganizationActivityEventDto => ({
          ...event,
          occurredAt: event.occurredAt.toISOString(),
        }),
      ),
    };
  }

  /**
   * Read model destiné à l'écran de sélection et à l'hydratation du
   * dashboard. Le cache partagé évite de recalculer les compteurs et
   * l'activité lors des rechargements rapprochés.
   *
   * ⚠️ Le résultat est scoppé à l'utilisateur connecté et expire après
   *    30 secondes. Les routes qui autorisent une opération continuent
   *    de vérifier les memberships et les permissions en base; ne pas
   *    utiliser ce cache comme décision d'accès.
   *
   * @param ctx Contexte de session courant.
   * @returns Organisations et activité récente visibles par l'utilisateur.
   */
  async listForCurrentUserReadModel(
    ctx: TenantContext,
  ): Promise<ListMyOrganizationsResponseDto> {
    if (!ctx.userId || !this.cache) return this.list(ctx);

    return this.cache.rememberJson(
      `guc:read-model:organizations:v1:${ctx.userId}`,
      30,
      () => this.list(ctx),
    );
  }

  /**
   * Vérifie rapidement l'accès à une organisation sans charger ses détails,
   * compteurs ni activité récente.
   */
  async hasAccessToOrganization(
    ctx: TenantContext,
    userId: string,
    organizationId: string,
  ): Promise<boolean> {
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-required',
        title: 'Authentification requise',
        status: 401,
        code: 'auth.required',
      });
    }

    const orgIds = await this.repo.listUserOrgIds(ctx, userId);
    if (!orgIds.includes(organizationId)) return false;

    return this.repo.isOrganizationOpen(
      { ...ctx, organizationIds: orgIds },
      organizationId,
    );
  }

  /**
   * Mapping `MyOrganizationRow → MyOrganizationItemDto`.
   * `joinedAt` converti en ISO string.
   */
  private toItem(row: MyOrganizationRow): MyOrganizationItemDto {
    return {
      id: row.id,
      organizationKind: row.organizationKind,
      slug: row.slug,
      displayName: row.displayName,
      logoUrl: row.logoUrl,
      coverUrl: row.coverUrl,
      countryCode: row.countryCode,
      kind: row.kind,
      status: row.status,
      joinedAt: row.joinedAt.toISOString(),
      roleCode: row.roleCode,
      details: row.details,
      overview: row.overview,
    };
  }
}

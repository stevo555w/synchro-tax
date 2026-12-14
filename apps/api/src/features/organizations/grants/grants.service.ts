/**
 * Rôle : Règles métier de `access_grants` — **attribution** de rôles
 * supplémentaires à un membership existant, avec périmètre de période
 * comptable et durée de validité.
 *
 * ⚠️ **Périmètre strict** — ce service n'expose **QUE `list` et
 *    `create`**. La **révocation** (`revoke`) a été **déplacée** vers
 *    `RevokeAccessUseCase` (Vague 4) pour deux raisons :
 *      1. **Audit trail** : le use-case journalise le motif `reason`
 *         dans `audit_events.metadata` via `AuditInterceptor`. Le
 *         service ignorait ce motif (pas de colonne `revocation_reason`
 *         sur `access_grants`) — passer par le use-case garantit un
 *         audit cohérent avec les autres flux de révocation
 *         (`AcceptInvitationUseCase` côté membership).
 *      2. **Garde-fou dernier `org_owner`** : le trigger DB
 *         `access_grants_keep_owner` rejette la révocation du dernier
 *         `org_owner` actif (SQLSTATE 23514). Le use-case orchestre
 *         l'appel et le filtre global mappe en 409 — le service n'a
 *         pas à gérer cette logique.
 *
 * ⚠️ **Role scope (create)** : le `roleId` doit référencer un rôle
 *    `organization` (custom de cette org OU système) — un rôle
 *    `platform` (`platform_admin`, etc.) est rejeté (400). Le check
 *    passe par `repo.findActiveRoleInOrg`.
 *
 * ⚠️ **Idempotence (create)** : index unique partiel
 *    `access_grants_active_key`
 *    (`membership_id`, `role_id`, `COALESCE(period_from, '-infinity')`,
 *    `COALESCE(period_to, 'infinity')`) WHERE `status='active'`
 *    interdit deux grants identiques actifs. Un doublon → SQLSTATE
 *    23505 → 409 via `ProblemDetailsFilter`. **Pas de pré-check
 *    applicatif** (race condition possible) — la contrainte DB est la
 *    source de vérité.
 *
 * ⚠️ **`membershipId` — paramètre explicite** : le service reçoit
 *    `membershipId` en 2ᵉ argument (extrait du **path** par le
 *    contrôleur, jamais du body). Le schéma `CreateAccessGrantSchema`
 *    (`.strict()`) rejette tout `membershipId` dans le body → 400.
 *
 * ⚠️ **`validUntil`** : le service convertit la string ISO du DTO en
 *    `Date` object avant l'INSERT (le repo attend `Date | null`). Une
 *    string invalide est déjà rejetée en amont par Zod
 *    (`.iso.datetime()`).
 *
 * Dépend de :
 *   - `./access-grants.repository.ts` (`listByOrganization`, `create`,
 *     `findActiveRoleInOrg`)
 *   - `./access-grants.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées :
 *   - `access_grants` (SELECT + INSERT)
 *   - `organization_memberships` (via la RLS policy de `access_grants`
 *     — `membership_id IN (SELECT id FROM organization_memberships
 *     WHERE organization_id = ANY(app_organization_ids()))`)
 *   - `roles` (SELECT via `findActiveRoleInOrg` — create uniquement)
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccessGrantResponse,
  CreateAccessGrantDto,
  ListAccessGrantsQuery,
  ListAccessGrantsResponseDto,
  PlatformAccessGrantResponse,
  PlatformListAccessGrantsResponseDto,
} from './grants.dto';
import {
  AccessGrantsRepository,
  type AccessGrantsRow,
  type PlatformAccessGrantRow,
} from './grants.repository';

@Injectable()
export class AccessGrantsService {
  private readonly logger = new Logger(AccessGrantsService.name);

  constructor(private readonly repo: AccessGrantsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des grants de l'organisation courante.
   *
   * Filtres (`ListAccessGrantsQuery`) :
   *    - `membershipId` — restreindre aux grants d'une adhésion précise ;
   *    - `memberSearch` — rechercher par nom, e-mail ou identifiant du membre ;
   *   - `roleId` — restreindre à un rôle précis
   *   - `status` (`active` | `revoked`) — absent = tous
   *   - `cursor` / `limit` (pagination keyset, tri `granted_at DESC, id DESC`)
   *
   * ⚠️ La RLS d'`access_grants` filtre via
   *    `membership_id IN (SELECT id FROM organization_memberships WHERE
   *    organization_id = ANY(app_organization_ids()))` — un membre ne
   *    voit que les grants des memberships de son org. Aucune fuite
   *    cross-tenant possible, même si un `membershipId` d'une autre
   *    org est passé en filtre.
   *
   * @param ctx   Contexte tenant (`organizationId` requis)
   * @param query Filtres + pagination (validés par Zod au contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws InternalServerErrorException (500) si `organizationId`
   *         absent (bug de câblage côté contrôleur)
   */
  async list(
    ctx: RequestContext,
    query: ListAccessGrantsQuery,
  ): Promise<ListAccessGrantsResponseDto> {
    const orgId = this.requireOrgId(ctx);
    const { rows, nextCursor } = await this.repo.listByOrganization(
      ctx,
      orgId,
      query,
    );
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Charge un grant d'accès par ID en contexte org-scoped.
   *
   * ⚠️ **Cas particulier — le grant n'a PAS d'`organizationId` direct**.
   *    Il référence `membershipId`, qui référence `organizationId`. La
   *    vérification d'appartenance passe par un JOIN SQL :
   *    `repo.grantBelongsToOrganization(ctx, grantId, orgId)`.
   *
   * @throws `InternalServerErrorException` (500) si `organizationId` absent.
   * @throws `NotFoundException` (404, `grants.not_found`).
   */
  async findById(
    ctx: RequestContext,
    grantId: string,
  ): Promise<AccessGrantResponse> {
    const orgId = this.requireOrgId(ctx);
    const row = await this.repo.findById(ctx, grantId);
    const belongs = row
      ? await this.repo.grantBelongsToOrganization(ctx, grantId, orgId)
      : false;
    if (!row || !belongs) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Grant introuvable',
        status: 404,
        detail:
          'Ce grant n’existe pas ou n’appartient pas à cette organisation.',
        code: 'grants.not_found',
      });
    }
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Attribue un rôle supplémentaire à un membre (create).
   *
   * **Validations en cascade** :
   *   1. **Rôle** (`repo.findActiveRoleInOrg`) :
   *      - 404 `roles.not_found_or_wrong_scope` si le rôle n'existe
   *        pas OU est custom d'une AUTRE organisation (protection
   *        cross-tenant)
   *      - 400 `grants.platform_role_forbidden` si `scopeKind='platform'`
   *        (les rôles plateforme ne s'attribuent pas via `access_grants`)
   *   2. **Période cohérente** (défense en profondeur après le refine
   *      Zod) :
   *      - 400 `grants.invalid_period` si `periodTo < periodFrom`
   *   3. **INSERT** :
   *      - 409 via `ProblemDetailsFilter` si doublon actif identique
   *        (SQLSTATE 23505 sur `access_grants_active_key`)
   *
   * ⚠️ **`membershipId`** : transmis par le contrôleur (extrait du
   *    path). Le service suppose qu'il appartient à l'org courante —
   *    RLS + FK `membership_id → organization_memberships` rejettent
   *    sinon.
   *
   * ⚠️ **`grantedBy`** : posé à `ctx.userId` (jamais dans le body).
   *
   * ⚠️ **`validUntil`** : la string ISO du DTO est convertie en `Date`
   *    object avant l'INSERT (le repo attend `Date | null`). Une string
   *    invalide est rejetée en amont par Zod (`.iso.datetime()`).
   *
   * @param ctx          Contexte tenant (`organizationId` + `userId`
   *                     requis)
   * @param membershipId UUID du membership cible (path param)
   * @param dto          Rôle + bornes de période (validés par Zod)
   * @returns Le DTO du grant créé (`status='active'`)
   *
   * @throws InternalServerErrorException (500) si `organizationId` ou
   *         `userId` absent (bug de câblage)
   * @throws NotFoundException (404) si le rôle est introuvable ou
   *         custom d'une autre organisation
   * @throws BadRequestException (400) si rôle plateforme ou période
   *         incohérente
   * @throws ConflictException (409, via filtre global) si un grant
   *         actif identique existe déjà
   */
  async create(
    ctx: RequestContext,
    membershipId: string,
    dto: CreateAccessGrantDto,
  ): Promise<AccessGrantResponse> {
    const orgId = this.requireOrgId(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'AccessGrantsService : userId manquant (SessionGuard ?)',
      );
    }

    // ── 1. Validation du rôle (org-scoped ou système) ─────────────────
    const role = await this.repo.findActiveRoleInOrg(ctx, dto.roleId, orgId);
    if (!role) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Rôle introuvable',
        status: 404,
        detail:
          'Ce rôle n’existe pas ou n’est pas utilisable par cette organisation.',
        code: 'roles.not_found_or_wrong_scope',
      });
    }
    if (role.scopeKind === 'platform') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Rôle plateforme interdit',
        status: 400,
        detail:
          'Les rôles plateforme ne s’attribuent pas via access_grants. ' +
          'Utiliser /v1/platform/users/:id/roles.',
        code: 'grants.platform_role_forbidden',
      });
    }

    // ── 2. Cohérence de la période (défense en profondeur après Zod) ──
    if (dto.periodFrom && dto.periodTo && dto.periodTo < dto.periodFrom) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Période incohérente',
        status: 400,
        detail: '`periodTo` doit être >= `periodFrom`.',
        code: 'grants.invalid_period',
      });
    }

    // ── 3. INSERT access_grants ───────────────────────────────────────
    const row = await this.repo.create(ctx, {
      membershipId,
      roleId: dto.roleId,
      periodFrom: dto.periodFrom ?? null,
      periodTo: dto.periodTo ?? null,
      validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
      grantedBy: ctx.userId,
    });
    this.logger.log(
      `Access grant créé (id=${row.id}, role=${role.code}, org=${orgId})`,
    );
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PLATEFORME — accès cross-org (admin plateforme uniquement)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des grants d'une organisation cible — **version
   * plateforme** (contexte cross-org).
   *
   * ⚠️ **Différence avec `list()`** — la méthode `list()` (org-scoped)
   *    exige `ctx.organizationId` (posé par `OrganizationGuard`). En
   *    contexte plateforme, `ctx.organizationId` est `null` (le
   *    `OrganizationGuard` global est no-op sur les routes
   *    `/v1/platform/*`). Cette méthode accepte donc `organizationId`
   *    en paramètre EXPLICITE.
   *
   * ⚠️ **Sécurité RLS** — `repo.listByOrganization(ctx, organizationId, query)`
   *    filtre déjà par `membership_id IN (SELECT id FROM
   *    organization_memberships WHERE organization_id = $1)`. Un admin
   *    plateforme ne peut PAS lister les grants d'une org dont il ne
   *    serait pas « admin » au sens plateforme (`PlatformRoleGuard`
   *    vérifie le rôle au niveau contrôleur, pas la méthode).
   *
   * ⚠️ **Aucune fuite inter-org** — le filtre RLS + le filtre WHERE
   *    explicite sur `organization_id` sont redondants (défense en
   *    profondeur). Si `PlatformRoleGuard` était défaillant, RLS
   *    bloquerait quand même.
   *
   * ⚠️ **Filtres disponibles** (identiques à `list()`) :
   *    - `membershipId` — restreindre à un membre précis ;
   *    - `roleId` — restreindre à un rôle précis ;
   *    - `status` (`active` | `revoked`) ;
   *    - `cursor` / `limit` (pagination keyset `granted_at DESC, id DESC`).
   *
   * @param ctx            Contexte plateforme (`organizationId: null`,
   *                       `membershipId: null`, `userId` valide).
   * @param organizationId UUID de l'organisation cible.
   * @param query          Filtres + pagination.
   * @returns              `{ items, nextCursor }`.
   *
   * @throws Error (via repo) si la requête SQL échoue (RLS, contrainte).
   *
   * @example
   *   ```typescript
   *   // Depuis PlatformOrganizationsController :
   *   return this.grants.listForPlatform(ctx, organizationId, query);
   *   ```
   */
  async listForPlatform(
    ctx: RequestContext,
    organizationId: string,
    query: ListAccessGrantsQuery,
  ): Promise<PlatformListAccessGrantsResponseDto> {
    const { rows, nextCursor } = await this.repo.listForPlatform(
      ctx,
      organizationId,
      query,
    );
    return {
      items: rows.map((row) => this.toPlatformResponse(row)),
      nextCursor,
    };
  }

  /**
   * Charge un grant d'accès par ID en contexte plateforme.
   *
   * ⚠️ **Contrôle cross-tenant en une requête** — le dépôt joint
   *    `access_grants` à `organization_memberships` et impose l’ID
   *    d’organisation dans le `WHERE`. Il renvoie aussi les références
   *    lisibles du membre, du rôle et des acteurs d’audit, sans lookup
   *    supplémentaire côté navigateur.
   *
   * @throws `NotFoundException` (404, `grants.not_found`).
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    organizationId: string,
    grantId: string,
  ): Promise<PlatformAccessGrantResponse> {
    const row = await this.repo.findForPlatform(ctx, organizationId, grantId);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Grant introuvable',
        status: 404,
        detail: 'Ce grant n’existe pas.',
        code: 'grants.not_found',
      });
    }
    return this.toPlatformResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par
   * `OrganizationGuard` avant d'atteindre le service. Son absence est
   * un bug de câblage (route sans `OrganizationGuard`) → 500.
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'AccessGrantsService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Mappe `AccessGrantsRow` → `AccessGrantResponse`.
   *
   * `validUntil`, `grantedAt`, `revokedAt` (Date | null) → ISO 8601
   * ou null. `periodFrom` / `periodTo` (déjà des strings `YYYY-MM-DD`
   * côté row) passent tel quel.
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

  private toPlatformResponse(
    row: PlatformAccessGrantRow,
  ): PlatformAccessGrantResponse {
    return {
      ...this.toResponse(row),
      membership: row.membership,
      role: row.role,
      grantedByUser: row.grantedByUser,
      revokedByUser: row.revokedByUser,
    };
  }
}

/**
 * Rôle : Règles métier de `organization_identifiers` — lecture paginée,
 * création, mise à jour, vérification, désactivation. Délègue au repo.
 *
 * ⚠️ **Contraintes DB anticipées** :
 *    - `(organization_authority_id, scheme_code)` unique → 23505 → 409 Conflict.
 *    - identifiant primaire unique par organisation → 23505 → 409 Conflict.
 *    Le service **n'anticipe PAS** ces conflits par un pré-check (race
 *    condition possible) — le filtre global `ProblemDetailsFilter`
 *    mappe SQLSTATE 23505 → 409 avec un message clair.
 *
 * ⚠️ **`verified` exige `source`** : si `result='verified'`, `source`
 *    doit être non-null (CHECK `organization_identifiers_verified_trace`).
 *    Le service fait un **fail-fast 400** avant l'UPDATE pour un
 *    message explicite.
 *
 * ⚠️ **Soft-delete uniquement** — `deactivate()` met `active=FALSE`
 *    (jamais de DELETE). L'historique reste consultable pour les audits.
 *
 * Dépend de :
 *   - `./identifiers.repository.ts`
 *   - `./identifiers.dto.ts`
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
  CreateIdentifierDto,
  IdentifierResponse,
  ListIdentifiersQuery,
  ListIdentifiersResponseDto,
  UpdateIdentifierDto,
  VerifyIdentifierDto,
} from './identifiers.dto';
import type {
  PlatformListOrganizationIdentifiersQuery,
  PlatformListIdentifiersResponseDto,
  PlatformIdentifierResponse,
} from '../platform.dto';
import {
  OrganizationIdentifiersRepository,
  type OrganizationIdentifiersRow,
} from './identifiers.repository';

@Injectable()
export class OrganizationIdentifiersService {
  private readonly logger = new Logger(OrganizationIdentifiersService.name);

  constructor(private readonly repo: OrganizationIdentifiersRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des identifiants de l'organisation courante.
   * `activeOnly=true` par défaut (masque les identifiants désactivés par
   * clôture).
   */
  async list(
    ctx: RequestContext,
    query: ListIdentifiersQuery,
  ): Promise<ListIdentifiersResponseDto> {
    const orgId = this.requireOrgId(ctx);
    const { rows, nextCursor } = await this.repo.findByOrganization(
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
   * Charge un identifiant officiel par ID en contexte org-scoped.
   *
   * @throws `InternalServerErrorException` (500) si `organizationId` absent.
   * @throws `NotFoundException` (404, `identifiers.not_found`).
   */
  async findById(
    ctx: RequestContext,
    identifierId: string,
  ): Promise<IdentifierResponse> {
    const orgId = this.requireOrgId(ctx);
    const row = await this.repo.findById(ctx, identifierId);
    if (!row || row.organizationId !== orgId) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Identifiant introuvable',
        status: 404,
        detail:
          'Cet identifiant n’existe pas ou n’appartient pas à cette organisation.',
        code: 'identifiers.not_found',
      });
    }
    return this.toResponse(row);
  }

  /**
   * Liste les identifiants de toutes les organisations pour l'audit
   * plateforme, y compris les identifiants historiques par défaut.
   *
   * @param ctx Contexte plateforme validé par les guards et la permission.
   * @param query Filtres transversaux et pagination.
   * @returns Une page d'identifiants exposés sous forme de DTO.
   */
  async listForPlatform(
    ctx: RequestContext,
    organizationId: string,
    query: PlatformListOrganizationIdentifiersQuery,
  ): Promise<PlatformListIdentifiersResponseDto> {
    const { rows, nextCursor } = await this.repo.listForPlatform(
      ctx,
      organizationId,
      query,
    );
    return {
      items: rows.map(({ organizationName, ...row }) => ({
        ...this.toResponse(row),
        organizationName,
      })),
      nextCursor,
    };
  }

  /**
   * Charge un identifiant officiel par ID en contexte plateforme.
   *
   * @throws `NotFoundException` (404, `identifiers.not_found`).
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    organizationId: string,
    identifierId: string,
  ): Promise<PlatformIdentifierResponse> {
    const row = await this.repo.findByIdForPlatform(ctx, identifierId);
    if (!row || row.organizationId !== organizationId) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Identifiant introuvable',
        status: 404,
        detail:
          'Cet identifiant n’existe pas ou n’appartient pas à cette organisation.',
        code: 'identifiers.not_found',
      });
    }
    const { organizationName, ...identifier } = row;
    return { ...this.toResponse(identifier), organizationName };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un identifiant pour l'organisation courante.
   *
   * @throws ConflictException (409) si `(org, schemeCode)` existe déjà
   *         ou si `isPrimary=true` et qu'un autre identifiant est déjà
   *         primaire (SQLSTATE 23505 mappé par le filtre global)
   */
  async create(
    ctx: RequestContext,
    dto: CreateIdentifierDto,
  ): Promise<IdentifierResponse> {
    const orgId = this.requireOrgId(ctx);
    const row = await this.repo.create(ctx, orgId, dto);
    this.logger.log(
      `Identifiant créé (id=${row.id}, scheme=${dto.schemeCode}, org=${orgId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour un identifiant (patch partiel).
   *
   * @throws NotFoundException (404) si introuvable ou inactif
   * @throws ConflictException (409) si `isPrimary=true` et qu'un autre
   *         identifiant est déjà primaire (23505)
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateIdentifierDto,
  ): Promise<IdentifierResponse> {
    this.requireOrgId(ctx);
    const row = await this.repo.update(ctx, id, dto);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Enregistre le résultat d'une vérification (revue manuelle ou
   * intégration API).
   *
   * ⚠️ Si `result='verified'`, `source` est obligatoire (CHECK DB).
   *    Fail-fast 400 pour message clair.
   *
   * @throws NotFoundException (404) si introuvable ou inactif
   * @throws BadRequestException (400) si `result='verified'` sans `source`
   */
  async setVerified(
    ctx: RequestContext,
    id: string,
    dto: VerifyIdentifierDto,
  ): Promise<IdentifierResponse> {
    this.requireOrgId(ctx);

    if (dto.result === 'verified' && !dto.source) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Source requise pour vérification',
        status: 400,
        detail:
          'Le champ `source` est obligatoire quand `result = verified` ' +
          '(CHECK DB organization_identifiers_verified_trace).',
        code: 'identifiers.source_required_for_verified',
      });
    }

    const row = await this.repo.setVerified(
      ctx,
      id,
      dto.result,
      dto.source ?? null,
    );
    if (!row) throw this.notFound();
    this.logger.log(
      `Identifiant vérifié (id=${id}, result=${dto.result}, source=${dto.source ?? 'null'})`,
    );
    return this.toResponse(row);
  }

  /**
   * Désactive un identifiant (soft-delete — `active=FALSE`,
   * `is_primary=FALSE`). Le trigger `organizations_close_identifiers`
   * fait de même automatiquement à la clôture de l'organisation.
   *
   * @throws NotFoundException (404) si introuvable ou déjà inactif
   */
  async deactivate(
    ctx: RequestContext,
    id: string,
  ): Promise<IdentifierResponse> {
    this.requireOrgId(ctx);
    const row = await this.repo.deactivate(ctx, id);
    if (!row) throw this.notFound('déjà inactif ou introuvable');
    this.logger.log(`Identifiant désactivé (id=${id})`);
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'OrganizationIdentifiersService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  private notFound(reason = 'introuvable'): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Identifiant introuvable',
      status: 404,
      detail: `Aucun identifiant ne correspond à cet ID (${reason}).`,
      code: 'identifiers.not_found',
    });
  }

  private toResponse(row: OrganizationIdentifiersRow): IdentifierResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      schemeCode: row.schemeCode,
      value: row.value,
      verificationResult: row.verificationResult,
      verificationSource: row.verificationSource,
      verifiedAt: row.verifiedAt?.toISOString() ?? null,
      isPrimary: row.isPrimary,
      active: row.active,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

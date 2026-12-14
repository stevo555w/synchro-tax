/**
 * Rôle : CRUD admin de `invitations` (list, find, update, revoke). Les
 * flux PUBLICS (`preview`, `accept`) sont orchestrés par
 * `PreviewInvitationUseCase` et `AcceptInvitationUseCase` — ce service
 * ne les expose pas.
 *
 * ⚠️ **Idempotence de la révocation** : une invitation déjà consommée
 *    (acceptée, révoquée, expirée) retourne 404 (même traitement que
 *    « introuvable » — ne pas révéler l'état à un attaquant).
 *
 * ⚠️ **Le jeton brut n'est jamais exposé ici** — seul
 *    `InviteMemberUseCase` le retourne en clair, une fois, à la
 *    création (`CreateInvitationResponse.token`).
 *
 * ⚠️ **Statut calculé** (`pending / accepted / revoked / expired`) :
 *    jamais stocké en base, dérivé du triplet `(accepted_at,
 *    revoked_at, expires_at)`. Le filtre `status` du `list` applique
 *    la clause SQL correspondante.
 *
 * Dépend de :
 *   - `./invitations.repository.ts`
 *   - `./invitations.dto.ts`
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  InvitationResponse,
  ListInvitationsQuery,
  ListInvitationsResponseDto,
  UpdateInvitationsDto,
} from './invitations.dto';
import type {
  PlatformListOrganizationInvitationsQuery,
  PlatformListInvitationsResponseDto,
  PlatformInvitationResponse,
} from '../platform.dto';
import {
  InvitationsRepository,
  type InvitationsRow,
  type PlatformInvitationsRow,
} from './invitations.repository';

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(private readonly repo: InvitationsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une invitation par ID (RLS normale — org-scoped).
   *
   * @throws NotFoundException (404) si introuvable ou hors périmètre org
   */
  async findById(ctx: RequestContext, id: string): Promise<InvitationResponse> {
    this.requireOrgId(ctx);
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée des invitations de l'organisation courante.
   * Filtrable par `kind` et par statut calculé.
   */
  async list(
    ctx: RequestContext,
    query: ListInvitationsQuery,
  ): Promise<ListInvitationsResponseDto> {
    const orgId = this.requireOrgId(ctx);
    const { rows, nextCursor } = await this.repo.list(ctx, orgId, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste les invitations de toutes les organisations pour l'audit
   * plateforme. Les hashes de jetons ne figurent pas dans les rows.
   *
   * @param ctx Contexte plateforme validé par les guards et la permission.
   * @param query Filtres transversaux et pagination.
   * @returns Une page d'invitations exposées sous forme de DTO.
   */
  async listForPlatform(
    ctx: RequestContext,
    organizationId: string,
    query: PlatformListOrganizationInvitationsQuery,
  ): Promise<PlatformListInvitationsResponseDto> {
    const { rows, nextCursor } = await this.repo.listForPlatform(
      ctx,
      organizationId,
      query,
    );
    return {
      items: rows.map(({ organizationName, status, ...row }) => ({
        ...this.toResponse(row),
        organizationName,
        status,
      })),
      nextCursor,
    };
  }

  /**
   * Charge une invitation par ID en contexte plateforme.
   *
   * ⚠️ **Réutilise** la logique du `findById` org-scoped existant. La
   *    seule différence est l'absence de `ctx.organizationId` (contexte
   *    plateforme). Le filtre `row.organizationId === organizationId`
   *    reproduit le contrôle de scope.
   *
   * @throws `NotFoundException` (404, `invitations.not_found`).
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    organizationId: string,
    invitationId: string,
  ): Promise<PlatformInvitationResponse> {
    const row = await this.repo.findByIdForPlatform(ctx, invitationId);
    if (!row || row.organizationId !== organizationId) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Invitation introuvable',
        status: 404,
        detail:
          'Cette invitation n’existe pas ou n’appartient pas à cette organisation.',
        code: 'invitations.not_found',
      });
    }
    const { organizationName, status, ...invitation } = row;
    return { ...this.toResponse(invitation), organizationName, status };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour la période / le TTL d'une invitation encore actionnable.
   * Le `kind`, les contacts et le rôle sont **immuables** — pour les
   * changer, révoquer + recréer.
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ConflictException (409) si l'invitation est déjà consommée
   *         (acceptée, révoquée ou expirée)
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateInvitationsDto,
  ): Promise<InvitationResponse> {
    this.requireOrgId(ctx);

    const existing = await this.repo.findById(ctx, id);
    if (!existing) throw this.notFound();
    this.assertPending(existing);

    const expiresAt =
      dto.expiresInSeconds !== undefined
        ? new Date(Date.now() + dto.expiresInSeconds * 1000)
        : undefined;

    const row = await this.repo.updatePeriod(ctx, id, {
      periodFrom: dto.periodFrom ?? undefined,
      periodTo: dto.periodTo ?? undefined,
      expiresAt,
    });
    if (!row) throw this.notFound('modifiée entre-temps');
    this.logger.log(
      `Invitation mise à jour (id=${id}, org=${ctx.organizationId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Révoque une invitation encore actionnable (soft-revoke).
   *
   * Idempotent : une invitation déjà consommée retourne 404 (même
   * traitement que « introuvable » — ne pas révéler l'état).
   *
   * @throws NotFoundException (404) si introuvable ou déjà consommée
   */
  async revoke(ctx: RequestContext, id: string): Promise<InvitationResponse> {
    this.requireOrgId(ctx);
    const row = await this.repo.revoke(ctx, id);
    if (!row) throw this.notFound('déjà consommée ou introuvable');
    this.logger.log(
      `Invitation révoquée (id=${id}, org=${ctx.organizationId})`,
    );
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'InvitationsService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  private assertPending(row: InvitationsRow): void {
    if (row.acceptedAt !== null) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Invitation déjà acceptée',
        status: 409,
        detail: 'Cette invitation a déjà été acceptée — elle est immuable.',
        code: 'invitations.already_accepted',
      });
    }
    if (row.revokedAt !== null) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Invitation révoquée',
        status: 409,
        detail: 'Cette invitation a été révoquée — elle est immuable.',
        code: 'invitations.revoked',
      });
    }
    if (row.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Invitation expirée',
        status: 409,
        detail:
          'Cette invitation est expirée — elle ne peut plus être modifiée.',
        code: 'invitations.expired',
      });
    }
  }

  private notFound(reason = 'introuvable'): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Invitation introuvable',
      status: 404,
      detail: `Aucune invitation ne correspond à cet ID (${reason}).`,
      code: 'invitations.not_found',
    });
  }

  private toResponse(
    row: Omit<InvitationsRow, 'tokenHash'>,
  ): InvitationResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      invitationKind: row.invitationKind,
      inviteeEmail: row.inviteeEmail,
      inviteePhone: row.inviteePhone,
      roleId: row.roleId,
      roleCode: row.roleCode,
      periodFrom: row.periodFrom,
      periodTo: row.periodTo,
      invitedBy: row.invitedBy,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
      acceptedBy: row.acceptedBy,
      revokedAt: row.revokedAt?.toISOString() ?? null,
    };
  }
}

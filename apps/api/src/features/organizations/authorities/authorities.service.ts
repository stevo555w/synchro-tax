/**
 * Règles applicatives des rattachements administratifs d'une organisation.
 *
 * Le service dérive toujours le tenant et l'acteur du contexte authentifié,
 * protège les consultations org-scoped par propriétaire, expose des
 * lectures plateforme explicitement autorisées et mappe les contraintes
 * de périodes en erreurs stables. La radiation est logique pour conserver
 * les identifiants et affectations de régime associés.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateOrganizationAuthorityDto,
  ListOrganizationAuthoritiesQuery,
  ListOrganizationAuthoritiesResponse,
  OrganizationAuthorityResponse,
  UpdateOrganizationAuthorityDto,
} from './authorities.dto';
import {
  OrganizationAuthoritiesRepository,
  OrganizationAuthorityStateError,
  type OrganizationAuthorityRow,
} from './authorities.repository';

/** Détecte un SQLSTATE connu sans interpréter le message du pilote. */
function hasSqlState(error: unknown, sqlState: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === sqlState
  );
}

/** Service de gestion tenant et de lecture auditée plateforme. */
@Injectable()
export class OrganizationAuthoritiesService {
  private readonly logger = new Logger(OrganizationAuthoritiesService.name);

  /**
   * @param repository Dépôt SQL transactionnel avec politiques RLS.
   */
  constructor(private readonly repository: OrganizationAuthoritiesRepository) {}

  /**
   * Liste les rattachements présents et historiques du tenant courant.
   *
   * @param ctx Contexte posé par les guards globaux.
   * @returns Liste des rattachements enrichis de leurs enfants.
   */
  async list(
    ctx: RequestContext,
    query: ListOrganizationAuthoritiesQuery,
  ): Promise<ListOrganizationAuthoritiesResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const page = await this.repository.listPaginated(
      ctx,
      organizationId,
      query,
    );
    return {
      items: page.rows.map((row) => this.toResponse(row)),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Liste les rattachements d'une organisation pour l'audit plateforme.
   *
   * @param ctx Contexte plateforme autorisé par `platform.manage_users`.
   * @param organizationId UUID de l'organisation cible.
   * @returns Rattachements actifs et historiques, avec les données liées.
   */
  async listForPlatform(
    ctx: RequestContext,
    organizationId: string,
    query: ListOrganizationAuthoritiesQuery,
  ): Promise<ListOrganizationAuthoritiesResponse> {
    const page = await this.repository.listPaginated(
      ctx,
      organizationId,
      query,
    );
    return {
      items: page.rows.map((row) => this.toResponse(row)),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Consulte un rattachement uniquement dans le tenant courant.
   *
   * @param ctx Contexte posé par les guards globaux.
   * @param id UUID de la ligne `organization_authorities`.
   * @returns Fiche complète avec identifiants et affectations historiques.
   * @throws NotFoundException si l'identifiant est absent ou hors tenant.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<OrganizationAuthorityResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const row = await this.repository.findById(ctx, organizationId, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Consulte un rattachement pour l'audit plateforme, en vérifiant son
   * appartenance à l'organisation du chemin.
   *
   * @param ctx Contexte plateforme autorisé par `platform.manage_users`.
   * @param organizationId UUID de l'organisation cible.
   * @param id UUID du rattachement administratif.
   * @returns Fiche complète avec centre, identifiants et historique fiscal.
   * @throws NotFoundException si le rattachement est absent ou appartient
   * à une autre organisation.
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    organizationId: string,
    id: string,
  ): Promise<OrganizationAuthorityResponse> {
    const row = await this.repository.findById(ctx, organizationId, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Crée un rattachement administratif et ses enfants atomiquement.
   *
   * @param ctx Contexte posé par les guards globaux.
   * @param input Administration, centre, identifiants et régimes validés.
   * @returns Fiche créée après validation des contraintes de référence.
   * @throws ConflictException pour une administration déjà liée ou une
   * période de régime qui chevauche le même régime sur le même rattachement.
   * @throws InternalServerErrorException si la session manque un acteur.
   */
  async create(
    ctx: RequestContext,
    input: CreateOrganizationAuthorityDto,
  ): Promise<OrganizationAuthorityResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'OrganizationAuthoritiesService : userId absent; vérifier SessionGuard.',
      );
    }

    try {
      const row = await this.repository.create(
        ctx,
        organizationId,
        ctx.userId,
        input,
      );
      this.logger.log(
        `Rattachement administratif créé (id=${row.id}, org=${organizationId})`,
      );
      return this.toResponse(row);
    } catch (error) {
      if (hasSqlState(error, '23P01')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/organization-authority-regime-overlap',
          title: 'Périodes de régime chevauchantes',
          status: 409,
          detail:
            'Une affectation du même régime existe déjà pendant tout ou partie de cette période pour cette administration.',
          code: 'organization_authorities.regime_overlap',
        });
      }
      throw error;
    }
  }

  /**
   * Modifie le centre, le statut, la date d'affiliation ou la priorité.
   *
   * @param ctx Contexte posé par les guards globaux.
   * @param id UUID du rattachement à modifier.
   * @param input Patch validé; l'administration de référence est immuable.
   * @returns Fiche mise à jour.
   * @throws NotFoundException si absente ou hors tenant.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateOrganizationAuthorityDto,
  ): Promise<OrganizationAuthorityResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    let row: OrganizationAuthorityRow | null;
    try {
      row = await this.repository.update(ctx, organizationId, id, input);
    } catch (error) {
      if (error instanceof OrganizationAuthorityStateError) {
        throw new BadRequestException({
          type: 'https://guc.cm/errors/invalid-organization-authority-state',
          title: 'État de rattachement invalide',
          status: 400,
          detail: 'Seul un rattachement actif peut être principal.',
          code: 'organization_authorities.invalid_primary_state',
        });
      }
      throw error;
    }
    if (!row) throw this.notFound();
    this.logger.log(
      `Rattachement administratif modifié (id=${id}, org=${organizationId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Radie logiquement un rattachement sans effacer son historique.
   *
   * @param ctx Contexte posé par les guards globaux.
   * @param id UUID du rattachement à radier.
   * @returns Fiche conservée avec `status=deregistered`.
   * @throws NotFoundException si absente ou hors tenant.
   */
  async deregister(
    ctx: RequestContext,
    id: string,
  ): Promise<OrganizationAuthorityResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const row = await this.repository.update(ctx, organizationId, id, {
      status: 'deregistered',
    });
    if (!row) throw this.notFound();
    this.logger.log(
      `Rattachement administratif radié (id=${id}, org=${organizationId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Exige l'organisation résolue par `OrganizationGuard`.
   *
   * @param ctx Contexte de requête issu des guards.
   * @returns UUID de l'organisation active.
   * @throws InternalServerErrorException si le guard n'a pas posé le tenant.
   */
  private requireOrganizationId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'OrganizationAuthoritiesService : organizationId absent; vérifier OrganizationGuard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Convertit les timestamps SQL de tête et conserve les agrégats JSON typés.
   *
   * @param row Projection SQL du dépôt.
   * @returns Objet sérialisable conforme au contrat OpenAPI.
   */
  private toResponse(
    row: OrganizationAuthorityRow,
  ): OrganizationAuthorityResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      authority: row.authority,
      centre: row.centre,
      isPrimary: row.isPrimary,
      status: row.status,
      registeredAt: row.registeredAt,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      identifiers: row.identifiers,
      regimeAssignments: row.regimeAssignments,
    };
  }

  /**
   * Construit l'erreur uniforme d'une ressource absente/hors tenant.
   *
   * @returns Réponse 404 sans divulgation de l'existence dans un autre tenant.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/organization-authority-not-found',
      title: 'Rattachement administratif introuvable',
      status: 404,
      detail:
        'Ce rattachement est absent ou n’appartient pas à cette organisation.',
      code: 'organization_authorities.not_found',
    });
  }
}

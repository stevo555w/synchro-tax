/**
 * Service applicatif des affectations de régime d'une organisation.
 *
 * Une affectation est une déclaration historique datée; elle n'a pas de
 * workflow propre et n'appelle aucun service externe. Ce service tire le
 * tenant et l'acteur de `RequestContext`, délègue la persistance au dépôt,
 * mappe les données vers le contrat HTTP et transforme les conflits de
 * contraintes en erreurs métier stables. Il ne fait pas confiance au client
 * pour l'organisation, l'acteur ou la source de l'affectation.
 *
 * Dépend de :
 *   - `./regime-assignments.repository.ts` pour les requêtes et la contrainte
 *     atomique d'absence de chevauchement ;
 *   - `./regime-assignments.dto.ts` pour les entrées validées et réponses ;
 *   - `RequestContext` pour établir le tenant et l'utilisateur responsables.
 *
 * Ressources DB touchées indirectement :
 * `organization_regime_assignments`, `organization_authorities`,
 * `organizations`, `tax_regimes`.
 *
 * Migrations d'origine : `0005_tax_reference`,
 * `0048_tax_regime_catalog_and_assignments`.
 */
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateOrganizationRegimeAssignmentDto,
  ListOrganizationRegimeAssignmentsQuery,
  ListOrganizationRegimeAssignmentsResponse,
  OrganizationRegimeAssignmentResponse,
} from './regime-assignments.dto';
import {
  OrganizationRegimeAssignmentsRepository,
  type OrganizationRegimeAssignmentsRow,
} from './regime-assignments.repository';

/** Détecte un SQLSTATE connu sans diffuser le message PostgreSQL. */
function hasSqlState(error: unknown, sqlState: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === sqlState
  );
}

/** Coordonne les lectures et la création des déclarations de régime. */
@Injectable()
export class OrganizationRegimeAssignmentsService {
  /**
   * @param repository Adaptateur SQL org-scoped de l'historique.
   */
  constructor(
    private readonly repository: OrganizationRegimeAssignmentsRepository,
  ) {}

  /**
   * Charge une affectation uniquement dans l'organisation active.
   *
   * @param ctx Contexte de requête construit par les gardes globaux.
   * @param id UUID d'affectation demandé.
   * @returns La représentation complète de l'affectation.
   * @throws InternalServerErrorException si le contexte organisationnel est
   * absent.
   * @throws NotFoundException si elle est absente ou appartient à un autre
   * tenant.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<OrganizationRegimeAssignmentResponse> {
    const organizationId = this.requireOrganizationContext(ctx);
    const row = await this.repository.findById(ctx, organizationId, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste l'historique d'affectations de l'organisation active.
   *
   * @param ctx Contexte authentifié et limité au tenant par les gardes.
   * @param query Pagination, recherche facultative et date d'effet éventuelle.
   * @returns Une page et le curseur opaque de continuation éventuel.
   * @throws InternalServerErrorException si le contexte organisationnel est
   * absent.
   */
  async list(
    ctx: RequestContext,
    query: ListOrganizationRegimeAssignmentsQuery,
  ): Promise<ListOrganizationRegimeAssignmentsResponse> {
    const organizationId = this.requireOrganizationContext(ctx);
    const result = await this.repository.list(ctx, organizationId, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Enregistre le rattachement déclaré d'une organisation à un régime.
   *
   * L'utilisateur est extrait de la session et la source est fixée à
   * `declared_by_user`. La période ne peut chevaucher aucune affectation
   * existante de l'organisation; cette règle est garantie de façon atomique
   * par la contrainte d'exclusion PostgreSQL.
   *
   * @param ctx Contexte authentifié de l'utilisateur et du tenant actif.
   * @param input Régime et période validés.
   * @returns L'affectation déclarée nouvellement enregistrée.
   * @throws NotFoundException si le régime est absent, inactif ou ne
   * s'applique pas au pays de l'organisation.
   * @throws ConflictException si une affectation existante couvre déjà tout
   * ou partie de la période.
   * @throws InternalServerErrorException si un guard requis n'a pas posé
   * l'identité utilisateur ou organisation.
   */
  async create(
    ctx: RequestContext,
    input: CreateOrganizationRegimeAssignmentDto,
  ): Promise<OrganizationRegimeAssignmentResponse> {
    const organizationId = this.requireOrganizationContext(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'OrganizationRegimeAssignmentsService : userId absent; vérifier SessionGuard.',
      );
    }

    try {
      const row = await this.repository.create(
        ctx,
        organizationId,
        ctx.userId,
        input,
      );
      if (!row) throw this.regimeNotApplicable();
      return this.toResponse(row);
    } catch (error) {
      if (hasSqlState(error, '23P01')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-regime-assignment-overlap',
          title: 'Périodes de régime chevauchantes',
          status: 409,
          detail:
            'Une affectation de régime existe déjà pendant tout ou partie de cette période.',
          code: 'tax_regime_assignments.overlap',
        });
      }
      if (hasSqlState(error, '23514')) {
        throw this.regimeNoLongerAssignable();
      }
      throw error;
    }
  }

  /**
   * Exige l'identifiant du tenant posé par les gardes à partir de la session.
   *
   * Aucun identifiant d'organisation ne provient du chemin ou du body HTTP.
   * L'absence de contexte est une défaillance de configuration d'accès; un
   * UUID d'affectation étranger, lui, reste masqué par le dépôt comme une 404.
   *
   * @param ctx Contexte de requête construit par les gardes.
   * @returns UUID de l'organisation active.
   * @throws InternalServerErrorException si le contexte organisationnel est
   * absent.
   */
  private requireOrganizationContext(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'OrganizationRegimeAssignmentsService : organizationId absent; vérifier OrganizationGuard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Convertit une ligne SQL en DTO JSON et regroupe le régime référencé.
   *
   * @param row Projection issue du dépôt.
   * @returns Réponse sérialisable de l'API.
   */
  private toResponse(
    row: OrganizationRegimeAssignmentsRow,
  ): OrganizationRegimeAssignmentResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      regime: {
        id: row.regimeId,
        code: row.regimeCode,
        label: row.regimeLabel,
        countryCode: row.regimeCountryCode,
      },
      validDuring: row.validDuring,
      source: row.source,
      assignedBy: row.assignedBy,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /**
   * Construit l'erreur 404 d'une affectation absente ou hors tenant.
   *
   * @returns Erreur stable sans divulgation de données d'autres tenants.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-regime-assignment-not-found',
      title: 'Affectation de régime introuvable',
      status: 404,
      detail:
        'Cette affectation est absente ou n’appartient pas à cette organisation.',
      code: 'tax_regime_assignments.not_found',
    });
  }

  /**
   * Construit une erreur uniforme pour un régime non sélectionnable.
   *
   * @returns Erreur 404 ne révélant pas les régimes d'un autre pays.
   */
  private regimeNotApplicable(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-regime-not-available',
      title: 'Régime non disponible',
      status: 404,
      detail:
        'Le régime est absent, inactif ou ne s’applique pas au pays de cette organisation.',
      code: 'tax_regimes.not_available',
    });
  }

  /**
   * Construit un conflit stable en cas d'invalidation concurrente du régime.
   *
   * @returns Erreur HTTP 409; les détails PostgreSQL restent internes.
   */
  private regimeNoLongerAssignable(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/tax-regime-no-longer-assignable',
      title: 'Régime non affectable',
      status: 409,
      detail:
        'Le régime a été désactivé ou sa portée ne correspond plus à l’organisation.',
      code: 'tax_regimes.not_assignable',
    });
  }
}

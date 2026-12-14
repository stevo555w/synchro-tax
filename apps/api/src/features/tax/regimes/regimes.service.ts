/**
 * Service applicatif du référentiel des régimes fiscaux.
 *
 * Le service convertit les lignes du dépôt en contrats HTTP et traduit les
 * rares violations métier de contraintes en erreurs stables. Il ne valide
 * aucune règle fiscale et n'appelle pas `tax-engine` : le régime est une
 * référence descriptive, tandis que les calculs et leur validation
 * appartiennent aux règles fiscales versionnées.
 *
 * Dépend de :
 *   - `./regimes.repository.ts` pour les lectures et écritures SQL ;
 *   - `./regimes.dto.ts` pour les données validées et les contrats de sortie ;
 *   - `RequestContext` pour l'identité de session et le tenant actif. Les
 *     opérations organisationnelles en dérivent exclusivement leur
 *     `organizationId`; aucune valeur de tenant HTTP n'est acceptée.
 *
 * Ressources DB touchées indirectement : `tax_regimes`, `organizations`,
 * `countries`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0013_cemac_multicountry`,
 * `0048_tax_regime_catalog_and_assignments`.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateTaxRegimeDto,
  ListOrganizationTaxRegimesQuery,
  ListTaxRegimeOptionsQuery,
  ListTaxRegimesQuery,
  ListTaxRegimesResponseDto,
  TaxRegimeResponse,
  UpdateTaxRegimeDto,
} from './regimes.dto';
import { TaxRegimesRepository, type TaxRegimesRow } from './regimes.repository';

/** Détecte un SQLSTATE connu sans exposer de détails du pilote PostgreSQL. */
function hasSqlState(error: unknown, sqlState: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === sqlState
  );
}

/** Application des lectures et mutations du référentiel des régimes. */
@Injectable()
export class TaxRegimesService {
  /**
   * @param repository Adaptateur SQL du catalogue et des lectures tenant.
   */
  constructor(private readonly repository: TaxRegimesRepository) {}

  /**
   * Charge une entrée de catalogue, y compris si elle est inactive.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du régime.
   * @returns La représentation API complète du régime.
   * @throws NotFoundException si le régime est absent.
   */
  async findById(ctx: RequestContext, id: string): Promise<TaxRegimeResponse> {
    const row = await this.repository.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste et filtre les régimes destinés à l'administration plateforme.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres et paramètres de pagination validés.
   * @returns Page de régimes et curseur de continuation éventuel.
   */
  async list(
    ctx: RequestContext,
    query: ListTaxRegimesQuery,
  ): Promise<ListTaxRegimesResponseDto> {
    const result = await this.repository.list(ctx, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Liste les régimes actifs sélectionnables selon le pays de l'organisation
   * portée par la session.
   *
   * Le pays est résolu en base à partir de l'organisation courante; il ne
   * peut pas être choisi ou falsifié dans la requête.
   *
   * @param ctx Contexte authentifié auquel les gardes ont associé
   * l'organisation active.
   * @param query Recherche textuelle et pagination validées par Zod.
   * @returns Régimes globaux et nationaux applicables, actifs uniquement.
   * @throws InternalServerErrorException si OrganizationGuard n'a pas fourni
   * l'identifiant du tenant dans le contexte.
   */
  async listForOrganization(
    ctx: RequestContext,
    query: ListOrganizationTaxRegimesQuery,
  ): Promise<ListTaxRegimesResponseDto> {
    const organizationId = this.requireOrganizationContext(ctx);
    const result = await this.repository.listForOrganization(
      ctx,
      organizationId,
      query,
    );
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Liste les régimes actifs compatibles avec une sélection de pays et
   * d'administration avant la création du tenant.
   *
   * @param ctx Contexte authentifié de la session, sans tenant requis.
   * @param query Pays, type d'administration, recherche et pagination.
   * @returns Une page des seules options compatibles.
   */
  async listOptions(
    ctx: RequestContext,
    query: ListTaxRegimeOptionsQuery,
  ): Promise<ListTaxRegimesResponseDto> {
    const result = await this.repository.listOptions(ctx, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Consulte un régime actif applicable au pays de l'organisation courante.
   *
   * @param ctx Contexte authentifié auquel les gardes ont associé
   * l'organisation active.
   * @param id UUID demandé.
   * @returns Métadonnées du régime applicable.
   * @throws NotFoundException si le régime est absent, inactif ou réservé à
   * un autre pays.
   * @throws InternalServerErrorException si OrganizationGuard manque.
   */
  async findByIdForOrganization(
    ctx: RequestContext,
    id: string,
  ): Promise<TaxRegimeResponse> {
    const organizationId = this.requireOrganizationContext(ctx);
    const row = await this.repository.findByIdForOrganization(
      ctx,
      organizationId,
      id,
    );
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Crée un régime descriptif dans le catalogue administré par la plateforme.
   *
   * La création n'est ni une publication de règles fiscales ni une
   * confirmation officielle d'assujettissement.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Champs de création validés.
   * @returns Le régime nouvellement créé.
   * @throws ConflictException si le code est déjà utilisé.
   * @throws BadRequestException si le code pays n'existe pas.
   */
  async create(
    ctx: RequestContext,
    input: CreateTaxRegimeDto,
  ): Promise<TaxRegimeResponse> {
    try {
      return this.toResponse(await this.repository.create(ctx, input));
    } catch (error) {
      if (hasSqlState(error, '23505')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-regime-code-conflict',
          title: 'Code de régime déjà utilisé',
          status: 409,
          detail: 'Un régime fiscal possède déjà ce code stable.',
          code: 'tax_regimes.code_conflict',
        });
      }
      if (hasSqlState(error, '23503')) {
        throw this.invalidCountryCode();
      }
      throw error;
    }
  }

  /**
   * Modifie le libellé, la description ou l'activation d'un régime.
   *
   * Le code et le pays sont l'identité stable de l'entrée et ne sont pas
   * modifiables. La désactivation conserve les affectations historiques.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du régime à modifier.
   * @param input Champs modifiables validés.
   * @returns La représentation actualisée.
   * @throws NotFoundException si le régime n'existe pas.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateTaxRegimeDto,
  ): Promise<TaxRegimeResponse> {
    const row = await this.repository.update(ctx, id, input);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Convertit les types SQL (dates) vers le contrat JSON ISO 8601.
   *
   * @param row Projection issue du dépôt.
   * @returns DTO sérialisable exposé par les contrôleurs.
   */
  private toResponse(row: TaxRegimesRow): TaxRegimeResponse {
    return {
      id: row.id,
      code: row.code,
      label: row.label,
      description: row.description,
      countryCode: row.countryCode,
      authorityKind: row.authorityKind,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * Exige l'identifiant du tenant établi par la session et les gardes.
   *
   * Les services de ce module ne reçoivent plus d'identifiant d'organisation
   * provenant du chemin ou du corps HTTP. Une absence de tenant indique une
   * erreur de configuration de garde ou de route, pas une entrée utilisateur
   * invalide.
   *
   * @param ctx Contexte construit par les gardes globaux.
   * @returns UUID de l'organisation active.
   * @throws InternalServerErrorException si le contexte organisationnel est
   * absent.
   */
  private requireOrganizationContext(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'TaxRegimesService : organizationId manquant. Vérifier OrganizationGuard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Construit une erreur 404 uniforme pour le référentiel.
   *
   * @returns Erreur HTTP sans divulgation de lignes SQL.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-regime-not-found',
      title: 'Régime fiscal introuvable',
      status: 404,
      detail: 'Le régime demandé est absent ou non accessible.',
      code: 'tax_regimes.not_found',
    });
  }

  /**
   * Construit une erreur de validation si le pays référencé n'existe pas.
   *
   * @returns Erreur HTTP 400 stable.
   */
  private invalidCountryCode() {
    return new BadRequestException({
      type: 'https://guc.cm/errors/tax-regime-country-invalid',
      title: 'Pays inconnu',
      status: 400,
      detail:
        'Le code pays doit référencer un pays enregistré dans le système.',
      code: 'tax_regimes.country_invalid',
    });
  }
}

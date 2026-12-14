/**
 * Service applicatif du catalogue global des types d'obligations fiscales.
 *
 * Cette ressource ne possède pas de workflow autonome : ses opérations de
 * catalogue délèguent directement au dépôt. La publication des règles et le
 * calcul fiscal relèvent des use cases dédiés aux jeux de règles et aux
 * calculs. L'accès plateforme est contrôlé par le rôle et la permission du
 * contrôleur, puis par la RLS; les lectures organisationnelles sont limitées
 * aux types actifs globaux ou applicables au pays du tenant.
 *
 * Dépend de :
 *   - `./obligation-types.repository.ts` pour la persistance SQL ;
 *   - `./obligation-types.dto.ts` pour les contrats validés et réponses ;
 *   - `RequestContext` pour le tenant et l'identité de l'opérateur.
 *
 * Ressources DB touchées indirectement :
 * `tax_obligation_types`, `tax_authorities`, `organizations`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0013_cemac_multicountry`,
 * `0047_tax_obligation_type_catalog`, `0049_update_obligations_type`.
 */
import {
  ConflictException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateTaxObligationTypeDto,
  ListOrganizationTaxObligationTypesQuery,
  ListTaxObligationTypesQuery,
  TaxObligationTypeResponse,
  UpdateTaxObligationTypeDto,
} from './obligation-types.dto';
import {
  TaxObligationTypesRepository,
  type TaxObligationTypesRow,
} from './obligation-types.repository';

/** Reconnaît une violation de clé étrangère PostgreSQL sans exposer son message. */
function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === '23503';
}

/**
 * Coordonne les lectures et mutations de catalogue, et transforme les lignes
 * SQL en DTO HTTP sans porter de logique de calcul fiscal.
 */
@Injectable()
export class TaxObligationTypesService {
  /**
   * @param repository Adaptateur SQL du catalogue et des lectures tenant.
   */
  constructor(private readonly repository: TaxObligationTypesRepository) {}

  /**
   * Charge une entrée du catalogue plateforme, active ou non.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du type d'obligation.
   * @returns Représentation HTTP complète de l'entrée.
   * @throws NotFoundException si le type n'existe pas.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<TaxObligationTypeResponse> {
    const row = await this.repository.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste le catalogue plateforme avec les filtres validés.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres et paramètres de pagination validés par Zod.
   * @returns Page de DTOs et curseur opaque éventuel; une liste vide est un
   * résultat valide.
   */
  async list(
    ctx: RequestContext,
    query: ListTaxObligationTypesQuery,
  ): Promise<{
    items: TaxObligationTypeResponse[];
    nextCursor: string | null;
  }> {
    const result = await this.repository.list(ctx, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Liste les types actifs disponibles dans le pays d'une organisation.
   *
   * L'organisation est exclusivement déterminée par le contexte authentifié;
   * aucune valeur fournie par le client n'est utilisée pour changer de tenant.
   *
   * @param ctx Contexte authentifié contenant l'organisation active.
   * @param query Recherche et paramètres de pagination validés.
   * @returns Types globaux et nationaux actifs applicables, avec le curseur
   * de continuation éventuel.
   * @throws InternalServerErrorException si aucun contexte organisationnel
   * n'a été posé par les gardes.
   */
  async listForOrganization(
    ctx: RequestContext,
    query: ListOrganizationTaxObligationTypesQuery,
  ): Promise<{
    items: TaxObligationTypeResponse[];
    nextCursor: string | null;
  }> {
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
   * Charge un type actif uniquement s'il s'applique à l'organisation.
   *
   * L'organisation est récupérée depuis le contexte authentifié et son pays
   * est résolu en base; l'appelant ne peut pas cibler un autre tenant.
   *
   * @param ctx Contexte authentifié contenant l'organisation active.
   * @param id UUID du type d'obligation.
   * @returns Représentation publique du type applicable.
   * @throws InternalServerErrorException si aucun contexte organisationnel
   * n'a été posé par les gardes.
   * @throws NotFoundException si le type est absent, inactif ou réservé à un
   * autre pays.
   */
  async findByIdForOrganization(
    ctx: RequestContext,
    id: string,
  ): Promise<TaxObligationTypeResponse> {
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
   * Crée une entrée dans le catalogue administré par la plateforme.
   *
   * La citation légale et l'URL de source sont des métadonnées documentaires;
   * leur présence ne vaut ni validation juridique ni publication d'un jeu de
   * règles.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Champs de création validés par Zod.
   * @returns Le type créé avec ses métadonnées d'administration.
   */
  async create(
    ctx: RequestContext,
    input: CreateTaxObligationTypeDto,
  ): Promise<TaxObligationTypeResponse> {
    const row = await this.repository.create(ctx, input);
    return this.toResponse(row);
  }

  /**
   * Modifie les métadonnées éditables sans changer le code stable.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du type à modifier.
   * @param input Champs partiels validés; le schéma exige au moins une
   * modification.
   * @returns Le type après modification.
   * @throws NotFoundException si le type n'existe pas.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateTaxObligationTypeDto,
  ): Promise<TaxObligationTypeResponse> {
    const row = await this.repository.update(ctx, id, input);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Supprime une entrée uniquement si aucune règle ou obligation historique
   * ne la référence.
   *
   * Pour une entrée déjà utilisée, l'intégrité référentielle interdit la
   * suppression; le validateur doit la désactiver pour préserver l'historique.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du type à supprimer.
   * @returns Une promesse résolue sans contenu après suppression.
   * @throws NotFoundException si le type n'existe pas.
   * @throws ConflictException si une règle ou une obligation historique le
   * référence.
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    try {
      if (!(await this.repository.delete(ctx, id))) throw this.notFound();
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-obligation-type-referenced',
          title: 'Type d’obligation encore référencé',
          status: 409,
          detail:
            'Ce type est utilisé par des règles ou des obligations historiques. Désactivez-le plutôt que de le supprimer.',
          code: 'tax_obligation_types.referenced',
        });
      }
      throw error;
    }
  }

  /**
   * Convertit une projection SQL vers la réponse HTTP stable.
   *
   * @param row Projection SQL exacte d'une entrée du catalogue.
   * @returns Réponse sérialisable, avec horodatages ISO et résumé
   * imbriqué de l'administration associée, lorsqu'elle existe.
   */
  private toResponse(row: TaxObligationTypesRow): TaxObligationTypeResponse {
    const authority =
      row.authorityId &&
      row.authorityCode &&
      row.authorityName &&
      row.authorityKind &&
      row.authorityCountryCode
        ? {
            id: row.authorityId,
            code: row.authorityCode,
            name: row.authorityName,
            kind: row.authorityKind,
            countryCode: row.authorityCountryCode,
            logoUrl: row.authorityLogoUrl,
            websiteUrl: row.authorityWebsiteUrl,
          }
        : null;
    return {
      id: row.id,
      code: row.code,
      label: row.label,
      description: row.description,
      frequency: row.frequency,
      countryCode: row.countryCode,
      authority,
      logoUrl: row.logoUrl,
      sourceReference: row.sourceReference,
      sourceUrl: row.sourceUrl,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * Extrait le tenant établi par la session après validation des gardes.
   *
   * Une route organisationnelle qui exige `tax.read` doit avoir un contexte
   * de tenant. Son absence indique une configuration de garde incorrecte,
   * et ne doit pas être interprétée comme une liste vide ou un 404 métier.
   *
   * @param ctx Contexte de requête enrichi par les gardes d'accès.
   * @returns UUID de l'organisation active.
   * @throws InternalServerErrorException si l'organisation manque.
   */
  private requireOrganizationContext(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException({
        type: 'https://guc.cm/errors/tax-obligation-types-organization-context-missing',
        title: 'Contexte organisationnel indisponible',
        status: 500,
        detail:
          'L’organisation active de la session est nécessaire à cette opération.',
        code: 'tax_obligation_types.organization_context_missing',
      });
    }

    return ctx.organizationId;
  }

  /**
   * Construit une erreur 404 stable sans révéler de données SQL ou de portée.
   *
   * @returns Exception HTTP 404 avec un code propre à cette ressource.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-obligation-type-not-found',
      title: 'Type d’obligation introuvable',
      status: 404,
      detail: 'Le type demandé est absent ou n’est pas accessible.',
      code: 'tax_obligation_types.not_found',
    });
  }
}

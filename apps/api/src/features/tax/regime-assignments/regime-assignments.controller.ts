/**
 * Rôle : contrôleur HTTP des déclarations et de l'historique des régimes de
 * l'organisation active, sous `/v1/tax/regime-assignments`. Le préfixe `v1`
 * est posé par `main.ts`.
 *
 * Routes :
 *   - `GET /v1/tax/regime-assignments` — historique paginé, avec filtres
 *     facultatifs de recherche et de date d'effet ;
 *   - `GET /v1/tax/regime-assignments/:id` — détail d'une affectation du
 *     tenant actif ;
 *   - `POST /v1/tax/regime-assignments` — déclaration d'un régime pour une
 *     période.
 *
 * ⚠️ **Portée organisationnelle sans `:organizationId`** — l'organisation
 *    active est issue de `RequestContext.organizationId`, établi à partir de
 *    la session et vérifié par les gardes globaux. Le client ne sélectionne
 *    pas le tenant par chemin, query ou body. Pour agir sur une autre
 *    organisation, il doit utiliser une session qui lui donne accès à celle-ci.
 *
 * ⚠️ **Permissions distinctes** — `GET` exige `tax.read`; `POST` exige la
 *    permission existante `organization.update`, car la déclaration modifie
 *    la configuration de l'organisation sans lancer de calcul. `tax.calculate`
 *    n'est pas utilisée. Aucune route n'est publique.
 *
 * ⚠️ **Provenance imposée par le serveur** — l'auteur vient de la session et
 *    la source créée est toujours `declared_by_user`. Le body n'accepte ni
 *    `organizationId`, ni `assignedBy`, ni `source`.
 *
 * ⚠️ **Historique immuable via cette API** — aucune route de modification ou
 *    de suppression n'est exposée. Les périodes suivent `[from, to)` et ne
 *    peuvent se chevaucher pour une organisation; les contraintes PostgreSQL
 *    appliquent ces invariants de façon atomique et sous RLS.
 *
 * ⚠️ **Idempotence** — `POST` requiert `Idempotency-Key`, vérifiée par
 *    l'intercepteur global.
 *
 * Dépend de :
 *   - `./regime-assignments.service.ts` pour l'application des commandes et
 *     le mapping des réponses ;
 *   - `./regime-assignments.dto.ts` et `ZodValidationPipe` pour les contrats
 *     OpenAPI et la validation runtime ;
 *   - `ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE` pour l'autorisation de
 *     déclaration, et `RequirePermission` pour les contrôles de permission ;
 *   - `@CurrentContext()` et les gardes globaux Session, Organization et
 *     Permissions pour le tenant et l'utilisateur actifs ;
 *   - l'intercepteur d'idempotence et les filtres HTTP communs.
 *
 * Ressources touchées indirectement : `organization_regime_assignments`,
 * `organization_authorities`, `organizations`, `tax_regimes` et
 * `audit_events`.
 *
 * Migrations d'origine :
 *   - `0005_tax_reference`
 *   - `0011_row_level_security`
 *   - `0048_tax_regime_catalog_and_assignments`
 */
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import {
  CreateOrganizationRegimeAssignmentRequest,
  CreateOrganizationRegimeAssignmentSchema,
  ListOrganizationRegimeAssignmentsQueryDto,
  ListOrganizationRegimeAssignmentsQuerySchema,
  ListOrganizationRegimeAssignmentsResponse,
  OrganizationRegimeAssignmentResponse,
  type CreateOrganizationRegimeAssignmentDto,
  type ListOrganizationRegimeAssignmentsQuery,
} from './regime-assignments.dto';
import { OrganizationRegimeAssignmentsService } from './regime-assignments.service';

/**
 * Contrôleur HTTP de l'historique des régimes et des déclarations utilisateur.
 *
 * L'organisation est toujours celle de la session active; les IDs
 * d'affectation restent des paramètres `/:id`, mais aucun ID de tenant n'est
 * accepté dans le chemin.
 */
@ApiTags('tax/regime-assignments')
@ApiCookieAuth('sessionCookie')
@Controller('tax/regime-assignments')
export class RegimeAssignmentsController {
  /**
   * @param service Service applicatif des affectations tenant.
   */
  constructor(private readonly service: OrganizationRegimeAssignmentsService) {}

  /**
   * Liste les affectations de l'organisation, les plus récemment créées en
   * premier.
   *
   * Le paramètre `effectiveOn`, lorsqu'il est fourni, conserve uniquement
   * l'affectation dont la période `[from, to)` contient cette date. Sans
   * filtre, la réponse inclut l'historique paginé complet.
   *
   * @param ctx Contexte authentifié contenant l'organisation active établie
   * par les gardes globaux.
   * @param query Filtres et pagination validés par Zod.
   * @returns Une page d'affectations et le curseur de continuation éventuel.
   * @throws Une réponse HTTP 400 si les filtres ou le curseur sont invalides.
   * @throws Une réponse HTTP 403 si la permission `tax.read` est absente.
   * @throws Une réponse HTTP 404 si l'organisation active n'est pas accessible.
   * @throws Une réponse HTTP 500 si le contexte organisationnel manque après
   * l'exécution des gardes.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Lister l’historique des régimes de l’organisation',
    description:
      'Retourne les affectations historiques du tenant, triées par date de ' +
      'création décroissante. `effectiveOn` filtre sur la période de ' +
      'validité `[from, to)`; `q` recherche le code et le libellé du régime.',
  })
  @ApiQuery({ type: ListOrganizationRegimeAssignmentsQueryDto })
  @ApiResponse({
    status: 200,
    type: ListOrganizationRegimeAssignmentsResponse,
  })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({
    status: 404,
    description:
      'Organisation active inconnue ou hors du périmètre utilisateur.',
  })
  @ApiResponse({
    status: 500,
    description: 'Contexte organisationnel absent malgré les gardes.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListOrganizationRegimeAssignmentsQuerySchema))
    query: ListOrganizationRegimeAssignmentsQuery,
  ): Promise<ListOrganizationRegimeAssignmentsResponse> {
    return this.service.list(ctx, query);
  }

  /**
   * Consulte une affectation uniquement si elle appartient à l'organisation
   * active portée par le contexte authentifié.
   *
   * @param ctx Contexte authentifié contenant l'organisation active établie
   * par les gardes globaux.
   * @param id UUID de l'affectation.
   * @returns Métadonnées de l'affectation et résumé du régime référencé.
   * @throws Une réponse HTTP 400 si l'UUID est invalide.
   * @throws Une réponse HTTP 403 si la permission `tax.read` est absente.
   * @throws Une réponse HTTP 404 si l'affectation est absente ou hors tenant.
   * @throws Une réponse HTTP 500 si le contexte organisationnel manque après
   * l'exécution des gardes.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Consulter une affectation de régime',
    description:
      'Retourne une affectation de l’organisation, y compris les bornes ' +
      'de validité, sa source de déclaration et le résumé du régime.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’affectation à consulter.',
  })
  @ApiResponse({ status: 200, type: OrganizationRegimeAssignmentResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({
    status: 404,
    description: 'Affectation absente ou hors de cette organisation.',
  })
  @ApiResponse({
    status: 500,
    description: 'Contexte organisationnel absent malgré les gardes.',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationRegimeAssignmentResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Déclare l'affectation d'un régime pour une période.
   *
   * L'API enregistre toujours la source `declared_by_user` et l'identité de
   * l'utilisateur courant. Une borne supérieure nulle signifie que la
   * période reste ouverte. Toute période chevauchant une affectation
   * existante est refusée par PostgreSQL avec une erreur métier 409.
   *
   * @param ctx Contexte authentifié contenant l'utilisateur et l'organisation
   * active validés par les gardes.
   * @param body Régime et période de validité validés par Zod.
   * @returns L'affectation nouvellement créée.
   * @throws Une réponse HTTP 400 si le régime ou la période est invalide.
   * @throws Une réponse HTTP 403 si la permission `organization.update` est
   * absente.
   * @throws Une réponse HTTP 404 si le régime est inactif ou non applicable.
   * @throws Une réponse HTTP 409 si la période chevauche une affectation
   * existante ou si le régime cesse d'être affectable.
   * @throws Une réponse HTTP 500 si le contexte utilisateur ou organisationnel
   * manque après l'exécution des gardes.
   */
  @Post()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Déclarer un régime fiscal pour une période',
    description:
      'Enregistre une déclaration utilisateur. La période suit la sémantique ' +
      '`[from, to)`; une date de fin nulle signifie sans borne supérieure. ' +
      'Les périodes ne peuvent se chevaucher pour une même organisation. ' +
      'La source est imposée à `declared_by_user`; les déclarations de ' +
      'confirmation officielle ou de détermination par règle ne sont pas ' +
      'créables par ce endpoint.',
  })
  @ApiBody({ type: CreateOrganizationRegimeAssignmentRequest })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé requise par l’intercepteur global pour les mutations.',
  })
  @ApiResponse({
    status: 201,
    type: OrganizationRegimeAssignmentResponse,
    description: 'Déclaration enregistrée.',
  })
  @ApiResponse({
    status: 400,
    description: 'UUID, régime ou période invalide.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission organization.update absente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Régime non disponible pour le pays de l’organisation.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Une affectation existante chevauche la période demandée ou le régime vient d’être désactivé.',
  })
  @ApiResponse({
    status: 500,
    description:
      'Contexte utilisateur ou organisationnel absent malgré les gardes.',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateOrganizationRegimeAssignmentSchema))
    body: CreateOrganizationRegimeAssignmentDto,
  ): Promise<OrganizationRegimeAssignmentResponse> {
    return this.service.create(ctx, body);
  }
}

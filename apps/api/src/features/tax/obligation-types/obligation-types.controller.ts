/**
 * Frontière HTTP en lecture seule du catalogue de types d’obligations
 * fiscales pour une organisation.
 *
 * Routes exposées sous `/v1/tax/obligation-types` :
 * - `GET /` : liste paginée des types actifs globaux et applicables au pays
 *   de l’organisation active ;
 * - `GET /:id` : détail d’un type actif applicable à cette organisation.
 *
 * Cette ressource est tenant-scoped : l’identifiant de l’organisation est
 * fourni par `@CurrentContext()` depuis la session active, puis son
 * appartenance est vérifiée par `OrganizationGuard`. Aucune route, query ou
 * body ne permet au client de choisir une autre organisation. L’autorisation
 * métier exige `tax.read`; le pays applicable est dérivé côté serveur depuis
 * l’organisation persistée.
 *
 * Ce contrôleur n’expose aucune mutation du catalogue. Les types inactifs ou
 * réservés à un autre pays ne sont pas divulgués et sont traités comme
 * introuvables dans la route de détail.
 *
 * Dépend de :
 *   - `./obligation-types.service.ts` pour la lecture filtrée par tenant et
 *     le mapping des réponses ;
 *   - `./obligation-types.dto.ts` pour les paramètres Zod et les modèles
 *     OpenAPI ;
 *   - `RequirePermission` avec `tax.read` pour l'autorisation métier ;
 *   - `@CurrentContext()` et les gardes globaux Session, Organization et
 *     Permissions pour l'identité, le tenant actif et l'accès ;
 *   - `ZodValidationPipe` pour les filtres et `ParseUUIDPipe` pour l'ID.
 *
 * Ressources consultées indirectement via le service et le dépôt :
 * `organizations`, `tax_obligation_types` et `tax_authorities`.
 *
 * L'administration du catalogue relève d'une ressource plateforme distincte;
 * ce contrôleur organisationnel ne fournit aucune mutation.
 */
import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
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
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  ListOrganizationTaxObligationTypesQueryDto,
  ListOrganizationTaxObligationTypesQuerySchema,
  ListTaxObligationTypesResponseDto,
  TaxObligationTypeResponse,
  type ListOrganizationTaxObligationTypesQuery,
} from './obligation-types.dto';
import { TaxObligationTypesService } from './obligation-types.service';

/**
 * Contrôleur en lecture seule des types d’obligations applicables à une
 * organisation.
 *
 * L'organisation active est portée par `RequestContext` : `SessionGuard`
 * l'initialise depuis la session et `OrganizationGuard` confirme l'appartenance
 * avant que `PermissionsGuard` n'autorise `tax.read`. L'identifiant de tenant
 * n'est ni exposé dans la route ni accepté dans la query ou le body. Le pays
 * est résolu côté serveur et seules les entrées globales ou correspondantes
 * à ce pays sont visibles.
 */
@ApiTags('tax/obligation-types')
@ApiCookieAuth('sessionCookie')
@Controller('tax/obligation-types')
export class ObligationTypesController {
  /**
   * Construit le contrôleur avec le service applicatif du catalogue.
   *
   * @param service Service chargé des lectures filtrées par organisation et
   * par pays, depuis le contexte de la session active.
   */
  constructor(private readonly service: TaxObligationTypesService) {}

  /**
   * Liste les types actifs globaux et ceux correspondant au pays de
   * l’organisation.
   *
   * `OrganizationGuard` valide l’appartenance de la session à l’organisation
   * active. Le pays est déterminé à partir de l’organisation persistée et
   * n’est jamais accepté comme filtre fourni par le client. Les entrées
   * inactives et celles d’autres pays ne figurent pas dans cette liste.
   *
   * @param ctx Contexte authentifié contenant l’organisation active validée
   * par les gardes.
   * @param query Texte de recherche et paramètres de pagination validés.
   * @returns Une page des types actifs applicables et le curseur suivant, le
   * cas échéant.
   * @throws Une réponse HTTP 400 si les filtres sont invalides.
   * @throws Une réponse HTTP 403 si la permission `tax.read` est absente.
   * @throws Une réponse HTTP 404 si l’organisation de la session n’est pas
   * accessible à l’utilisateur.
   * @throws Une réponse HTTP 500 si le contexte organisationnel est absent
   * malgré le passage des gardes.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Lister les types d’obligations disponibles pour l’organisation',
    description:
      'Retourne les types actifs globaux et ceux applicables au pays de ' +
      'l’organisation. Le pays est dérivé côté serveur et ne peut pas être ' +
      'fourni comme filtre par le client.',
  })
  @ApiQuery({ type: ListOrganizationTaxObligationTypesQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page des types actifs applicables à l’organisation.',
    type: ListTaxObligationTypesResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Filtres de liste invalides.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission tax.read absente.',
  })
  @ApiResponse({ status: 404, description: 'Organisation inaccessible.' })
  @ApiResponse({
    status: 500,
    description: 'Erreur interne inattendue, traitée par le filtre commun.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListOrganizationTaxObligationTypesQuerySchema))
    query: ListOrganizationTaxObligationTypesQuery,
  ): Promise<ListTaxObligationTypesResponseDto> {
    return this.service.listForOrganization(ctx, query);
  }

  /**
   * Consulte un type uniquement s’il est actif et applicable à
   * l’organisation active : son pays doit correspondre à celui de l’organisation,
   * ou être nul pour une entrée globale.
   *
   * Une entrée inexistante, inactive ou réservée à un autre pays produit la
   * même réponse 404 afin de ne pas révéler l’existence d’une donnée non
   * applicable.
   *
   * @param ctx Contexte authentifié contenant l’organisation active validée
   * par les gardes.
   * @param id UUID du type d’obligation demandé.
   * @returns Les métadonnées du type applicable, y compris l’administration
   * associée lorsqu’elle existe.
   * @throws Une réponse HTTP 400 si l’un des UUID est invalide.
   * @throws Une réponse HTTP 403 si la permission `tax.read` est absente.
   * @throws Une réponse HTTP 404 si le type est absent, inactif ou non
   * applicable à l’organisation.
   * @throws Une réponse HTTP 500 si le contexte organisationnel est absent
   * malgré le passage des gardes.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Consulter un type d’obligation applicable à l’organisation',
    description:
      'Retourne un type actif global ou défini pour le pays de ' +
      'l’organisation. Un type absent, inactif ou non applicable produit ' +
      'la même réponse 404.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'Identifiant du type d’obligation à consulter.',
  })
  @ApiResponse({
    status: 200,
    description: 'Type actif applicable à l’organisation.',
    type: TaxObligationTypeResponse,
  })
  @ApiResponse({
    status: 400,
    description: 'Un identifiant UUID est invalide.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission tax.read absente.',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation inaccessible ou type absent, inactif ou non applicable.',
  })
  @ApiResponse({
    status: 500,
    description: 'Erreur interne inattendue, traitée par le filtre commun.',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaxObligationTypeResponse> {
    return this.service.findByIdForOrganization(ctx, id);
  }
}

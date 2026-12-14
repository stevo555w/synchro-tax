/**
 * Rôle : contrôleur HTTP en lecture seule des régimes fiscaux applicables à
 * l'organisation active, sous `/v1/tax/regimes`. Le préfixe `v1` est posé par
 * `main.ts`.
 *
 * Routes :
 *   - `GET /v1/tax/regimes` — liste paginée des régimes actifs globaux ou
 *     associés au pays de l'organisation portée par la session ;
 *   - `GET /v1/tax/regimes/:id` — détail d'un régime actif applicable à ce
 *     même tenant.
 *
 * ⚠️ **Portée organisationnelle sans `:organizationId`** — `SessionGuard`
 *    initialise `RequestContext.organizationId` depuis la session;
 *    `OrganizationGuard` confirme l'appartenance active avant que
 *    `PermissionsGuard` ne vérifie `tax.read`. Le client ne peut pas choisir
 *    une autre organisation dans le chemin, la query ou le body. Pour changer
 *    de tenant, il doit ouvrir une session associée à cette organisation.
 *
 * ⚠️ **Lecture seulement** — la création et la modification des références
 *    appartiennent à `PlatformRegimesController`. Ce contrôleur ne détermine
 *    ni le régime d'une organisation ni ses obligations; la déclaration
 *    historique est gérée par `RegimeAssignmentsController`.
 *
 * ⚠️ **Applicabilité dérivée côté serveur** — le pays provient de
 *    l'organisation persistée. La liste ne retourne que les régimes actifs
 *    globaux ou nationaux correspondants; une entrée inactive ou d'un autre
 *    pays se comporte comme absente dans la route de détail.
 *
 * ⚠️ **Permissions** — les deux routes exigent `tax.read`; aucune n'est
 *    publique et aucune mutation n'est exposée ici.
 *
 * Dépend de :
 *   - `./regimes.service.ts` pour l'applicabilité et le mapping des réponses ;
 *   - `./regimes.dto.ts` pour les schémas Zod et les modèles OpenAPI ;
 *   - `@CurrentContext()` pour le tenant actif fourni par la session ;
 *   - `RequirePermission` et les gardes globaux Session, Organization et
 *     Permissions pour l'authentification, l'appartenance et l'autorisation ;
 *   - `ZodValidationPipe` pour les filtres de liste et `ParseUUIDPipe` pour
 *     l'identifiant de régime.
 *
 * Ressources DB consultées indirectement : `organizations`, `tax_regimes`.
 *
 * Migrations d'origine :
 *   - `0005_tax_reference`
 *   - `0011_row_level_security`
 *   - `0013_cemac_multicountry`
 *   - `0048_tax_regime_catalog_and_assignments`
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
  ListOrganizationTaxRegimesQueryDto,
  ListOrganizationTaxRegimesQuerySchema,
  ListTaxRegimeOptionsQueryDto,
  ListTaxRegimeOptionsQuerySchema,
  ListTaxRegimesResponseDto,
  TaxRegimeResponse,
  type ListOrganizationTaxRegimesQuery,
  type ListTaxRegimeOptionsQuery,
} from './regimes.dto';
import { TaxRegimesService } from './regimes.service';

/** Contrôleur en lecture seule du catalogue de régimes applicable au tenant. */
@ApiTags('tax/regimes')
@ApiCookieAuth('sessionCookie')
@Controller('tax/regimes')
export class RegimesController {
  /**
   * Injecte le service métier partagé avec l'administration plateforme.
   *
   * @param service Service applicatif du catalogue des régimes.
   */
  constructor(private readonly service: TaxRegimesService) {}

  /**
   * Recherche les régimes actifs applicables avant la création d'une organisation.
   *
   * Cette route exige une session, mais aucune organisation active; elle est
   * destinée aux sélecteurs de rattachements administratifs de l'onboarding.
   *
   * @param ctx Contexte authentifié fourni par SessionGuard.
   * @param query Pays et type de l'administration choisie.
   * @returns Une page de régimes compatibles, globaux ou nationaux.
   */
  @Get('options')
  @ApiOperation({
    summary: 'Lister les régimes compatibles avec une administration',
    description:
      'Route authentifiée sans tenant requis, conçue pour la création ' +
      'd’organisation. Retourne les régimes actifs globaux ou du pays ' +
      'demandé, filtrés par type d’administration.',
  })
  @ApiQuery({ type: ListTaxRegimeOptionsQueryDto })
  @ApiResponse({ status: 200, type: ListTaxRegimesResponseDto })
  @ApiResponse({ status: 400, description: 'Pays, type ou filtre invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  async listOptions(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListTaxRegimeOptionsQuerySchema))
    query: ListTaxRegimeOptionsQuery,
  ): Promise<ListTaxRegimesResponseDto> {
    return this.service.listOptions(ctx, query);
  }

  /**
   * Recherche les régimes actifs globaux et ceux du pays de l'organisation
   * active portée par la session.
   *
   * La portée pays est dérivée côté serveur depuis l'organisation vérifiée
   * par `OrganizationGuard`. Le client peut rechercher et paginer, mais ne
   * peut pas choisir un autre pays ou tenant.
   *
   * @param ctx Contexte authentifié contenant l'organisation active validée
   * par les gardes globaux.
   * @param query Recherche textuelle et curseur de pagination validés.
   * @returns Une page des régimes sélectionnables et son curseur suivant.
   * @throws Une réponse HTTP 400 si les filtres ou le curseur sont invalides.
   * @throws Une réponse HTTP 403 si la permission `tax.read` est absente.
   * @throws Une réponse HTTP 404 si l'organisation portée par la session
   * n'est pas accessible.
   * @throws Une réponse HTTP 500 si le contexte organisationnel manque après
   * l'exécution des gardes.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Lister les régimes fiscaux applicables à l’organisation',
    description:
      'Retourne les régimes actifs globaux ou associés au pays enregistré ' +
      'de l’organisation. Le client ne choisit pas le pays; une recherche ' +
      'textuelle et la pagination keyset sont disponibles.',
  })
  @ApiQuery({ type: ListOrganizationTaxRegimesQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page des régimes applicables à l’organisation.',
    type: ListTaxRegimesResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({
    status: 404,
    description: 'Organisation inconnue ou hors du périmètre de l’utilisateur.',
  })
  @ApiResponse({
    status: 500,
    description: 'Contexte organisationnel absent malgré les gardes.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListOrganizationTaxRegimesQuerySchema))
    query: ListOrganizationTaxRegimesQuery,
  ): Promise<ListTaxRegimesResponseDto> {
    return this.service.listForOrganization(ctx, query);
  }

  /**
   * Consulte un régime seulement s'il est actif et applicable au pays
   * enregistré pour l'organisation.
   *
   * L'absence, l'inactivation et la portée nationale incompatible donnent
   * toutes une réponse 404 afin de ne pas révéler une entrée non applicable.
   *
   * @param ctx Contexte authentifié contenant l'organisation active validée
   * par les gardes globaux.
   * @param id UUID du régime demandé.
   * @returns Les métadonnées publiques du régime applicable.
   * @throws Une réponse HTTP 400 si l'UUID du régime est invalide.
   * @throws Une réponse HTTP 403 si la permission `tax.read` est absente.
   * @throws Une réponse HTTP 404 si le régime est absent, inactif, non
   * applicable ou si l'organisation n'est pas accessible.
   * @throws Une réponse HTTP 500 si le contexte organisationnel manque après
   * l'exécution des gardes.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Consulter un régime fiscal applicable',
    description:
      'Retourne les métadonnées du régime uniquement s’il est actif et ' +
      'global ou associé au pays de cette organisation. Une entrée non ' +
      'applicable est traitée comme introuvable.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du régime.' })
  @ApiResponse({ status: 200, type: TaxRegimeResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({
    status: 404,
    description:
      'Organisation inaccessible ou régime absent, inactif ou non applicable.',
  })
  @ApiResponse({
    status: 500,
    description: 'Contexte organisationnel absent malgré les gardes.',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaxRegimeResponse> {
    return this.service.findByIdForOrganization(ctx, id);
  }
}

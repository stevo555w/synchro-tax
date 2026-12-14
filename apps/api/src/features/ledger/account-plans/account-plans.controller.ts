/**
 * Rôle : contrôleur HTTP des plans comptables proposés à l'organisation
 * authentifiée et du choix initial de son plan.
 *
 * Routes exposées (le préfixe global `/v1` est configuré dans `main.ts`) :
 *
 * | Verbe | Route                                      | Permission                    | Résultat |
 * |-------|--------------------------------------------|-------------------------------|----------|
 * | GET   | `/v1/ledger/accounts/plans/catalog`        | Session authentifiée          | Plans validés compatibles avec le pays fourni, avant création. |
 * | GET   | `/v1/ledger/accounts/plans`                | `LEDGER_PERMISSIONS.ACCOUNTING_READ`  | Plans validés compatibles, paginés. |
 * | GET   | `/v1/ledger/accounts/plans/current`        | `LEDGER_PERMISSIONS.ACCOUNTING_READ`  | Plan courant ou `null`. |
 * | POST  | `/v1/ledger/accounts/plans/:planId/select` | `LEDGER_PERMISSIONS.ACCOUNTING_WRITE` | Sélection initiale et bootstrap Ledger. |
 *
 * Portée et identité :
 *   - Les deux lectures et la sélection sont exécutées pour l'organisation
 *     portée par la session authentifiée; aucun `organizationId` n'est
 *     accepté dans le chemin ou le corps.
 *   - L'exception est `GET /catalog`, utilisée avant qu'une organisation
 *     existe : le pays est fourni explicitement et seuls les plans validés
 *     compatibles sont exposés à toute session authentifiée.
 *   - `SessionGuard`, `OrganizationGuard` et `PermissionsGuard` sont
 *     appliqués globalement. Le service vérifie également la présence de
 *     `ctx.organizationId` comme invariant interne.
 *   - La route de sélection n'autorise qu'un plan validé, supranational ou
 *     correspondant au pays de l'organisation. Une organisation déjà liée
 *     à un autre plan reçoit un conflit et ne peut pas remplacer son plan.
 *
 * Effets de la sélection :
 *   - `Idempotency-Key` est exigée par l'intercepteur global.
 *   - Le dépôt affecte le plan, crée les journaux standards et applique les
 *     correspondances de catégories recommandées dans la même transaction.
 *   - Une répétition avec le même plan est sans effet métier supplémentaire;
 *     une sélection différente est refusée.
 *
 * Validation et documentation :
 *   - Query strings passent par `ZodValidationPipe` et les schémas de
 *     `account-plans.dto.ts`.
 *   - `planId` passe par `ParseUUIDPipe`.
 *   - Les décorateurs Swagger documentent le contrat HTTP; la validation
 *     d'exécution est assurée par Zod et les pipes NestJS.
 *   - Ce contrôleur ne contient ni SQL ni orchestration transactionnelle.
 *
 * Permissions : `GET /catalog` nécessite une session authentifiée mais pas
 * de droit d'organisation, car la nouvelle organisation n'existe pas encore;
 * les lectures tenant utilisent `accounting.read` et la sélection utilise
 * `accounting.write`. Les codes d'organisation sont centralisés dans
 * `../ledger.permissions.ts` et existent déjà dans le seed de référence.
 *
 * Dépend de :
 *   - `./account-plans.service.ts` (`AccountPlansService`).
 *   - `./account-plans.dto.ts` (schémas runtime, types et modèles OpenAPI).
 *   - `../ledger.permissions.ts` (`LEDGER_PERMISSIONS`).
 *   - `CurrentContext`, `RequirePermission` et `ZodValidationPipe`.
 *
 * Ressources DB touchées indirectement par le service et le dépôt :
 *   `account_plans`, `organizations`, `journals`,
 *   `accounting_category_accounts`, `accounting_categories`,
 *   `ledger_accounts`, `audit_events`.
 *
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiParam,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  ListAccountPlansResponseDto,
  ListAvailableAccountPlansQueryDto,
  ListAvailableAccountPlansQuerySchema,
  ListSelectableAccountPlansQueryDto,
  ListSelectableAccountPlansQuerySchema,
  OrganizationAccountPlanResponse,
  type ListAvailableAccountPlansQuery,
  type ListSelectableAccountPlansQuery,
} from './account-plans.dto';
import { AccountPlansService } from './account-plans.service';

/**
 * Endpoints organisationnels de lecture et de sélection du plan comptable.
 *
 * La classe ne reçoit pas d'identifiant d'organisation dans ses paramètres :
 * le contexte courant est celui que les guards globaux ont établi à partir de
 * la session.
 */
@ApiTags('ledger/accounts/plans')
@ApiCookieAuth('sessionCookie')
@Controller('ledger/accounts/plans')
export class AccountPlansController {
  /**
   * Construit le contrôleur avec son service applicatif.
   *
   * @param service Service de lecture et de sélection du plan d'organisation.
   */
  constructor(private readonly service: AccountPlansService) {}

  /**
   * Recherche les plans validés correspondant au pays choisi pendant
   * l'onboarding, sans exiger d'organisation active.
   *
   * Cette lecture de référentiel est disponible à une session authentifiée,
   * mais ne divulgue ni brouillon ni plan retiré. La sélection et le bootstrap
   * restent derrière la permission `accounting.write` sur l'organisation créée.
   *
   * @param ctx Contexte de session authentifiée.
   * @param query Pays, recherche et pagination validés par Zod.
   * @returns Une page de plans compatibles et son curseur éventuel.
   */
  @Get('catalog')
  @ApiOperation({
    summary: 'Lister les plans validés avant la création d’une organisation',
    description:
      'Lecture authentifiée du catalogue de plans : le pays fourni doit correspondre au pays du plan ou le plan doit être supranational. Les brouillons et plans retirés ne sont jamais retournés. Cette route ne sélectionne aucun plan et ne requiert pas de permission comptable d’organisation.',
  })
  @ApiQuery({
    type: ListSelectableAccountPlansQueryDto,
    description:
      'Pays de la nouvelle organisation, avec filtres optionnels de recherche et de pagination.',
  })
  @ApiResponse({ status: 200, type: ListAccountPlansResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Pays, filtres ou curseur invalides',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  catalog(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListSelectableAccountPlansQuerySchema))
    query: ListSelectableAccountPlansQuery,
  ): Promise<ListAccountPlansResponseDto> {
    return this.service.listSelectableForCountry(ctx, query);
  }

  /**
   * Recherche les plans validés utilisables par l'organisation courante.
   *
   * Un plan sans pays est supranational; un plan avec pays n'est retourné que
   * si ce pays correspond à celui de l'organisation. La recherche est paginée
   * par curseur et peut filtrer sur le code ou le nom.
   *
   * @param ctx Contexte de session et d'organisation injecté par `CurrentContext`.
   * @param query Filtres et pagination validés par `ListAvailableAccountPlansQuerySchema`.
   * @returns Une page de plans compatibles et son curseur de continuation éventuel.
   */
  @Get()
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Lister les plans comptables validés et compatibles',
    description:
      'Retourne une page de plans validés supranationaux ou compatibles avec le pays de l’organisation. Le filtre q cherche dans le code et le nom; limit et cursor pilotent la pagination keyset.',
  })
  @ApiQuery({
    type: ListAvailableAccountPlansQueryDto,
    description:
      'Filtres optionnels de recherche et de pagination des plans disponibles pour l’organisation courante.',
  })
  @ApiResponse({ status: 200, type: ListAccountPlansResponseDto })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAvailableAccountPlansQuerySchema))
    query: ListAvailableAccountPlansQuery,
  ): Promise<ListAccountPlansResponseDto> {
    return this.service.listAvailableForOrganization(ctx, query);
  }

  /**
   * Retourne le plan associé à l'organisation authentifiée, s'il y en a un.
   *
   * Une organisation qui n'a pas encore choisi de plan reçoit une réponse
   * contenant `accountPlan: null`; l'absence de sélection n'est pas une erreur.
   *
   * @param ctx Contexte de session et d'organisation injecté par `CurrentContext`.
   * @returns Le plan affecté ou `null` dans `accountPlan`.
   */
  @Get('current')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Consulter le plan actuellement sélectionné',
    description:
      'Retourne le plan associé à l’organisation courante. Avant la sélection initiale, accountPlan vaut null.',
  })
  @ApiResponse({ status: 200, type: OrganizationAccountPlanResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  current(
    @CurrentContext() ctx: RequestContext,
  ): Promise<OrganizationAccountPlanResponse> {
    return this.service.currentForOrganization(ctx);
  }

  /**
   * Sélectionne une fois le plan comptable de l'organisation courante.
   *
   * Le plan doit être validé et compatible avec le pays de l'organisation. La
   * sélection initialise également les journaux standards et les mappings de
   * catégories suggérés. Le même plan peut être resoumis sans remplacer ni
   * réinitialiser l'affectation; un autre plan ne peut pas remplacer le plan
   * déjà choisi.
   *
   * @param ctx Contexte authentifié, incluant l'organisation et l'utilisateur.
   * @param planId UUID du plan comptable à sélectionner.
   * @returns Le plan désormais courant de l'organisation.
   */
  @Post(':planId/select')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Sélectionner un plan comptable validé',
    description:
      'Affecte initialement un plan validé compatible avec le pays de l’organisation. La transaction initialise aussi les journaux standards et les correspondances suggérées des catégories. La sélection du même plan est idempotente; un plan différent ne remplace jamais l’affectation existante.',
  })
  @ApiParam({
    name: 'planId',
    format: 'uuid',
    description: 'Identifiant UUID du plan comptable validé à sélectionner.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé unique de 8 à 120 caractères pour dédupliquer cette mutation.',
  })
  @ApiResponse({ status: 200, type: OrganizationAccountPlanResponse })
  @ApiResponse({ status: 400, description: 'UUID ou clé idempotente invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 404, description: 'Plan comptable introuvable' })
  @ApiResponse({
    status: 409,
    description:
      'Plan non validé, pays incompatible ou organisation déjà liée à un autre plan',
  })
  select(
    @CurrentContext() ctx: RequestContext,
    @Param('planId', ParseUUIDPipe) planId: string,
  ): Promise<OrganizationAccountPlanResponse> {
    return this.service.selectPlanForOrganization(ctx, planId);
  }
}

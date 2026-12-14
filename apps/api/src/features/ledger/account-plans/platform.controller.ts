/**
 * Rôle : contrôleur HTTP d'administration plateforme des plans comptables
 * globaux. Il n'expose aucun identifiant d'organisation et ne modifie pas
 * directement les comptes du plan : ces derniers relèvent des routes Ledger
 * dédiées aux comptes.
 *
 * Routes exposées (préfixe global `/v1` défini dans `main.ts`) :
 *
 * | Verbe  | Route                                                     | Action |
 * |--------|-----------------------------------------------------------|--------|
 * | GET    | `/v1/platform/ledger/accounts/plans`                     | Recherche et pagination des plans. |
 * | GET    | `/v1/platform/ledger/accounts/plans/:id`                  | Lecture d'un plan. |
 * | POST   | `/v1/platform/ledger/accounts/plans`                     | Création d'un brouillon. |
 * | PATCH  | `/v1/platform/ledger/accounts/plans/:id`                 | Modification d'un brouillon. |
 * | POST   | `/v1/platform/ledger/accounts/plans/:id/validate`         | Validation indépendante d'un brouillon. |
 * | DELETE | `/v1/platform/ledger/accounts/plans/:id`                 | Suppression d'un brouillon. |
 *
 * Autorisation et portée :
 *   - Toutes les routes appliquent `PlatformRoleGuard` et
 *     `LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES`. Les deux contrôles
 *     sont requis; la permission seule ne confère pas le rôle plateforme.
 *   - Les plans sont des référentiels globaux. Le contexte de requête sert
 *     à l'identification de l'opérateur, à l'audit et au tenant SQL; aucun
 *     `organizationId` n'est lu dans l'URL.
 *   - Les codes et versions sont immuables après création. Seuls les plans
 *     `draft` peuvent être modifiés ou supprimés.
 *
 * Cycle de validation :
 *   - Une validation doit provenir d'un utilisateur différent du créateur.
 *   - `sourceReference` non vide et `sourceUrl` HTTPS sont exigés.
 *   - Le service délègue les invariants de publication au
 *     `PublishAccountPlanUseCase`; le dépôt applique aussi les conditions
 *     dans l'UPDATE pour protéger contre les courses.
 *
 * Validation HTTP :
 *   - Bodies et paramètres de liste passent par `ZodValidationPipe`.
 *   - Les UUID de plan passent par `ParseUUIDPipe`.
 *   - Toute mutation requiert une clé `Idempotency-Key` conformément à
 *     l'intercepteur global.
 *   - Ce contrôleur ne contient ni SQL ni logique de transition métier.
 *
 * Dépend de :
 *   - `./account-plans.service.ts` (`AccountPlansService`).
 *   - `./account-plans.dto.ts` (schémas Zod et modèles OpenAPI).
 *   - `../ledger.permissions.ts` (`LEDGER_PERMISSIONS`).
 *   - `PlatformRoleGuard`, `CurrentContext`, `RequirePermission` et
 *     `ZodValidationPipe`.
 *
 * Ressources DB touchées indirectement :
 *   `account_plans`, `users`, `audit_events`.
 *
 * Migrations d'origine : `0017_treasury_ledger`; contraintes documentées dans
 * `0022_comments_complete`.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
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
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  AccountPlanResponse,
  CreateAccountPlanRequest,
  CreateAccountPlanSchema,
  ListAccountPlansQueryDto,
  ListAccountPlansQuerySchema,
  ListAccountPlansResponseDto,
  UpdateAccountPlanRequest,
  UpdateAccountPlanSchema,
  type CreateAccountPlanDto,
  type ListAccountPlansQuery,
  type UpdateAccountPlanDto,
} from './account-plans.dto';
import { AccountPlansService } from './account-plans.service';

@ApiTags('platform/ledger/accounts/plans')
@ApiCookieAuth('sessionCookie')
@Controller('platform/ledger/accounts/plans')
@UseGuards(PlatformRoleGuard)
export class PlatformAccountPlansController {
  /**
   * Construit le contrôleur d'administration des plans de référence.
   *
   * @param service Service applicatif des plans comptables.
   */
  constructor(private readonly service: AccountPlansService) {}

  /**
   * Liste et filtre les plans comptables visibles par les opérateurs plateforme.
   *
   * La recherche couvre le code et le nom; la page est triée et poursuivie par
   * curseur. Les filtres de statut et de pays sont facultatifs.
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param query Filtres validés par `ListAccountPlansQuerySchema`.
   * @returns Une page de plans et son curseur de continuation éventuel.
   */
  @Get()
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Lister les plans comptables de la plateforme',
    description:
      'Recherche paginée des plans globaux. Les filtres status, countryCode et q sont facultatifs; limit et cursor contrôlent la pagination keyset.',
  })
  @ApiQuery({
    type: ListAccountPlansQueryDto,
    description:
      'Filtres optionnels par statut, pays et texte, avec pagination keyset.',
  })
  @ApiResponse({ status: 200, type: ListAccountPlansResponseDto })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme ou permission de gestion absent',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAccountPlansQuerySchema))
    query: ListAccountPlansQuery,
  ): Promise<ListAccountPlansResponseDto> {
    return this.service.list(ctx, query);
  }

  /**
   * Retourne un plan global à partir de son UUID.
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param id UUID du plan comptable demandé.
   * @returns Le plan avec son état de validation et ses métadonnées de source.
   */
  @Get(':id')
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Consulter un plan comptable',
    description:
      'Retourne les métadonnées du plan, son statut et les informations de validation, si elles existent.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du plan.' })
  @ApiResponse({ status: 200, type: AccountPlanResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme ou permission de gestion absent',
  })
  @ApiResponse({ status: 404, description: 'Plan comptable introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountPlanResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Crée un plan au statut `draft`.
   *
   * La création ne valide pas le référentiel : code, version et nom sont
   * enregistrés comme identité du plan; les informations officielles de
   * source peuvent être complétées avant l'étape de validation indépendante.
   *
   * @param ctx Contexte de l'opérateur créateur et de la requête.
   * @param body Champs validés par `CreateAccountPlanSchema`.
   * @returns Le plan créé, incluant son UUID et ses métadonnées d'audit.
   */
  @Post()
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Créer un brouillon de plan comptable',
    description:
      'Crée un plan global au statut draft. Le couple code/version doit être unique; sourceReference et sourceUrl pourront être complétés avant validation.',
  })
  @ApiBody({
    type: CreateAccountPlanRequest,
    description:
      'Identité stable du plan et métadonnées initiales. Le plan est créé au statut draft.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé de 8 à 120 caractères utilisée par l’intercepteur global pour dédupliquer la création.',
  })
  @ApiResponse({ status: 201, type: AccountPlanResponse })
  @ApiResponse({
    status: 400,
    description: 'Corps ou clé idempotente invalide',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme ou permission de gestion absent',
  })
  @ApiResponse({
    status: 409,
    description: 'Un plan utilise déjà ce couple code/version',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateAccountPlanSchema))
    body: CreateAccountPlanDto,
  ): Promise<AccountPlanResponse> {
    return this.service.create(ctx, body);
  }

  /**
   * Modifie les champs autorisés d'un plan encore en brouillon.
   *
   * `code` et `version` ne sont pas modifiables. Au moins un champ parmi
   * `name`, `countryCode`, `sourceReference` et `sourceUrl` doit être fourni;
   * une valeur `null` efface les champs optionnels compatibles avec `null`.
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param id UUID du plan à modifier.
   * @param body Champs partiels validés par `UpdateAccountPlanSchema`.
   * @returns Le plan après modification.
   * @throws NotFoundException si le plan n'existe pas.
   * @throws ConflictException si le plan existe mais n'est plus un brouillon.
   */
  @Patch(':id')
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Modifier un brouillon de plan comptable',
    description:
      'Le code et la version sont immuables. Au moins un des champs nom, pays ou source doit être fourni; les champs pays et source peuvent être explicitement effacés avec null. Seuls les brouillons sont modifiables.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du plan.' })
  @ApiBody({
    type: UpdateAccountPlanRequest,
    description:
      'Au moins un champ modifiable du brouillon; code et version ne peuvent pas être changés.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé de 8 à 120 caractères utilisée par l’intercepteur global pour dédupliquer la modification.',
  })
  @ApiResponse({ status: 200, type: AccountPlanResponse })
  @ApiResponse({ status: 400, description: 'UUID ou corps invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme ou permission de gestion absent',
  })
  @ApiResponse({ status: 404, description: 'Plan comptable introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Seuls les brouillons sont modifiables',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateAccountPlanSchema))
    body: UpdateAccountPlanDto,
  ): Promise<AccountPlanResponse> {
    return this.service.update(ctx, id, body);
  }

  /**
   * Valide un brouillon après contrôle des règles de publication.
   *
   * La personne qui valide doit être différente de la personne créatrice. La
   * référence de la source officielle et son URL HTTPS sont obligatoires. La
   * transition est atomique côté dépôt et l'action est auditée.
   *
   * @param ctx Contexte de l'opérateur qui valide.
   * @param id UUID du plan à valider.
   * @returns Le plan en statut `validated`, avec validateur et date.
   * @throws NotFoundException si le plan n'existe pas.
   * @throws BadRequestException si la source officielle est incomplète.
   * @throws ConflictException si le plan n'est plus un brouillon ou si
   *   l'opérateur est aussi son créateur.
   */
  @Post(':id/validate')
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Valider un plan comptable',
    description:
      'Valide un brouillon si la source est documentée par une référence non vide et une URL HTTPS. Le validateur doit être différent du créateur; une validation réussie rend le plan immuable.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du plan.' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé de 8 à 120 caractères utilisée par l’intercepteur global pour dédupliquer la validation.',
  })
  @ApiResponse({ status: 200, type: AccountPlanResponse })
  @ApiResponse({ status: 400, description: 'Source officielle incomplète' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme ou permission de gestion absent',
  })
  @ApiResponse({ status: 404, description: 'Plan comptable introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Transition invalide ou validation par le créateur',
  })
  async validate(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountPlanResponse> {
    return this.service.validate(ctx, id);
  }

  /**
   * Supprime un plan en brouillon.
   *
   * La suppression est refusée par le service si le plan est validé ou retiré;
   * les contraintes de clé étrangère empêchent également de supprimer un plan
   * déjà référencé.
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param id UUID du brouillon à supprimer.
   * @returns Aucun contenu (`204`) après suppression.
   * @throws NotFoundException si aucun brouillon ne correspond à l'UUID.
   * @throws ConflictException si le plan existe mais ne peut pas être supprimé.
   */
  @Delete(':id')
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un brouillon de plan comptable',
    description:
      'Supprime uniquement un plan au statut draft. La base refuse la suppression si le plan est déjà référencé.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du plan.' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé de 8 à 120 caractères utilisée par l’intercepteur global pour dédupliquer la suppression.',
  })
  @ApiResponse({ status: 204, description: 'Brouillon supprimé' })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme ou permission de gestion absent',
  })
  @ApiResponse({ status: 404, description: 'Plan comptable introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Seuls les brouillons sont supprimables',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.deleteDraft(ctx, id);
  }
}

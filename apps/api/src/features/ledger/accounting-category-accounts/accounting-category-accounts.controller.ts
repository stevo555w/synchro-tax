/**
 * Contrôleur HTTP de configuration des comptes associés aux catégories de
 * trésorerie dans l'organisation authentifiée.
 *
 * Routes exposées (préfixe API global `/v1`) :
 *
 * | Verbe  | Route                                         | Permission               | Effet |
 * |--------|-----------------------------------------------|--------------------------|-------|
 * | GET    | `/v1/ledger/accounting-category-accounts`     | `accounting.read`        | Liste paginée des catégories accessibles et mappings. |
 * | GET    | `/v1/ledger/accounting-category-accounts/:categoryId` | `accounting.read` | Détail et mapping éventuel d'une catégorie. |
 * | PUT    | `/v1/ledger/accounting-category-accounts/:categoryId` | `accounting.write` | Crée ou remplace le mapping de l'organisation. |
 * | DELETE | `/v1/ledger/accounting-category-accounts/:categoryId` | `accounting.write` | Efface uniquement le mapping de l'organisation. |
 *
 * Portée :
 *   - cette ressource est exclusivement organisationnelle; il n'existe pas
 *     d'endpoint de gestion plateforme pour `accounting_category_accounts`;
 *   - l'organisation provient de `CurrentContext` après les guards globaux;
 *     aucun `organizationId` n'est accepté dans l'URL ou le corps;
 *   - les catégories système sont consultables par toutes les organisations,
 *     mais chacune garde son propre compte lié; une catégorie locale reste
 *     limitée à son organisation propriétaire.
 *
 * Place dans le workflow :
 *   - le choix du plan comptable initialise les correspondances suggérées
 *     disponibles pour les catégories système;
 *   - l'organisation utilise ces routes pour consulter, personnaliser ou
 *     retirer ses correspondances;
 *   - lors de la validation d'une recette/dépense, la génération Ledger lit
 *     le mapping afin de construire les deux lignes équilibrées. Un mapping
 *     absent ou un compte inactif/non imputable empêche la comptabilisation.
 *
 * Validation et erreurs :
 *   - query et corps passent par les schémas Zod stricts;
 *   - `categoryId` est validé par `ParseUUIDPipe`;
 *   - les mutations exigent `Idempotency-Key` via l'intercepteur global;
 *   - aucune requête SQL ni règle de sélection de compte ne réside dans le
 *     contrôleur.
 *
 * Dépend de :
 *   - `AccountingCategoryAccountsService` pour les règles applicatives;
 *   - `accounting-category-accounts.dto.ts` pour les contrats Zod/OpenAPI;
 *   - `LEDGER_PERMISSIONS` pour les permissions de référence existantes;
 *   - `CurrentContext`, `RequirePermission` et `ZodValidationPipe`.
 *
 * Ressources DB touchées indirectement :
 *   `accounting_categories`, `accounting_category_accounts`,
 *   `ledger_accounts`, `organizations`.
 *
 * Migration fondatrice : `0017_treasury_ledger`.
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
  Put,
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
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  AccountingCategoryAccountResponse,
  ListAccountingCategoryAccountsQueryDto,
  ListAccountingCategoryAccountsQuerySchema,
  ListAccountingCategoryAccountsResponseDto,
  SetAccountingCategoryAccountRequest,
  SetAccountingCategoryAccountSchema,
  type ListAccountingCategoryAccountsQuery,
  type SetAccountingCategoryAccountDto,
} from './accounting-category-accounts.dto';
import { AccountingCategoryAccountsService } from './accounting-category-accounts.service';

@ApiTags('ledger/accounting-category-accounts')
@ApiCookieAuth('sessionCookie')
@Controller('ledger/accounting-category-accounts')
export class AccountingCategoryAccountsController {
  /**
   * Construit le contrôleur avec le service organisationnel de mapping.
   *
   * @param service Service qui applique le périmètre et les règles métier.
   */
  constructor(private readonly service: AccountingCategoryAccountsService) {}

  /**
   * Liste les catégories visibles par l'organisation et leur compte associé.
   *
   * Les lignes comprennent les catégories système ainsi que celles créées
   * dans l'organisation courante. Une suggestion comptable est distincte du
   * mapping réellement enregistré.
   *
   * @param ctx Contexte authentifié, incluant l'organisation courante.
   * @param query Pagination keyset et filtres de type/activité validés par Zod.
   * @returns Une page de catégories, leur mapping éventuel et le curseur suivant.
   */
  @Get()
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Lister les comptes associés aux catégories comptables',
    description:
      'Liste les catégories système et locales visibles pour l’organisation courante, avec le mapping éventuellement enregistré et les suggestions de référence. Une suggestion ne remplace pas un mapping requis lors de la validation d’une écriture.',
  })
  @ApiQuery({ type: ListAccountingCategoryAccountsQueryDto })
  @ApiResponse({
    status: 200,
    type: ListAccountingCategoryAccountsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAccountingCategoryAccountsQuerySchema))
    query: ListAccountingCategoryAccountsQuery,
  ): Promise<ListAccountingCategoryAccountsResponseDto> {
    return this.service.list(ctx, query);
  }

  /**
   * Retourne la catégorie et le mapping de l'organisation courante.
   *
   * Une catégorie système est consultable même si aucun mapping n'a encore
   * été configuré; les champs du compte associé sont alors `null`. Une
   * catégorie locale appartenant à une autre organisation est masquée comme
   * introuvable.
   *
   * @param ctx Contexte authentifié avec l'organisation courante.
   * @param categoryId UUID de la catégorie.
   * @returns Projection complète de la catégorie et de sa correspondance.
   */
  @Get(':categoryId')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Consulter la correspondance comptable d’une catégorie',
    description:
      'Retourne les métadonnées d’une catégorie système ou locale visible par l’organisation courante, le numéro de compte recommandé et le mapping effectivement enregistré pour cette organisation. Si aucune personnalisation n’existe, les champs ledgerAccount* sont null; une catégorie locale d’une autre organisation est masquée comme introuvable.',
  })
  @ApiParam({ name: 'categoryId', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccountingCategoryAccountResponse })
  @ApiResponse({
    status: 404,
    description: 'Catégorie hors périmètre ou absente',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  async findByCategoryId(
    @CurrentContext() ctx: RequestContext,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ): Promise<AccountingCategoryAccountResponse> {
    return this.service.findByCategoryId(ctx, categoryId);
  }

  /**
   * Associe un compte du plan courant à la catégorie dans cette organisation.
   *
   * L'opération remplace le mapping précédent si nécessaire. Le compte doit
   * être actif, imputable et appartenir au plan sélectionné; les catégories
   * doivent être actives et visibles par cette organisation.
   *
   * @param ctx Contexte authentifié avec l'organisation courante.
   * @param categoryId UUID de la catégorie système ou locale.
   * @param body UUID du compte de grand livre à associer.
   * @returns La projection de la catégorie après enregistrement.
   */
  @Put(':categoryId')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Associer un compte du plan à une catégorie',
    description:
      'Crée ou remplace la correspondance de cette organisation. Le compte doit être actif, imputable et appartenir au plan affecté.',
  })
  @ApiParam({ name: 'categoryId', format: 'uuid' })
  @ApiBody({ type: SetAccountingCategoryAccountRequest })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 200, type: AccountingCategoryAccountResponse })
  @ApiResponse({
    status: 400,
    description: 'Compte incompatible, hors plan, inactif ou non imputable',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({
    status: 404,
    description: 'Catégorie hors périmètre ou absente',
  })
  @ApiResponse({
    status: 409,
    description: 'Une catégorie inactive ne peut pas être configurée',
  })
  async set(
    @CurrentContext() ctx: RequestContext,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body(new ZodValidationPipe(SetAccountingCategoryAccountSchema))
    body: SetAccountingCategoryAccountDto,
  ): Promise<AccountingCategoryAccountResponse> {
    return this.service.set(ctx, categoryId, body);
  }

  /**
   * Retire la correspondance propre à l'organisation sans supprimer la
   * catégorie de référence ou son compte du plan.
   *
   * Une nouvelle requête sur un mapping déjà absent reste un succès; le
   * service retourne `204` dès lors que la catégorie est visible.
   *
   * @param ctx Contexte authentifié avec l'organisation courante.
   * @param categoryId UUID de la catégorie à réinitialiser.
   * @returns Aucun contenu après suppression effective ou idempotente.
   */
  @Delete(':categoryId')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Retirer la correspondance d’une catégorie',
    description:
      'Supprime uniquement la personnalisation de cette organisation; les suggestions de la catégorie système restent disponibles.',
  })
  @ApiParam({ name: 'categoryId', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 204, description: 'Correspondance retirée' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({
    status: 404,
    description: 'Catégorie hors périmètre ou absente',
  })
  async clear(
    @CurrentContext() ctx: RequestContext,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ): Promise<void> {
    await this.service.clear(ctx, categoryId);
  }
}

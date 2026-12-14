/**
 * Contrôleur d'administration des comptes globaux des plans comptables.
 *
 * Les comptes exposés ici ont `organization_id IS NULL` et sont donc des
 * références partagées, distinctes des sous-comptes créés par une
 * organisation. Toutes les mutations vérifient que le plan parent est encore
 * en brouillon; un plan validé et son arbre de comptes sont immuables par
 * l'API.
 *
 * Sécurité : `PlatformRoleGuard` est appliqué au contrôleur entier et chaque
 * handler exige la permission de référence plateforme centralisée. Le guard
 * de rôle plateforme et la permission sont deux contrôles complémentaires.
 * Les UUID de chemin, les corps et les filtres sont validés avant délégation;
 * l'intercepteur global exige une clé d'idempotence sur les mutations.
 *
 * Dépendances :
 *   - NestJS pour le routage, la validation et l'injection;
 *   - Swagger et les contrats de `ledger-accounts.dto.ts`;
 *   - `LedgerAccountsService` pour les transitions de plan et les règles
 *     hiérarchiques;
 *   - `PlatformRoleGuard` et `LEDGER_PERMISSIONS` pour la protection HTTP.
 *
 * Ressources DB indirectes : `account_plans`, `ledger_accounts`.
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
  CreatePlatformLedgerAccountRequest,
  CreatePlatformLedgerAccountSchema,
  ListPlatformLedgerAccountsQueryDto,
  ListPlatformLedgerAccountsQuerySchema,
  ListPlatformLedgerAccountsResponseDto,
  PlatformLedgerAccountResponse,
  UpdatePlatformLedgerAccountRequest,
  UpdatePlatformLedgerAccountSchema,
  type CreatePlatformLedgerAccountDto,
  type ListPlatformLedgerAccountsQuery,
  type UpdatePlatformLedgerAccountDto,
} from './accounts.dto';
import { LedgerAccountsService } from './accounts.service';

/**
 * Expose les opérations plateforme sur les comptes globaux des plans.
 */
@ApiTags('platform/ledger/accounts')
@ApiCookieAuth('sessionCookie')
@Controller('platform/ledger/accounts')
@UseGuards(PlatformRoleGuard)
export class PlatformLedgerAccountsController {
  /**
   * Injecte le service partagé de comptes globaux et organisationnels.
   *
   * @param service Service applicatif chargé des préconditions de brouillon.
   */
  constructor(private readonly service: LedgerAccountsService) {}

  /**
   * Recherche les comptes globaux, tous plans ou dans un plan donné.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres stricts et pagination keyset validés.
   * @returns Page des comptes avec informations de plan et curseur suivant.
   */
  @Get()
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Lister les comptes globaux de tous les plans',
    description:
      'Retourne tous les comptes globaux avec leur plan parent; le filtre planId est facultatif.',
  })
  @ApiQuery({ type: ListPlatformLedgerAccountsQueryDto })
  @ApiResponse({ status: 200, type: ListPlatformLedgerAccountsResponseDto })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListPlatformLedgerAccountsQuerySchema))
    query: ListPlatformLedgerAccountsQuery,
  ): Promise<ListPlatformLedgerAccountsResponseDto> {
    return this.service.listForPlatform(ctx, query);
  }

  /**
   * Consulte un compte global et les données de son plan parent.
   *
   * @param ctx Contexte de requête de l'opérateur.
   * @param id UUID du compte global.
   * @returns Compte enrichi du code et du nom du plan.
   */
  @Get(':id')
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({ summary: 'Consulter un compte global et son plan parent' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PlatformLedgerAccountResponse })
  @ApiResponse({ status: 404, description: 'Compte introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformLedgerAccountResponse> {
    return this.service.findForPlatform(ctx, id);
  }

  /**
   * Ajoute un compte global à un plan en brouillon.
   *
   * Un parent nul est valide uniquement pour une racine dont le numéro
   * comporte un seul chiffre; sinon le numéro doit prolonger le parent actif
   * du même plan.
   *
   * @param ctx Contexte de l'opérateur créateur.
   * @param body Champs du compte et UUID du plan cible.
   * @returns Compte créé et enrichi des informations de plan.
   */
  @Post()
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Créer un compte global dans un plan en brouillon',
    description:
      'Le numéro doit être un sous-compte du compte parent du même plan. Le plan validé est immuable.',
  })
  @ApiBody({ type: CreatePlatformLedgerAccountRequest })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 201, type: PlatformLedgerAccountResponse })
  @ApiResponse({ status: 409, description: 'Plan immuable ou numéro utilisé' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreatePlatformLedgerAccountSchema))
    body: CreatePlatformLedgerAccountDto,
  ): Promise<PlatformLedgerAccountResponse> {
    return this.service.createForPlatform(ctx, body);
  }

  /**
   * Modifie un compte global tant que son plan reste en brouillon.
   *
   * @param ctx Contexte de l'opérateur.
   * @param id UUID du compte.
   * @param body Champs fournis à modifier; la cohérence numéro/parent est
   * vérifiée par le service.
   * @returns Compte actualisé.
   */
  @Patch(':id')
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @ApiOperation({
    summary: 'Modifier un compte global de son plan en brouillon',
    description:
      'Le numéro, la classe et le parent sont validés ensemble. Les comptes d’un plan validé sont immuables.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdatePlatformLedgerAccountRequest })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 200, type: PlatformLedgerAccountResponse })
  @ApiResponse({ status: 404, description: 'Compte introuvable' })
  @ApiResponse({ status: 409, description: 'Plan immuable ou parent invalide' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdatePlatformLedgerAccountSchema))
    body: UpdatePlatformLedgerAccountDto,
  ): Promise<PlatformLedgerAccountResponse> {
    return this.service.updateForPlatform(ctx, id, body);
  }

  /**
   * Supprime un compte global d'un plan en brouillon.
   *
   * La base refuse la suppression lorsqu'une relation ou une clé étrangère
   * utilise encore le compte.
   *
   * @param ctx Contexte de l'opérateur.
   * @param id UUID du compte global.
   * @returns Promesse résolue sans corps de réponse.
   */
  @Delete(':id')
  @RequirePermission(LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un compte global de son plan en brouillon',
    description:
      'La suppression est refusée par les clés étrangères si le compte est déjà référencé.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 204, description: 'Compte supprimé' })
  @ApiResponse({ status: 404, description: 'Compte introuvable' })
  @ApiResponse({ status: 409, description: 'Plan validé ou compte référencé' })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.deleteForPlatform(ctx, id);
  }
}

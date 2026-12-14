/**
 * Rôle : Contrôleur self-service `/v1/me/mfa/factors` — gestion par
 * l'utilisateur de ses propres facteurs MFA (TOTP uniquement en Phase 3).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/mfa-factors/mfa-factors.service.ts`
 *   - `apps/api/src/features/auth/mfa-factors/mfa-factors.dto.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *   - `apps/api/src/common/guards/session.guard.ts` (global, via APP_GUARD)
 *
 * Ressources DB touchées : `mfa_factors`, `mfa_recovery_codes` (via
 * les services).
 *
 * À implémenter :
 *   - `GET    /`               → liste des facteurs (incl. révoqués ?)
 *   - `POST   /`               → enrôlement TOTP (one-shot : secret + QR
 *                                + recovery codes)
 *   - `POST   /:id/confirm`    → confirmation après 1er code TOTP
 *   - `DELETE /:id`            → révocation (+ suppression des codes
 *                                de secours si TOTP)
 *
 * À respecter :
 *   - **Aucun `@Public()`** — toutes les routes exigent une session.
 *   - Pas de `OrganizationGuard` ni `PermissionsGuard` : MFA est
 *     self-service (user-scoped), pas org-scoped. SessionGuard (global)
 *     suffit.
 *   - `ctx.userId` toujours non-null (garanti par SessionGuard).
 *   - OpenAPI : `@ApiCookieAuth('sessionCookie')`, `@ApiOperation`,
 *     `@ApiResponse`, `@ApiParam`.
 *   - Les erreurs remontent au `ProblemDetailsFilter` → problem+json.
 *
 * Migration d'origine : 0019_channels_security
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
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
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  ConfirmTotpRequest,
  ConfirmTotpSchema,
  EnrollTotpRequest,
  EnrollTotpResponseDto,
  EnrollTotpSchema,
  ListMfaFactorsQuerySchema,
  MfaFactorResponseDto,
  RevokeMfaFactorRequest,
  RevokeMfaFactorSchema,
  type ConfirmTotpDto,
  type EnrollTotpDto,
  type ListMfaFactorsQuery,
  type RevokeMfaFactorDto,
} from './mfa-factors.dto';
import { MfaFactorsService } from './mfa-factors.service';
import { MfaEnrollUseCase } from '../use-cases/mfa-enroll.use-case';

@ApiTags('me/mfa/factors')
@ApiCookieAuth('sessionCookie')
@Controller('me/mfa/factors')
export class MfaFactorsController {
  constructor(
    private readonly factors: MfaFactorsService,
    private readonly enrollUseCase: MfaEnrollUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LISTE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les facteurs MFA de l'utilisateur courant.
   */
  @Get()
  @ApiOperation({
    summary: 'Liste des facteurs MFA',
    description:
      'Retourne les facteurs MFA de l’utilisateur (actifs par défaut, ' +
      'ou tous avec `includeRevoked=true`).',
  })
  @ApiQuery({
    name: 'includeRevoked',
    required: false,
    type: Boolean,
    description: 'Inclure l’historique des facteurs révoqués.',
  })
  @ApiResponse({
    status: 200,
    type: MfaFactorResponseDto,
    isArray: true,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListMfaFactorsQuerySchema))
    query: ListMfaFactorsQuery,
  ): Promise<MfaFactorResponseDto[]> {
    return this.factors.listForUser(ctx, ctx.userId!, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENRÔLEMENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enrôle un facteur TOTP pour l'utilisateur courant.
   *
   * Délègue à `MfaEnrollUseCase` qui enrichit l'URI `otpauth://` avec
   * l'email réel de l'utilisateur (au lieu d'un UUID brut). Le service
   * sous-jacent gère l'unicité (409 si TOTP confirmé existant) et la
   * génération des codes de secours.
   */
  @Post()
  @ApiOperation({
    summary: 'Enrôler un facteur TOTP',
    description:
      'Génère un secret TOTP et 10 codes de secours, à afficher à ' +
      'l’utilisateur. Le facteur reste non confirmé jusqu’à ' +
      '`POST /:id/confirm` avec un premier code valide.',
  })
  @ApiBody({ type: EnrollTotpRequest })
  @ApiResponse({ status: 201, type: EnrollTotpResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 409, description: 'TOTP déjà enrôlé' })
  async enroll(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(EnrollTotpSchema)) body: EnrollTotpDto,
  ): Promise<EnrollTotpResponseDto> {
    return this.enrollUseCase.execute(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CONFIRMATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Confirme un facteur TOTP après un premier code valide.
   */
  @Post(':id/confirm')
  @ApiOperation({
    summary: 'Confirmer un facteur TOTP',
    description:
      'Vérifie le premier code TOTP généré par l’authenticator de ' +
      'l’utilisateur, puis marque le facteur comme actif.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConfirmTotpRequest })
  @ApiResponse({ status: 200, type: MfaFactorResponseDto })
  @ApiResponse({ status: 400, description: 'Code TOTP invalide' })
  @ApiResponse({ status: 404, description: 'Facteur introuvable' })
  async confirm(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ConfirmTotpSchema)) body: ConfirmTotpDto,
  ): Promise<MfaFactorResponseDto> {
    return this.factors.confirmTotp(ctx, ctx.userId!, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RÉVOCATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque un facteur MFA.
   *
   * Si le facteur est TOTP, ses codes de secours restants sont supprimés.
   */
  @Delete(':id')
  @ApiOperation({
    summary: 'Révoquer un facteur MFA',
    description:
      'Révoque le facteur. Si c’est un TOTP, ses codes de secours ' +
      'sont supprimés dans la foulée.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RevokeMfaFactorRequest, required: false })
  @ApiResponse({ status: 200, type: MfaFactorResponseDto })
  @ApiResponse({ status: 404, description: 'Facteur introuvable' })
  async revoke(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(RevokeMfaFactorSchema))
    body: RevokeMfaFactorDto,
  ): Promise<MfaFactorResponseDto> {
    return this.factors.revoke(ctx, ctx.userId!, id, body);
  }
}

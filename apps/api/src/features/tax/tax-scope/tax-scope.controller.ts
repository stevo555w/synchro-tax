import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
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
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import {
  PlatformTaxScopeResponseDto,
  SetPlatformTaxScopeRequest,
  SetPlatformTaxScopeSchema,
  type SetPlatformTaxScopeDto,
} from './tax-scope.dto';
import { SetPlatformTaxScopeUseCase } from './set-tax-scope.use-case';

@ApiTags('me/tax-scope')
@ApiCookieAuth('sessionCookie')
@Controller('me/tax-scope')
@UseGuards(PlatformRoleGuard)
export class PlatformTaxScopeController {
  constructor(private readonly setTaxScope: SetPlatformTaxScopeUseCase) {}

  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Lire le périmètre fiscal de la session',
    description:
      'Retourne le pays fiscal actif de la session et la portée fixe de ' +
      'l’affectation de rôle plateforme.',
  })
  @ApiResponse({ status: 200, type: PlatformTaxScopeResponseDto })
  @ApiResponse({ status: 403, description: 'Permission fiscale absente.' })
  get(
    @CurrentContext() ctx: RequestContext,
  ): Promise<PlatformTaxScopeResponseDto> {
    return this.setTaxScope.get(ctx);
  }

  @Patch()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Changer le périmètre fiscal de la session',
    description:
      'Les validateurs supranationaux peuvent choisir un pays ou le périmètre ' +
      'global. Une affectation limitée à un pays ne peut pas être élargie.',
  })
  @ApiBody({ type: SetPlatformTaxScopeRequest })
  @ApiResponse({ status: 200, type: PlatformTaxScopeResponseDto })
  @ApiResponse({ status: 400, description: 'Pays absent ou désactivé.' })
  @ApiResponse({ status: 403, description: 'Pays hors périmètre attribué.' })
  async set(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(SetPlatformTaxScopeSchema))
    body: SetPlatformTaxScopeDto,
  ): Promise<PlatformTaxScopeResponseDto> {
    return this.setTaxScope.set(ctx, body);
  }
}

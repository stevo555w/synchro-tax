import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  PlatformTaxScopeResponseDto,
  SetPlatformTaxScopeDto,
} from './tax-scope.dto';
import {
  PlatformTaxScopeRepository,
  type PlatformTaxScopeAccessRow,
} from './tax-scope.repository';

@Injectable()
export class SetPlatformTaxScopeUseCase {
  constructor(private readonly repository: PlatformTaxScopeRepository) {}

  async get(ctx: RequestContext): Promise<PlatformTaxScopeResponseDto> {
    const access = await this.requireAccess(ctx);
    return this.toResponse(ctx.taxCountryCode ?? null, access);
  }

  async set(
    ctx: RequestContext,
    input: SetPlatformTaxScopeDto,
  ): Promise<PlatformTaxScopeResponseDto> {
    const access = await this.requireAccess(ctx);
    if (
      access.assignedCountryCode !== null &&
      access.assignedCountryCode !== input.countryCode
    ) {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/forbidden',
        title: 'Pays fiscal imposé',
        status: 403,
        detail:
          'Cette affectation ne permet de gérer que le pays qui lui est associé.',
        code: 'tax.scope_country_forbidden',
      });
    }

    if (
      input.countryCode !== null &&
      !(await this.repository.isEnabledCountry(ctx, input.countryCode))
    ) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Pays indisponible',
        status: 400,
        detail: 'Le pays demandé est absent ou désactivé.',
        code: 'tax.scope_country_unavailable',
      });
    }

    const { userId, sessionId } = ctx;
    if (!userId || !sessionId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-session-required',
        title: 'Session requise',
        status: 401,
        code: 'auth.session_required',
      });
    }

    const countryCode = await this.repository.setCurrentCountry(
      ctx,
      userId,
      sessionId,
      input.countryCode,
    );
    if (countryCode === undefined) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-session-required',
        title: 'Session requise',
        status: 401,
        detail: 'La session courante est absente, expirée ou révoquée.',
        code: 'auth.session_required',
      });
    }

    return this.toResponse(countryCode, access);
  }

  private async requireAccess(
    ctx: RequestContext,
  ): Promise<PlatformTaxScopeAccessRow> {
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'SetPlatformTaxScopeUseCase : userId manquant (SessionGuard ?)',
      );
    }
    const access = await this.repository.findAccessForUser(ctx, ctx.userId);
    if (!access?.canValidateTax) {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/forbidden',
        title: 'Accès fiscal refusé',
        status: 403,
        code: 'tax.scope_access_forbidden',
      });
    }
    return access;
  }

  private toResponse(
    countryCode: string | null,
    access: PlatformTaxScopeAccessRow,
  ): PlatformTaxScopeResponseDto {
    return {
      countryCode,
      assignedCountryCode: access.assignedCountryCode,
      roleCode: access.roleCode,
      canSelectCountry: access.assignedCountryCode === null,
    };
  }
}

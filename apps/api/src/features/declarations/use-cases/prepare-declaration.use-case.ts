import { BadRequestException, Injectable } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import { DeclarationCasesRepository } from '../declaration-cases/declaration-cases.repository';

export interface PrepareDeclarationInput {
  organizationId: string;
  userId: string;
  declarationId: string;
  calculationId: string;
}

@Injectable()
export class PrepareDeclarationUseCase {
  constructor(private readonly cases: DeclarationCasesRepository) {}
  execute(ctx: TenantContext, input: PrepareDeclarationInput) {
    if (!input.calculationId)
      throw new BadRequestException('A fiscal calculation is required');
    return this.cases.transition(
      ctx,
      input.organizationId,
      input.declarationId,
      input.userId,
      'prepared',
      {
        calculation_id: input.calculationId,
        prepared_by: input.userId,
        prepared_at: new Date().toISOString(),
      },
    );
  }
}

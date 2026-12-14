import { Injectable } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import type { AmendDeclarationDto } from '../declaration-cases/declaration-cases.dto';
import { DeclarationCasesRepository } from '../declaration-cases/declaration-cases.repository';

export interface AmendDeclarationInput {
  organizationId: string;
  userId: string;
  declarationId: string;
  amendment: AmendDeclarationDto;
}

@Injectable()
export class AmendDeclarationUseCase {
  constructor(private readonly cases: DeclarationCasesRepository) {}
  execute(ctx: TenantContext, input: AmendDeclarationInput) {
    return this.cases.createAmendment(
      ctx,
      input.organizationId,
      input.userId,
      input.declarationId,
      input.amendment,
    );
  }
}

import { ConflictException, Injectable } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import { DeclarationCasesRepository } from '../declaration-cases/declaration-cases.repository';

export interface ApproveDeclarationInput {
  organizationId: string;
  userId: string;
  declarationId: string;
  note?: string;
}

@Injectable()
export class ApproveDeclarationUseCase {
  constructor(private readonly cases: DeclarationCasesRepository) {}
  async execute(ctx: TenantContext, input: ApproveDeclarationInput) {
    const declaration = await this.cases.findById(
      ctx,
      input.organizationId,
      input.declarationId,
    );
    if (!declaration)
      throw new ConflictException('Declaration is unavailable for review');
    if (declaration.prepared_by === input.userId)
      throw new ConflictException(
        'The preparer cannot approve the same declaration',
      );
    return this.cases.transition(
      ctx,
      input.organizationId,
      input.declarationId,
      input.userId,
      'ready',
      {
        reviewed_by: input.userId,
        reviewed_at: new Date().toISOString(),
        review_note: input.note ?? null,
      },
      input.note,
    );
  }
}

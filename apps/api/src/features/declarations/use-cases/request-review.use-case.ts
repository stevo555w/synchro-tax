import { Injectable } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import { DeclarationCasesRepository } from '../declaration-cases/declaration-cases.repository';

export interface RequestReviewInput {
  organizationId: string;
  userId: string;
  declarationId: string;
  note?: string;
}

@Injectable()
export class RequestReviewUseCase {
  constructor(private readonly cases: DeclarationCasesRepository) {}
  execute(ctx: TenantContext, input: RequestReviewInput) {
    return this.cases.transition(
      ctx,
      input.organizationId,
      input.declarationId,
      input.userId,
      'awaiting_review',
      { review_note: input.note ?? null },
      input.note,
    );
  }
}

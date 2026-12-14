import { Injectable } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import { DeclarationReviewFlagsRepository } from '../declaration-review-flags/declaration-review-flags.repository';

export interface ResolveReviewFlagInput {
  organizationId: string;
  userId: string;
  flagId: string;
  note?: string;
  declarationId?: string;
}

@Injectable()
export class ResolveReviewFlagUseCase {
  constructor(private readonly flags: DeclarationReviewFlagsRepository) {}
  execute(ctx: TenantContext, input: ResolveReviewFlagInput) {
    return this.flags.resolve(
      ctx,
      input.organizationId,
      input.flagId,
      input.userId,
      input.note,
      input.declarationId,
    );
  }
}

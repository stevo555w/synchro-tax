import { BadRequestException, Injectable } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import { DeclarationCasesRepository } from '../declaration-cases/declaration-cases.repository';

export interface RecordConfirmationInput {
  organizationId: string;
  userId: string;
  declarationId: string;
  externalReference: string;
}

@Injectable()
export class RecordConfirmationUseCase {
  constructor(private readonly cases: DeclarationCasesRepository) {}
  execute(ctx: TenantContext, input: RecordConfirmationInput) {
    if (!input.externalReference.trim())
      throw new BadRequestException('An authority reference is required');
    return this.cases.transition(
      ctx,
      input.organizationId,
      input.declarationId,
      input.userId,
      'accepted',
      {
        external_reference: input.externalReference.trim(),
        external_confirmed_at: new Date().toISOString(),
        confirmation_source: 'manual_proof',
      },
      'Manual acceptance recorded',
    );
  }

  reject(ctx: TenantContext, input: RecordConfirmationInput) {
    if (!input.externalReference.trim())
      throw new BadRequestException('A rejection reason is required');
    return this.cases.transition(
      ctx,
      input.organizationId,
      input.declarationId,
      input.userId,
      'rejected',
      {
        rejection_reason: input.externalReference.trim(),
      },
      input.externalReference.trim(),
    );
  }
}

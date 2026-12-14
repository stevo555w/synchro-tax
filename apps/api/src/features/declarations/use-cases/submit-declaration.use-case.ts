import { Injectable } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import { DeclarationCasesRepository } from '../declaration-cases/declaration-cases.repository';

export interface SubmitDeclarationInput {
  organizationId: string;
  userId: string;
  declarationId: string;
  idempotencyKey: string;
}

@Injectable()
export class SubmitDeclarationUseCase {
  constructor(private readonly cases: DeclarationCasesRepository) {}
  execute(ctx: TenantContext, input: SubmitDeclarationInput) {
    return this.cases.transition(
      ctx,
      input.organizationId,
      input.declarationId,
      input.userId,
      'submitting',
      {
        submission_mode: 'manual',
        submission_idempotency_key: input.idempotencyKey,
        submitted_by: input.userId,
      },
      'Manual submission requested',
    );
  }

  recordManualSubmission(
    ctx: TenantContext,
    input: Omit<SubmitDeclarationInput, 'idempotencyKey'> & {
      externalReference?: string;
    },
  ) {
    return this.cases.transition(
      ctx,
      input.organizationId,
      input.declarationId,
      input.userId,
      'submitted',
      {
        submitted_at: new Date().toISOString(),
        external_reference: input.externalReference ?? null,
      },
      'Manual filing recorded',
    );
  }
}

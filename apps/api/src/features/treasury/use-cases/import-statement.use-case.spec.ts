import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { DocumentIntelligenceClient } from '../../documents/services/document-intelligence.client';
import type { ImportBatchesRepository } from '../import-batches/import-batches.repository';
import type { FinancialAccountsRepository } from '../financial-accounts/financial-accounts.repository';
import { ImportStatementUseCase } from './import-statement.use-case';

const context: RequestContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
  permissions: new Set(['accounting.write']),
  user: null,
  sessionId: 'session-id',
  membershipId: 'membership-id',
  correlationId: 'correlation-id',
  rateLimitPolicy: null,
};

const statement = {
  detectedFormat: 'csv' as const,
  columns: ['date', 'label', 'amount'],
  currency: 'XAF',
  proposals: [
    {
      date: '2026-03-10',
      label: 'Vente comptoir',
      amount: '1250.00',
      direction: 'in' as const,
      fingerprint: `sha256:${'a'.repeat(64)}`,
    },
  ],
  warnings: [],
};

describe('ImportStatementUseCase', () => {
  it('parse le relevé et persiste des propositions non appliquées', async () => {
    const accounts = {
      findById: vi.fn().mockResolvedValue({
        id: 'account-id',
        currency: 'XAF',
        closedAt: null,
      }),
    };
    const batches = {
      createStatementBatch: vi.fn().mockResolvedValue({ id: 'batch-id' }),
    };
    const documentIntelligence = {
      parseStatement: vi.fn().mockResolvedValue(statement),
    };
    const useCase = new ImportStatementUseCase(
      accounts as unknown as FinancialAccountsRepository,
      batches as unknown as ImportBatchesRepository,
      documentIntelligence as unknown as DocumentIntelligenceClient,
    );

    const result = await useCase.execute(context, {
      request: {
        financialAccountId: 'account-id',
        filename: 'releve.csv',
        mimeType: 'text/csv',
        contentBase64: 'ZGF0ZSxsYWJlbA==',
        dateFormat: 'DMY',
      },
      correlationId: context.correlationId,
      idempotencyKey: 'statement-import-001',
    });

    expect(documentIntelligence.parseStatement).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'XAF',
        dateFormat: 'DMY',
        correlationId: 'correlation-id',
        idempotencyKey: 'statement-import-001',
      }),
    );
    expect(batches.createStatementBatch).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      expect.objectContaining({
        financialAccountId: 'account-id',
        userId: 'user-id',
        statement,
      }),
    );
    expect(result).toMatchObject({
      batch: { id: 'batch-id' },
      detectedFormat: 'csv',
      proposalCount: 1,
      warnings: [],
    });
  });

  it('refuse un compte clôturé sans appeler le parseur', async () => {
    const accounts = {
      findById: vi.fn().mockResolvedValue({
        id: 'account-id',
        currency: 'XAF',
        closedAt: '2026-03-01T00:00:00.000Z',
      }),
    };
    const batches = { createStatementBatch: vi.fn() };
    const documentIntelligence = { parseStatement: vi.fn() };
    const useCase = new ImportStatementUseCase(
      accounts as unknown as FinancialAccountsRepository,
      batches as unknown as ImportBatchesRepository,
      documentIntelligence as unknown as DocumentIntelligenceClient,
    );

    await expect(
      useCase.execute(context, {
        request: {
          financialAccountId: 'account-id',
          filename: 'releve.csv',
          mimeType: 'text/csv',
          contentBase64: 'ZGF0ZSxsYWJlbA==',
        },
        correlationId: context.correlationId,
        idempotencyKey: 'statement-import-002',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(documentIntelligence.parseStatement).not.toHaveBeenCalled();
    expect(batches.createStatementBatch).not.toHaveBeenCalled();
  });

  it('refuse une requête sans utilisateur authentifié', async () => {
    const accounts = { findById: vi.fn() };
    const batches = { createStatementBatch: vi.fn() };
    const documentIntelligence = { parseStatement: vi.fn() };
    const useCase = new ImportStatementUseCase(
      accounts as unknown as FinancialAccountsRepository,
      batches as unknown as ImportBatchesRepository,
      documentIntelligence as unknown as DocumentIntelligenceClient,
    );

    await expect(
      useCase.execute(
        { ...context, userId: null },
        {
          request: {
            financialAccountId: 'account-id',
            filename: 'releve.csv',
            mimeType: 'text/csv',
            contentBase64: 'ZGF0ZSxsYWJlbA==',
          },
          correlationId: context.correlationId,
          idempotencyKey: 'statement-import-003',
        },
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(accounts.findById).not.toHaveBeenCalled();
  });
});

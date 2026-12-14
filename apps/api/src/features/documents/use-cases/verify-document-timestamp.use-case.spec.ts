/**
 * Rôle : vérifie que seul un jeton cryptographiquement valide reçoit
 * `verified_at` et qu'une vérification déjà enregistrée est idempotente.
 */

import { UnprocessableEntityException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import { DocumentTimestampsRepository } from '../document-timestamps/document-timestamps.repository';
import { DocumentIntelligenceClient } from '../services/document-intelligence.client';
import { VerifyDocumentTimestampUseCase } from './verify-document-timestamp.use-case';

const USER_ID = '123e4567-e89b-42d3-a456-426614174000';
const ORG_ID = '123e4567-e89b-42d3-b456-426614174001';
const DOC_ID = '123e4567-e89b-42d3-a456-426614174002';
const PROOF_ID = '123e4567-e89b-42d3-a456-426614174003';
const VERIFIED_AT = new Date('2026-12-03T11:00:00.000Z');
const ctx: RequestContext = {
  userId: USER_ID,
  organizationIds: [ORG_ID],
  organizationId: ORG_ID,
  permissions: new Set(['documents.read']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: USER_ID,
  rateLimitPolicy: null,
};

function proof(verifiedAt: Date | null) {
  return {
    id: PROOF_ID,
    document_id: DOC_ID,
    authority: 'TSA CAMEROON',
    token: Buffer.from('proof'),
    verified_at: verifiedAt,
  };
}

describe('VerifyDocumentTimestampUseCase', () => {
  const documents = { findById: vi.fn() };
  const timestamps = {
    findById: vi.fn(),
    markVerified: vi.fn(),
  };
  const intelligence = { verifyTimestamp: vi.fn() };
  let useCase: VerifyDocumentTimestampUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new VerifyDocumentTimestampUseCase(
      documents as unknown as DocumentsRepository,
      timestamps as unknown as DocumentTimestampsRepository,
      intelligence as unknown as DocumentIntelligenceClient,
    );
    documents.findById.mockResolvedValue({
      id: DOC_ID,
      sha256: 'a'.repeat(64),
      scan_status: 'clean',
    });
    timestamps.findById.mockResolvedValue(proof(null));
    intelligence.verifyTimestamp.mockResolvedValue({
      valid: true,
      verifiedAt: VERIFIED_AT.toISOString(),
    });
    timestamps.markVerified.mockResolvedValue(proof(VERIFIED_AT));
  });

  it('enregistre la première date après vérification réussie', async () => {
    await expect(
      useCase.execute(ctx, {
        documentId: DOC_ID,
        timestampId: PROOF_ID,
        idempotencyKey: 'verify-proof-key',
      }),
    ).resolves.toEqual({
      timestampId: PROOF_ID,
      valid: true,
      verifiedAt: VERIFIED_AT.toISOString(),
    });
    expect(timestamps.markVerified).toHaveBeenCalledWith(
      ctx,
      DOC_ID,
      PROOF_ID,
      VERIFIED_AT,
    );
  });

  it('ne modifie pas une preuve si le TSA la déclare invalide', async () => {
    intelligence.verifyTimestamp.mockResolvedValue({ valid: false });

    await expect(
      useCase.execute(ctx, {
        documentId: DOC_ID,
        timestampId: PROOF_ID,
        idempotencyKey: 'verify-proof-key',
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(timestamps.markVerified).not.toHaveBeenCalled();
  });

  it('rejoue une vérification déjà inscrite sans appel réseau', async () => {
    timestamps.findById.mockResolvedValue(proof(VERIFIED_AT));

    await expect(
      useCase.execute(ctx, {
        documentId: DOC_ID,
        timestampId: PROOF_ID,
        idempotencyKey: 'verify-proof-key',
      }),
    ).resolves.toMatchObject({ valid: true });
    expect(intelligence.verifyTimestamp).not.toHaveBeenCalled();
  });
});

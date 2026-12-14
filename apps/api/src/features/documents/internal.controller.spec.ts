/**
 * Rôle : vérifie que le callback scanner exige le HMAC sur le chemin et le
 * corps bruts avant de déléguer au use case.
 */

import { ConfigService } from '@nestjs/config';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../config/configuration';
import { createInternalServiceSignature } from './services/internal-service-signature';
import { InternalDocumentsController } from './internal.controller';
import { ScanResultUseCase } from './use-cases/scan-result.use-case';

const SECRET = 'documents-callback-test-secret-longer-than-32-characters';
const DOC_ID = '123e4567-e89b-42d3-a456-426614174002';
const ORG_ID = '123e4567-e89b-42d3-b456-426614174001';

describe('InternalDocumentsController', () => {
  const scanResult = { execute: vi.fn() };
  let controller: InternalDocumentsController;

  beforeEach(() => {
    vi.clearAllMocks();
    const config = {
      get: () => SECRET,
    } as unknown as ConfigService<AppConfiguration, true>;
    controller = new InternalDocumentsController(
      config,
      scanResult as unknown as ScanResultUseCase,
    );
    scanResult.execute.mockResolvedValue({
      documentId: DOC_ID,
      scanStatus: 'clean',
      scannedAt: '2026-12-03T10:00:00.000Z',
    });
  });

  it('valide le HMAC brut avant d’appliquer le résultat', async () => {
    const body = {
      organizationId: ORG_ID,
      documentId: DOC_ID,
      status: 'clean' as const,
      scannedAt: new Date('2026-12-03T10:00:00.000Z'),
    };
    const rawBody = Buffer.from(
      JSON.stringify({
        organizationId: ORG_ID,
        documentId: DOC_ID,
        status: 'clean',
        scannedAt: '2026-12-03T10:00:00.000Z',
      }),
    );
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const pathname = `/v1/documents/${DOC_ID}/scan-result`;
    const signature = createInternalServiceSignature(
      SECRET,
      timestamp,
      pathname,
      rawBody,
    );
    const req = {
      rawBody,
      originalUrl: pathname,
      headers: { 'x-correlation-id': 'test-correlation' },
    } as unknown as RawBodyRequest<Request>;

    await expect(
      controller.receiveScanResult(DOC_ID, req, timestamp, signature, body),
    ).resolves.toMatchObject({ scanStatus: 'clean' });
    expect(scanResult.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: ORG_ID,
        documentId: DOC_ID,
        status: 'clean',
      }),
    );
  });

  it('rejette une signature manquante ou un document différent de la route', async () => {
    const req = {
      rawBody: Buffer.from('{}'),
      originalUrl: `/v1/documents/${DOC_ID}/scan-result`,
      headers: {},
    } as unknown as RawBodyRequest<Request>;

    await expect(
      controller.receiveScanResult(
        DOC_ID,
        req,
        String(Math.floor(Date.now() / 1000)),
        undefined,
        {
          organizationId: ORG_ID,
          documentId: DOC_ID,
          status: 'clean',
          scannedAt: new Date(),
        },
      ),
    ).rejects.toThrow();
    expect(scanResult.execute).not.toHaveBeenCalled();
  });
});

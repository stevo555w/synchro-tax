/**
 * Rôle : vérifie la signature inter-service, la comparaison stricte du corps
 * brut et la fenêtre anti-rejeu utilisée par les callbacks FastAPI.
 *
 * Dépend de : `./internal-service-signature.ts`.
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 */

import { describe, expect, it } from 'vitest';

import {
  createInternalServiceSignature,
  INTERNAL_SIGNATURE_MAX_AGE_SECONDS,
  verifyInternalServiceSignature,
} from './internal-service-signature';

const SECRET = 'documents-test-hmac-secret-longer-than-32-characters';
const TIMESTAMP = '1796300000';
const PATH = '/v1/documents/scan';
const BODY = Buffer.from('{"documentId":"doc-1"}', 'utf8');

describe('internal-service-signature', () => {
  it('vérifie la signature des octets exacts et du chemin', () => {
    const signature = createInternalServiceSignature(
      SECRET,
      TIMESTAMP,
      PATH,
      BODY,
    );

    expect(
      verifyInternalServiceSignature({
        secret: SECRET,
        timestamp: TIMESTAMP,
        pathname: PATH,
        rawBody: BODY,
        signature,
        nowMs: Number(TIMESTAMP) * 1000,
      }),
    ).toBe(true);

    expect(
      verifyInternalServiceSignature({
        secret: SECRET,
        timestamp: TIMESTAMP,
        pathname: `${PATH}/other`,
        rawBody: BODY,
        signature,
        nowMs: Number(TIMESTAMP) * 1000,
      }),
    ).toBe(false);
  });

  it('refuse une signature expirée, un corps absent ou des octets altérés', () => {
    const signature = createInternalServiceSignature(
      SECRET,
      TIMESTAMP,
      PATH,
      BODY,
    );

    expect(
      verifyInternalServiceSignature({
        secret: SECRET,
        timestamp: TIMESTAMP,
        pathname: PATH,
        rawBody: BODY,
        signature,
        nowMs:
          (Number(TIMESTAMP) + 2 * 60 * INTERNAL_SIGNATURE_MAX_AGE_SECONDS) *
          1000,
      }),
    ).toBe(false);

    expect(
      verifyInternalServiceSignature({
        secret: SECRET,
        timestamp: TIMESTAMP,
        pathname: PATH,
        rawBody: Buffer.from('{"documentId":"doc-2"}', 'utf8'),
        signature,
        nowMs: Number(TIMESTAMP) * 1000,
      }),
    ).toBe(false);

    expect(
      verifyInternalServiceSignature({
        secret: SECRET,
        timestamp: TIMESTAMP,
        pathname: PATH,
        rawBody: undefined,
        signature,
        nowMs: Number(TIMESTAMP) * 1000,
      }),
    ).toBe(false);
  });
});

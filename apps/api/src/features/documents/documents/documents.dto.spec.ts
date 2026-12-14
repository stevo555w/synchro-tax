/**
 * Rôle : vérifie les frontières DTO upload/liste et empêche qu'un client
 * injecte des identifiants tenant ou métadonnées serveur.
 */

import { describe, expect, it } from 'vitest';

import {
  ListDocumentsQuerySchema,
  UploadDocumentFieldsSchema,
} from './documents.dto';

describe('documents DTOs', () => {
  it('interprète explicitement les booléens multipart', () => {
    expect(UploadDocumentFieldsSchema.parse({ kind: 'receipt' })).toEqual({
      kind: 'receipt',
      allowDuplicate: false,
    });
    expect(
      UploadDocumentFieldsSchema.parse({
        kind: 'receipt',
        allowDuplicate: 'true',
      }).allowDuplicate,
    ).toBe(true);
    expect(
      UploadDocumentFieldsSchema.parse({
        kind: 'receipt',
        allowDuplicate: 'false',
      }).allowDuplicate,
    ).toBe(false);
  });

  it('refuse une organisation ou des métadonnées contrôlées par le serveur', () => {
    expect(() =>
      UploadDocumentFieldsSchema.parse({
        kind: 'receipt',
        organizationId: '123e4567-e89b-42d3-a456-426614174000',
      }),
    ).toThrow();
  });

  it('valide les filtres précis et les limites de pagination', () => {
    expect(
      ListDocumentsQuerySchema.parse({
        limit: '25',
        scanStatus: 'clean',
        sha256: 'a'.repeat(64),
      }),
    ).toMatchObject({ limit: 25, scanStatus: 'clean' });

    expect(() => ListDocumentsQuerySchema.parse({ limit: '201' })).toThrow();
    expect(() => ListDocumentsQuerySchema.parse({ sha256: 'ABC' })).toThrow();
  });
});

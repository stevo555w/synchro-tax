/**
 * Rôle : teste le discriminant cible des rattachements et les exigences du
 * filtre de liste.
 */

import { describe, expect, it } from 'vitest';

import {
  CreateDocumentLinkSchema,
  ListDocumentLinksQuerySchema,
} from './document-links.dto';

const TARGET_ID = '123e4567-e89b-42d3-a456-426614174000';

describe('document-links DTOs', () => {
  it('accepte une cible UUID ou le profil sans targetId', () => {
    expect(
      CreateDocumentLinkSchema.parse({
        targetType: 'invoice',
        targetId: TARGET_ID,
      }),
    ).toEqual({ targetType: 'invoice', targetId: TARGET_ID });
    expect(
      CreateDocumentLinkSchema.parse({
        targetType: 'organization_profile',
      }),
    ).toEqual({ targetType: 'organization_profile' });
  });

  it('refuse les cibles incomplètes, supplémentaires ou ambiguës', () => {
    expect(() =>
      CreateDocumentLinkSchema.parse({ targetType: 'invoice' }),
    ).toThrow();
    expect(() =>
      CreateDocumentLinkSchema.parse({
        targetType: 'organization_profile',
        targetId: TARGET_ID,
      }),
    ).toThrow();
    expect(() =>
      CreateDocumentLinkSchema.parse({
        targetType: 'invoice',
        targetId: TARGET_ID,
        organizationId: TARGET_ID,
      }),
    ).toThrow();
  });

  it('exige un id de cible pour les listes autres que le profil', () => {
    expect(() =>
      ListDocumentLinksQuerySchema.parse({ targetType: 'invoice' }),
    ).toThrow();
    expect(
      ListDocumentLinksQuerySchema.parse({
        targetType: 'organization_profile',
      }),
    ).toMatchObject({ targetType: 'organization_profile', limit: 50 });
  });
});

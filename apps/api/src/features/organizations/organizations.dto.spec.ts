import { describe, expect, it } from 'vitest';

import {
  CreateOrganizationSchema,
  MAX_ORGANIZATION_SECTOR_LENGTH,
  UpdateOrganizationBrandingSchema,
  UpdateOrganizationSchema,
} from './organizations.dto';

describe('organization image URL validation', () => {
  it('accepts HTTPS image URLs and the local public Supabase Storage URL', () => {
    expect(
      UpdateOrganizationBrandingSchema.safeParse({
        logoUrl:
          'https://project.supabase.co/storage/v1/object/public/guc-organization-assets/logo.png',
      }).success,
    ).toBe(true);

    expect(
      UpdateOrganizationBrandingSchema.safeParse({
        logoUrl:
          'http://127.0.0.1:54321/storage/v1/object/public/guc-organization-assets/logo.png',
      }).success,
    ).toBe(true);
  });

  describe('organization sector length validation', () => {
    it('accepts sector text up to the API storage limit', () => {
      const sector = 'x'.repeat(MAX_ORGANIZATION_SECTOR_LENGTH);

      expect(
        CreateOrganizationSchema.safeParse({
          kind: 'legal_entity',
          legalName: 'Organisation test',
          countryCode: 'CM',
          baseCurrency: 'XAF',
          sector,
        }).success,
      ).toBe(true);
      expect(UpdateOrganizationSchema.safeParse({ sector }).success).toBe(true);
    });

    it('rejects sector text beyond the API storage limit', () => {
      const sector = 'x'.repeat(MAX_ORGANIZATION_SECTOR_LENGTH + 1);

      expect(
        CreateOrganizationSchema.safeParse({
          kind: 'legal_entity',
          legalName: 'Organisation test',
          countryCode: 'CM',
          baseCurrency: 'XAF',
          sector,
        }).success,
      ).toBe(false);
      expect(UpdateOrganizationSchema.safeParse({ sector }).success).toBe(
        false,
      );
    });
  });

  describe('organization tax registration', () => {
    const taxAuthorityId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const taxCentreId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const baseInput = {
      kind: 'legal_entity' as const,
      legalName: 'Organisation test',
      countryCode: 'CM',
      baseCurrency: 'XAF',
    };

    it('accepts fiscal authority and centre identifiers at creation', () => {
      expect(
        CreateOrganizationSchema.safeParse({
          ...baseInput,
          taxAuthorityId,
          taxCentreId,
        }).success,
      ).toBe(true);
    });

    it('rejects a tax centre without its authority', () => {
      expect(
        CreateOrganizationSchema.safeParse({
          ...baseInput,
          taxCentreId,
        }).success,
      ).toBe(false);
    });

    it('accepts multiple administrative links with exactly one primary', () => {
      expect(
        CreateOrganizationSchema.safeParse({
          ...baseInput,
          authorities: [
            {
              authorityId: taxAuthorityId,
              isPrimary: true,
              identifiers: [
                {
                  schemeCode: 'cm_niu',
                  value: 'M123456789012A',
                  isPrimary: true,
                },
              ],
            },
            {
              authorityId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
              isPrimary: false,
              identifiers: [
                {
                  schemeCode: 'cm_cnps',
                  value: '1234567890123',
                  isPrimary: true,
                },
              ],
            },
          ],
        }).success,
      ).toBe(true);
    });

    it('rejects multiple primary administrative links and mixed legacy fields', () => {
      expect(
        CreateOrganizationSchema.safeParse({
          ...baseInput,
          authorities: [
            { authorityId: taxAuthorityId, isPrimary: true },
            {
              authorityId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
              isPrimary: true,
            },
          ],
        }).success,
      ).toBe(false);

      expect(
        CreateOrganizationSchema.safeParse({
          ...baseInput,
          taxAuthorityId,
          authorities: [{ authorityId: taxAuthorityId, isPrimary: true }],
        }).success,
      ).toBe(false);
    });
  });

  it('rejects loopback URLs outside the public Supabase Storage bucket', () => {
    expect(
      UpdateOrganizationBrandingSchema.safeParse({
        logoUrl: 'http://localhost:3001/v1/organizations/assets/logo.png',
      }).success,
    ).toBe(false);
  });

  it('rejects HTTPS URLs that are not public Supabase Storage image URLs', () => {
    expect(
      UpdateOrganizationBrandingSchema.safeParse({
        logoUrl: 'https://cdn.example.com/organizations/logo.png',
      }).success,
    ).toBe(false);
  });
});

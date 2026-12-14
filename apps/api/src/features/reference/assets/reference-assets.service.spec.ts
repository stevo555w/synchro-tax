import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import {
  GUC_COUNTRY_ASSETS_BUCKET,
  GUC_IDENTIFIER_SCHEME_ASSETS_BUCKET,
  GUC_LOCALE_ASSETS_BUCKET,
  GUC_PRODUCT_CATEGORY_ASSETS_BUCKET,
  GUC_TAX_AUTHORITY_ASSETS_BUCKET,
  GUC_TAX_OBLIGATION_TYPE_ASSETS_BUCKET,
  type PublicAssetBucket,
  StorageService,
} from '../../../supabase/storage.service';
import {
  parseReferenceAssetResource,
  ReferenceAssetsService,
  type ReferenceAssetResource,
  type ReferenceImageFile,
} from './reference-assets.service';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const WEBP_SIGNATURE = Buffer.from('RIFF0000WEBP', 'ascii');
const ASSET_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_references']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeFile(
  overrides: Partial<ReferenceImageFile> = {},
): ReferenceImageFile {
  const buffer = overrides.buffer ?? PNG_SIGNATURE;
  return {
    originalname: 'logo.png',
    mimetype: 'image/png',
    buffer,
    size: buffer.length,
    ...overrides,
  };
}

interface Harness {
  storage: {
    upload: ReturnType<typeof vi.fn>;
    publicUrl: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: ReferenceAssetsService;
}

function createHarness(): Harness {
  const storage = {
    upload: vi.fn().mockResolvedValue(undefined),
    publicUrl: vi.fn().mockReturnValue('https://assets.example/logo.png'),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const service = new ReferenceAssetsService(
    storage as unknown as StorageService,
  );
  return { storage, service };
}

describe('parseReferenceAssetResource', () => {
  it.each([
    'countries',
    'locales',
    'tax-authorities',
    'identifier-schemes',
    'tax-obligation-types',
    'product-categories',
  ] as const)('accepts %s', (resource) => {
    expect(parseReferenceAssetResource(resource)).toBe(resource);
  });

  it('rejects resources that do not own a reference image bucket', () => {
    expect(() => parseReferenceAssetResource('organizations')).toThrow(
      BadRequestException,
    );
  });
});

describe('ReferenceAssetsService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('upload', () => {
    it.each([
      ['countries', GUC_COUNTRY_ASSETS_BUCKET],
      ['locales', GUC_LOCALE_ASSETS_BUCKET],
      ['tax-authorities', GUC_TAX_AUTHORITY_ASSETS_BUCKET],
      ['identifier-schemes', GUC_IDENTIFIER_SCHEME_ASSETS_BUCKET],
      ['tax-obligation-types', GUC_TAX_OBLIGATION_TYPE_ASSETS_BUCKET],
      ['product-categories', GUC_PRODUCT_CATEGORY_ASSETS_BUCKET],
    ] as const)(
      'uses the fixed %s bucket and resource-scoped key',
      async (resource: ReferenceAssetResource, bucket: PublicAssetBucket) => {
        const result = await h.service.upload(ctx, resource, makeFile());
        const [key, stream, options] = h.storage.upload.mock.calls[0];

        expect(key).toMatch(
          new RegExp(`^reference-assets/${resource}/[0-9a-f-]{36}$`),
        );
        expect(stream).toBeDefined();
        expect(options).toMatchObject({
          bucket,
          contentType: 'image/png',
          cacheControl: '31536000',
        });
        expect(h.storage.publicUrl).toHaveBeenCalledWith(key, bucket);
        expect(result).toMatchObject({
          id: expect.any(String),
          name: 'logo.png',
          size: PNG_SIGNATURE.length,
          mimeType: 'image/png',
          url: 'https://assets.example/logo.png',
        });
      },
    );

    it.each([
      ['image/jpeg', JPEG_SIGNATURE, 'image/jpeg'],
      ['image/jpg', JPEG_SIGNATURE, 'image/jpeg'],
      ['image/webp', WEBP_SIGNATURE, 'image/webp'],
    ])(
      'validates the binary signature for %s',
      async (mimetype, buffer, expectedMimeType) => {
        await h.service.upload(
          ctx,
          'countries',
          makeFile({ mimetype, buffer, size: buffer.length }),
        );

        expect(h.storage.upload.mock.calls[0][2]).toMatchObject({
          contentType: expectedMimeType,
        });
      },
    );

    it('sanitizes the original filename before returning it', async () => {
      const result = await h.service.upload(
        ctx,
        'countries',
        makeFile({ originalname: 'C:\\private\\logo\u0000.png' }),
      );

      expect(result.name).toBe('logo.png');
    });

    it.each([
      ['missing file', undefined],
      ['empty file', makeFile({ buffer: Buffer.alloc(0), size: 0 })],
      ['mismatched size', makeFile({ size: PNG_SIGNATURE.length + 1 })],
      [
        'oversized file',
        makeFile({
          buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
          size: 5 * 1024 * 1024 + 1,
        }),
      ],
      [
        'invalid image signature',
        makeFile({
          buffer: Buffer.from('not an image'),
          mimetype: 'image/png',
        }),
      ],
      [
        'mismatched image MIME',
        makeFile({ buffer: JPEG_SIGNATURE, mimetype: 'image/png' }),
      ],
    ])('rejects %s without writing to storage', async (_label, file) => {
      await expect(
        h.service.upload(ctx, 'countries', file),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(h.storage.upload).not.toHaveBeenCalled();
    });

    it('requires an authenticated user before touching storage', async () => {
      await expect(
        h.service.upload(makeCtx({ userId: null }), 'countries', makeFile()),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(h.storage.upload).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it.each([
      ['countries', GUC_COUNTRY_ASSETS_BUCKET],
      ['locales', GUC_LOCALE_ASSETS_BUCKET],
      ['tax-authorities', GUC_TAX_AUTHORITY_ASSETS_BUCKET],
      ['tax-obligation-types', GUC_TAX_OBLIGATION_TYPE_ASSETS_BUCKET],
      ['product-categories', GUC_PRODUCT_CATEGORY_ASSETS_BUCKET],
    ] as const)(
      'deletes only from the fixed %s bucket',
      async (resource: ReferenceAssetResource, bucket: PublicAssetBucket) => {
        await h.service.delete(ctx, resource, ASSET_ID.toUpperCase());

        expect(h.storage.delete).toHaveBeenCalledWith(
          `reference-assets/${resource}/${ASSET_ID}`,
          bucket,
        );
      },
    );

    it('rejects malformed asset identifiers without deleting', async () => {
      await expect(
        h.service.delete(ctx, 'countries', '../logo.png'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(h.storage.delete).not.toHaveBeenCalled();
    });

    it('requires an authenticated user before deleting', async () => {
      await expect(
        h.service.delete(makeCtx({ userId: null }), 'countries', ASSET_ID),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(h.storage.delete).not.toHaveBeenCalled();
    });
  });
});

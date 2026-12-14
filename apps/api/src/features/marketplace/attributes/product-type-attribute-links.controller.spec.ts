import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import type {
  ProductTypeAttributeLinkResponse,
  SetProductTypeAttributeLinkDto,
} from './attributes.dto';
import { AttributesService } from './attributes.service';
import { PlatformProductTypeAttributeLinksController } from './product-type-attribute-links.controller';

const PRODUCT_TYPE_CODE = 'tshirt';
const DEFINITION_ID = '33333333-3333-4333-8333-333333333333';

function makeContext(): RequestContext {
  return {
    userId: '22222222-2222-4222-8222-222222222222',
    organizationId: null,
    organizationIds: [],
    permissions: new Set(['platform.manage_marketplace']),
    user: null,
    sessionId: 'session-id',
    membershipId: null,
    correlationId: 'correlation-id',
    rateLimitPolicy: null,
  };
}

function makeLink(): ProductTypeAttributeLinkResponse {
  return {
    productTypeCode: PRODUCT_TYPE_CODE,
    attributeDefinitionId: DEFINITION_ID,
    productTypeScope: 'fashion',
    isRequiredOverride: null,
    sortOrder: 10,
    createdAt: '2026-01-15T08:00:00.000Z',
  };
}

describe('PlatformProductTypeAttributeLinksController', () => {
  let controller: PlatformProductTypeAttributeLinksController;
  let service: {
    listProductTypeAttributeLinks: ReturnType<typeof vi.fn>;
    setProductTypeAttributeLink: ReturnType<typeof vi.fn>;
    deleteProductTypeAttributeLink: ReturnType<typeof vi.fn>;
  };
  let context: RequestContext;

  beforeEach(() => {
    service = {
      listProductTypeAttributeLinks: vi.fn(),
      setProductTypeAttributeLink: vi.fn(),
      deleteProductTypeAttributeLink: vi.fn(),
    };
    controller = new PlatformProductTypeAttributeLinksController(
      service as unknown as AttributesService,
    );
    context = makeContext();
  });

  it('uses a distinct marketplace resource path without a platform URL prefix', () => {
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        PlatformProductTypeAttributeLinksController,
      ),
    ).toBe('marketplace/product-types/:code/attribute-links');
  });

  it('keeps the platform role guard on the controller', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        PlatformProductTypeAttributeLinksController,
      ),
    ).toContain(PlatformRoleGuard);
  });

  it('lists associations for a product type', async () => {
    const response = { items: [makeLink()] };
    service.listProductTypeAttributeLinks.mockResolvedValue(response);

    await expect(controller.list(context, PRODUCT_TYPE_CODE)).resolves.toBe(
      response,
    );
    expect(service.listProductTypeAttributeLinks).toHaveBeenCalledWith(
      context,
      PRODUCT_TYPE_CODE,
    );
  });

  it('sets association options for a product type', async () => {
    const body: SetProductTypeAttributeLinkDto = {
      isRequiredOverride: false,
      sortOrder: 3,
    };
    const response = makeLink();
    service.setProductTypeAttributeLink.mockResolvedValue(response);

    await expect(
      controller.set(context, PRODUCT_TYPE_CODE, DEFINITION_ID, body),
    ).resolves.toBe(response);
    expect(service.setProductTypeAttributeLink).toHaveBeenCalledWith(
      context,
      PRODUCT_TYPE_CODE,
      DEFINITION_ID,
      body,
    );
  });

  it('detaches an association', async () => {
    await controller.remove(context, PRODUCT_TYPE_CODE, DEFINITION_ID);
    expect(service.deleteProductTypeAttributeLink).toHaveBeenCalledWith(
      context,
      PRODUCT_TYPE_CODE,
      DEFINITION_ID,
    );
  });

  it('requires platform marketplace permission on each route', () => {
    for (const methodName of ['list', 'set', 'remove'] as const) {
      const handler = Object.getOwnPropertyDescriptor(
        PlatformProductTypeAttributeLinksController.prototype,
        methodName,
      )?.value;
      expect(Reflect.getMetadata(PERMISSION_METADATA_KEY, handler)).toEqual([
        'platform.manage_marketplace',
      ]);
    }
  });
});

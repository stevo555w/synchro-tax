import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type {
  AttributeDefinitionResponse,
  AttributeValueResponse,
} from './attributes.dto';
import { AttributesController } from './attributes.controller';
import type { AttributesService } from './attributes.service';

const ITEM_ID = '44444444-4444-4444-8444-444444444444';
const DEFINITION_ID = '33333333-3333-4333-8333-333333333333';
const PRODUCT_TYPE_CODE = 'tshirt';
const PRODUCT_TYPE_SCOPE = 'fashion';

function makeContext(): RequestContext {
  return {
    userId: '22222222-2222-4222-8222-222222222222',
    organizationId: '11111111-1111-4111-8111-111111111111',
    organizationIds: ['11111111-1111-4111-8111-111111111111'],
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-id',
    membershipId: 'membership-id',
    correlationId: 'correlation-id',
    rateLimitPolicy: null,
  };
}

function makeDefinition(): AttributeDefinitionResponse {
  return {
    id: DEFINITION_ID,
    productTypeScope: PRODUCT_TYPE_SCOPE,
    code: 'color',
    name: 'Color',
    valueType: 'color',
    possibleValues: null,
    isRequired: false,
    sortOrder: 0,
    isActive: true,
    createdAt: '2026-01-15T08:00:00.000Z',
    updatedAt: '2026-01-15T08:00:00.000Z',
  };
}

function makeValue(): AttributeValueResponse {
  return {
    catalogItemId: ITEM_ID,
    attributeDefinitionId: DEFINITION_ID,
    organizationId: '11111111-1111-4111-8111-111111111111',
    value: '#000000',
  };
}

describe('AttributesController', () => {
  let controller: AttributesController;
  let service: {
    listDefinitionsForProductType: ReturnType<typeof vi.fn>;
    listValuesForItem: ReturnType<typeof vi.fn>;
    upsertValue: ReturnType<typeof vi.fn>;
    deleteValue: ReturnType<typeof vi.fn>;
  };
  let context: RequestContext;

  beforeEach(() => {
    service = {
      listDefinitionsForProductType: vi.fn(),
      listValuesForItem: vi.fn(),
      upsertValue: vi.fn(),
      deleteValue: vi.fn(),
    };
    controller = new AttributesController(
      service as unknown as AttributesService,
    );
    context = makeContext();
  });

  it('lists active definitions for the requested product type', async () => {
    const response = { items: [makeDefinition()], nextCursor: null };
    service.listDefinitionsForProductType.mockResolvedValue(response);

    await expect(
      controller.listDefinitions(context, PRODUCT_TYPE_CODE, { limit: 50 }),
    ).resolves.toBe(response);
    expect(service.listDefinitionsForProductType).toHaveBeenCalledWith(
      context,
      { limit: 50, isActive: true },
      PRODUCT_TYPE_CODE,
    );
  });

  it('preserves an explicit inactive filter for administration queries', async () => {
    service.listDefinitionsForProductType.mockResolvedValue({
      items: [],
      nextCursor: null,
    });
    await controller.listDefinitions(context, PRODUCT_TYPE_CODE, {
      limit: 25,
      isActive: false,
    });

    expect(service.listDefinitionsForProductType).toHaveBeenCalledWith(
      context,
      { limit: 25, isActive: false },
      PRODUCT_TYPE_CODE,
    );
  });

  it('delegates value reads and writes to the item-scoped service methods', async () => {
    const values = { items: [makeValue()] };
    const savedValue = makeValue();
    const body = { value: '#000000' };
    service.listValuesForItem.mockResolvedValue(values);
    service.upsertValue.mockResolvedValue(savedValue);

    await expect(controller.listValuesForItem(context, ITEM_ID)).resolves.toBe(
      values,
    );
    await expect(
      controller.upsertValue(context, ITEM_ID, DEFINITION_ID, body),
    ).resolves.toBe(savedValue);
    expect(service.listValuesForItem).toHaveBeenCalledWith(context, ITEM_ID);
    expect(service.upsertValue).toHaveBeenCalledWith(
      context,
      ITEM_ID,
      DEFINITION_ID,
      body,
    );
  });

  it('delegates value deletion and keeps its 204 response status', async () => {
    service.deleteValue.mockResolvedValue(undefined);
    await expect(
      controller.deleteValue(context, ITEM_ID, DEFINITION_ID),
    ).resolves.toBeUndefined();
    expect(service.deleteValue).toHaveBeenCalledWith(
      context,
      ITEM_ID,
      DEFINITION_ID,
    );
    expect(
      Reflect.getMetadata(
        '__httpCode__',
        AttributesController.prototype.deleteValue,
      ),
    ).toBe(204);
  });

  it('exposes definition reads publicly while protecting organization values', () => {
    expect(
      Reflect.getMetadata(
        IS_PUBLIC_KEY,
        AttributesController.prototype.listDefinitions,
      ),
    ).toBe(true);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AttributesController.prototype.listValuesForItem,
      ),
    ).toEqual(['marketplace.read']);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AttributesController.prototype.upsertValue,
      ),
    ).toEqual(['marketplace.write']);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AttributesController.prototype.deleteValue,
      ),
    ).toEqual(['marketplace.write']);
  });
});

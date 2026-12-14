import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import type {
  AttributeDefinitionResponse,
  CreateAttributeDefinitionDto,
} from './attributes.dto';
import { PlatformProductTypeAttributeDefinitionsController } from './product-type-attribute-definitions.controller';
import type { AttributesService } from './attributes.service';

const PRODUCT_TYPE_SCOPE = 'fashion';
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

function makeDefinition(): AttributeDefinitionResponse {
  return {
    id: DEFINITION_ID,
    productTypeScope: PRODUCT_TYPE_SCOPE,
    code: 'size',
    name: 'Size',
    valueType: 'select',
    possibleValues: ['S', 'M'],
    isRequired: false,
    sortOrder: 0,
    isActive: true,
    createdAt: '2026-01-15T08:00:00.000Z',
    updatedAt: '2026-01-15T08:00:00.000Z',
  };
}

describe('PlatformProductTypeAttributeDefinitionsController', () => {
  let controller: PlatformProductTypeAttributeDefinitionsController;
  let service: {
    listDefinitions: ReturnType<typeof vi.fn>;
    findDefinitionById: ReturnType<typeof vi.fn>;
    createDefinition: ReturnType<typeof vi.fn>;
    updateDefinition: ReturnType<typeof vi.fn>;
    softDisableDefinition: ReturnType<typeof vi.fn>;
  };
  let context: RequestContext;

  beforeEach(() => {
    service = {
      listDefinitions: vi.fn(),
      findDefinitionById: vi.fn(),
      createDefinition: vi.fn(),
      updateDefinition: vi.fn(),
      softDisableDefinition: vi.fn(),
    };
    controller = new PlatformProductTypeAttributeDefinitionsController(
      service as unknown as AttributesService,
    );
    context = makeContext();
  });

  it('uses the marketplace scope resource path without a platform URL prefix', () => {
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        PlatformProductTypeAttributeDefinitionsController,
      ),
    ).toBe('marketplace/product-type-scopes/:scope/attribute-definitions');
  });

  it('keeps the platform role guard on the controller', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        PlatformProductTypeAttributeDefinitionsController,
      ),
    ).toContain(PlatformRoleGuard);
  });

  it('lists definitions for the route product scope', async () => {
    const response = { items: [makeDefinition()], nextCursor: null };
    service.listDefinitions.mockResolvedValue(response);

    await expect(
      controller.list(context, PRODUCT_TYPE_SCOPE, { limit: 50 }),
    ).resolves.toBe(response);
    expect(service.listDefinitions).toHaveBeenCalledWith(
      context,
      { limit: 50 },
      PRODUCT_TYPE_SCOPE,
    );
  });

  it('creates a global definition associated with the route product scope', async () => {
    const body: CreateAttributeDefinitionDto = {
      code: 'size',
      name: 'Size',
      valueType: 'select',
      possibleValues: ['S', 'M'],
    };
    const response = makeDefinition();
    service.createDefinition.mockResolvedValue(response);

    await expect(
      controller.create(context, PRODUCT_TYPE_SCOPE, body),
    ).resolves.toBe(response);
    expect(service.createDefinition).toHaveBeenCalledWith(
      context,
      PRODUCT_TYPE_SCOPE,
      body,
    );
  });

  it('delegates edits and soft-disable with the scope boundary', async () => {
    const body = { isActive: false };
    service.updateDefinition.mockResolvedValue(makeDefinition());
    service.softDisableDefinition.mockResolvedValue(makeDefinition());

    await controller.update(context, PRODUCT_TYPE_SCOPE, DEFINITION_ID, body);
    await controller.disable(context, PRODUCT_TYPE_SCOPE, DEFINITION_ID);

    expect(service.updateDefinition).toHaveBeenCalledWith(
      context,
      PRODUCT_TYPE_SCOPE,
      DEFINITION_ID,
      body,
    );
    expect(service.softDisableDefinition).toHaveBeenCalledWith(
      context,
      PRODUCT_TYPE_SCOPE,
      DEFINITION_ID,
    );
  });

  it('requires platform marketplace permission on every administration route', () => {
    for (const method of [
      controller.list,
      controller.findById,
      controller.create,
      controller.update,
      controller.disable,
    ]) {
      expect(Reflect.getMetadata(PERMISSION_METADATA_KEY, method)).toEqual([
        'platform.manage_marketplace',
      ]);
    }
  });
});

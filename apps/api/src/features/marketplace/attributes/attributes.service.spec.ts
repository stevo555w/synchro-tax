import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AttributeValueType,
  CreateAttributeDefinitionDto,
  SetProductTypeAttributeLinkDto,
  SetAttributeValueDto,
} from './attributes.dto';
import type {
  AttributeDefinitionsRow,
  AttributeValuesRow,
  AttributesRepository,
  ProductTypeAttributeLinkRow,
} from './attributes.repository';
import { AttributesService } from './attributes.service';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const ITEM_ID = '44444444-4444-4444-8444-444444444444';
const DEFINITION_ID = '33333333-3333-4333-8333-333333333333';
const PRODUCT_TYPE_CODE = 'tshirt';
const PRODUCT_TYPE_SCOPE = 'fashion';

function makeContext(): RequestContext {
  return {
    userId: '22222222-2222-4222-8222-222222222222',
    organizationId: ORGANIZATION_ID,
    organizationIds: [ORGANIZATION_ID],
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-id',
    membershipId: 'membership-id',
    correlationId: 'correlation-id',
    rateLimitPolicy: null,
  };
}

function makeDefinition(
  valueType: AttributeValueType = 'select',
  overrides: Partial<AttributeDefinitionsRow> = {},
): AttributeDefinitionsRow {
  return {
    id: DEFINITION_ID,
    productTypeScope: PRODUCT_TYPE_SCOPE,
    code: 'size',
    name: 'Size',
    valueType,
    possibleValues:
      valueType === 'select' || valueType === 'multiselect' ? ['S', 'M'] : null,
    isRequired: false,
    sortOrder: 0,
    isActive: true,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

function makeValue(): AttributeValuesRow {
  return {
    catalogItemId: ITEM_ID,
    attributeDefinitionId: DEFINITION_ID,
    organizationId: ORGANIZATION_ID,
    value: 'M',
  };
}

function makeLink(): ProductTypeAttributeLinkRow {
  return {
    productTypeCode: PRODUCT_TYPE_CODE,
    attributeDefinitionId: DEFINITION_ID,
    productTypeScope: PRODUCT_TYPE_SCOPE,
    isRequiredOverride: null,
    sortOrder: 0,
    createdAt: new Date('2026-01-15T08:00:00Z'),
  };
}

describe('AttributesService with global type definitions', () => {
  let service: AttributesService;
  let repository: {
    findDefinitionById: ReturnType<typeof vi.fn>;
    findProductTypeAttributeDefinition: ReturnType<typeof vi.fn>;
    listDefinitions: ReturnType<typeof vi.fn>;
    listDefinitionsForProductType: ReturnType<typeof vi.fn>;
    listProductTypeAttributeLinks: ReturnType<typeof vi.fn>;
    upsertProductTypeAttributeLink: ReturnType<typeof vi.fn>;
    deleteProductTypeAttributeLink: ReturnType<typeof vi.fn>;
    createDefinition: ReturnType<typeof vi.fn>;
    updateDefinition: ReturnType<typeof vi.fn>;
    softDisableDefinition: ReturnType<typeof vi.fn>;
    findProductTypeScope: ReturnType<typeof vi.fn>;
    findCatalogItemProductType: ReturnType<typeof vi.fn>;
    listValuesForItem: ReturnType<typeof vi.fn>;
    upsertValue: ReturnType<typeof vi.fn>;
    deleteValue: ReturnType<typeof vi.fn>;
  };
  let context: RequestContext;

  beforeEach(() => {
    repository = {
      findDefinitionById: vi.fn(),
      findProductTypeAttributeDefinition: vi.fn(),
      listDefinitions: vi.fn(),
      listDefinitionsForProductType: vi.fn(),
      listProductTypeAttributeLinks: vi.fn(),
      upsertProductTypeAttributeLink: vi.fn(),
      deleteProductTypeAttributeLink: vi.fn(),
      createDefinition: vi.fn(),
      updateDefinition: vi.fn(),
      softDisableDefinition: vi.fn(),
      findProductTypeScope: vi.fn(),
      findCatalogItemProductType: vi.fn(),
      listValuesForItem: vi.fn(),
      upsertValue: vi.fn(),
      deleteValue: vi.fn(),
    };
    service = new AttributesService(
      repository as unknown as AttributesRepository,
    );
    context = makeContext();
  });

  it('lists definitions shared by a product scope', async () => {
    const definition = makeDefinition();
    repository.listDefinitions.mockResolvedValue({
      rows: [definition],
      nextCursor: null,
    });

    const response = await service.listDefinitions(
      context,
      { limit: 50 },
      PRODUCT_TYPE_SCOPE,
    );

    expect(repository.listDefinitions).toHaveBeenCalledWith(
      expect.anything(),
      { limit: 50 },
      PRODUCT_TYPE_SCOPE,
    );
    expect(response.items[0]).toMatchObject({
      productTypeScope: PRODUCT_TYPE_SCOPE,
      code: 'size',
      valueType: 'select',
    });
  });

  it('lists only definitions linked to the selected product type', async () => {
    repository.findProductTypeScope.mockResolvedValue(PRODUCT_TYPE_SCOPE);
    repository.listDefinitionsForProductType.mockResolvedValue({
      rows: [],
      nextCursor: null,
    });
    await service.listDefinitionsForProductType(
      context,
      { limit: 20 },
      PRODUCT_TYPE_CODE,
    );
    expect(repository.findProductTypeScope).toHaveBeenCalledWith(
      expect.anything(),
      PRODUCT_TYPE_CODE,
    );
    expect(repository.listDefinitionsForProductType).toHaveBeenCalledWith(
      expect.anything(),
      { limit: 20, isActive: true },
      PRODUCT_TYPE_CODE,
    );
  });

  it('returns not found when a product type code cannot resolve a scope', async () => {
    repository.findProductTypeScope.mockResolvedValue(null);
    await expect(
      service.listDefinitionsForProductType(
        context,
        { limit: 20 },
        PRODUCT_TYPE_CODE,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('associates a same-scope active definition with a product type', async () => {
    const body: SetProductTypeAttributeLinkDto = {
      isRequiredOverride: true,
      sortOrder: 12,
    };
    repository.findProductTypeScope.mockResolvedValue(PRODUCT_TYPE_SCOPE);
    repository.findDefinitionById.mockResolvedValue(makeDefinition());
    repository.upsertProductTypeAttributeLink.mockResolvedValue({
      ...makeLink(),
      ...body,
    });

    await expect(
      service.setProductTypeAttributeLink(
        context,
        PRODUCT_TYPE_CODE,
        DEFINITION_ID,
        body,
      ),
    ).resolves.toMatchObject({
      productTypeCode: PRODUCT_TYPE_CODE,
      attributeDefinitionId: DEFINITION_ID,
      isRequiredOverride: true,
      sortOrder: 12,
    });
    expect(repository.upsertProductTypeAttributeLink).toHaveBeenCalledWith(
      expect.anything(),
      PRODUCT_TYPE_CODE,
      DEFINITION_ID,
      body,
    );
  });

  it('rejects a definition outside the product type scope', async () => {
    repository.findProductTypeScope.mockResolvedValue(PRODUCT_TYPE_SCOPE);
    repository.findDefinitionById.mockResolvedValue(null);

    await expect(
      service.setProductTypeAttributeLink(
        context,
        PRODUCT_TYPE_CODE,
        DEFINITION_ID,
        {},
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.upsertProductTypeAttributeLink).not.toHaveBeenCalled();
  });

  it('creates a global definition using the scope without organization ownership', async () => {
    const dto: CreateAttributeDefinitionDto = {
      code: 'size',
      name: 'Size',
      valueType: 'select',
      possibleValues: ['S', 'M'],
      isRequired: true,
    };
    repository.createDefinition.mockResolvedValue(
      makeDefinition('select', { isRequired: true }),
    );

    await service.createDefinition(context, PRODUCT_TYPE_SCOPE, dto);

    expect(repository.createDefinition).toHaveBeenCalledWith(
      expect.objectContaining({ organizationIds: [ORGANIZATION_ID] }),
      PRODUCT_TYPE_SCOPE,
      dto,
    );
  });

  it('validates attribute values against a definition belonging to the item type', async () => {
    repository.findCatalogItemProductType.mockResolvedValue({
      productTypeCode: 'tshirt',
      productTypeScope: PRODUCT_TYPE_SCOPE,
    });
    repository.findProductTypeAttributeDefinition.mockResolvedValue(
      makeDefinition(),
    );
    repository.upsertValue.mockResolvedValue(makeValue());

    const dto: SetAttributeValueDto = { value: 'M' };
    await expect(
      service.upsertValue(context, ITEM_ID, DEFINITION_ID, dto),
    ).resolves.toMatchObject({
      catalogItemId: ITEM_ID,
      attributeDefinitionId: DEFINITION_ID,
      value: 'M',
    });
    expect(repository.findProductTypeAttributeDefinition).toHaveBeenCalledWith(
      expect.anything(),
      PRODUCT_TYPE_CODE,
      DEFINITION_ID,
    );
    expect(repository.upsertValue).toHaveBeenCalledWith(
      expect.anything(),
      ORGANIZATION_ID,
      ITEM_ID,
      DEFINITION_ID,
      'M',
    );
  });

  it('rejects a definition not associated with the catalog item product type', async () => {
    repository.findCatalogItemProductType.mockResolvedValue({
      productTypeCode: 'sneaker',
      productTypeScope: 'footwear',
    });
    repository.findProductTypeAttributeDefinition.mockResolvedValue(null);

    await expect(
      service.upsertValue(context, ITEM_ID, DEFINITION_ID, { value: 'M' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.upsertValue).not.toHaveBeenCalled();
  });

  it('rejects values outside the configured possible values', async () => {
    repository.findCatalogItemProductType.mockResolvedValue({
      productTypeCode: 'tshirt',
      productTypeScope: PRODUCT_TYPE_SCOPE,
    });
    repository.findProductTypeAttributeDefinition.mockResolvedValue(
      makeDefinition(),
    );

    await expect(
      service.upsertValue(context, ITEM_ID, DEFINITION_ID, { value: 'XL' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(repository.upsertValue).not.toHaveBeenCalled();
  });

  it('requires a product type on an item before assigning an attribute', async () => {
    repository.findCatalogItemProductType.mockResolvedValue({
      productTypeCode: null,
      productTypeScope: null,
    });

    await expect(
      service.upsertValue(context, ITEM_ID, DEFINITION_ID, { value: 'M' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(repository.findDefinitionById).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  AttributesRepository,
  type AttributeDefinitionsRow,
  type AttributeValuesRow,
} from './attributes.repository';

const PRODUCT_TYPE_SCOPE = 'fashion';
const PRODUCT_TYPE_CODE = 'tshirt';
const DEFINITION_ID = '33333333-3333-4333-8333-333333333333';
const ITEM_ID = '44444444-4444-4444-8444-444444444444';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';

function makeTenantContext(): TenantContext {
  return { userId: 'user-id', organizationIds: [ORGANIZATION_ID] };
}

function makeDefinitionRow(): AttributeDefinitionsRow {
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
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
  };
}

describe('AttributesRepository', () => {
  let repository: AttributesRepository;
  let query: ReturnType<typeof vi.fn>;
  let queryOne: ReturnType<typeof vi.fn>;
  let context: TenantContext;

  beforeEach(() => {
    repository = new AttributesRepository({} as TenantContextRunner);
    query = vi.fn().mockResolvedValue([]);
    queryOne = vi.fn().mockResolvedValue(null);
    (
      repository as unknown as {
        query: typeof query;
        queryOne: typeof queryOne;
      }
    ).query = query;
    (
      repository as unknown as {
        query: typeof query;
        queryOne: typeof queryOne;
      }
    ).queryOne = queryOne;
    context = makeTenantContext();
  });

  it('scopes global definitions by product scope, not organization', async () => {
    const row = makeDefinitionRow();
    queryOne.mockResolvedValue(row);

    await expect(
      repository.findDefinitionById(context, DEFINITION_ID, PRODUCT_TYPE_SCOPE),
    ).resolves.toBe(row);
    const [, sql, params] = queryOne.mock.calls[0];
    expect(sql).toContain('FROM product_attribute_definitions');
    expect(sql).toContain('WHERE id = $1');
    expect(sql).toContain('AND product_type_scope = $2::product_type_scope');
    expect(sql).not.toContain('organization_id');
    expect(params).toEqual([DEFINITION_ID, PRODUCT_TYPE_SCOPE]);
  });

  it('lists definitions for a scope with stable ordering and no tenant predicate', async () => {
    await repository.listDefinitions(
      context,
      { limit: 50 },
      PRODUCT_TYPE_SCOPE,
    );

    const [, sql, params] = query.mock.calls[0];
    expect(sql).toContain('WHERE product_type_scope = $1::product_type_scope');
    expect(sql).toContain('ORDER BY sort_order ASC, name ASC, id ASC');
    expect(sql).not.toContain('organization_id');
    expect(params).toEqual([PRODUCT_TYPE_SCOPE, 51]);
  });

  it('lists type-specific definitions through the scoped association table', async () => {
    await repository.listDefinitionsForProductType(
      context,
      { limit: 20, isActive: true },
      PRODUCT_TYPE_CODE,
    );

    const [, sql, params] = query.mock.calls[0];
    expect(sql).toContain('FROM product_type_attribute_definitions pta');
    expect(sql).toContain('pt.scope = pta.product_type_scope');
    expect(sql).toContain('pad.product_type_scope = pta.product_type_scope');
    expect(sql).toContain(
      'COALESCE(pta.is_required_override, pad.is_required)',
    );
    expect(sql).toContain('WHERE pt.code = $1 AND pad.is_active = $2');
    expect(sql).toContain(
      'ORDER BY pta.sort_order ASC, pad.name ASC, pad.id ASC',
    );
    expect(params).toEqual([PRODUCT_TYPE_CODE, true, 21]);
  });

  it('upserts type-definition links only for matching product scopes', async () => {
    await repository.upsertProductTypeAttributeLink(
      context,
      PRODUCT_TYPE_CODE,
      DEFINITION_ID,
      { isRequiredOverride: false, sortOrder: 5 },
    );

    const [, sql, params] = queryOne.mock.calls[0];
    expect(sql).toContain('INSERT INTO product_type_attribute_definitions');
    expect(sql).toContain('pad.product_type_scope = pt.scope');
    expect(sql).toContain('pad.is_active = TRUE');
    expect(sql).toContain(
      'ON CONFLICT (product_type_code, attribute_definition_id)',
    );
    expect(params).toEqual([PRODUCT_TYPE_CODE, DEFINITION_ID, false, 5]);
  });

  it('inserts a global definition using the scope and no organization id', async () => {
    const row = makeDefinitionRow();
    queryOne.mockResolvedValue(row);
    const input = {
      code: 'color',
      name: 'Color',
      valueType: 'color' as const,
      possibleValues: null,
    };

    await expect(
      repository.createDefinition(context, PRODUCT_TYPE_SCOPE, input),
    ).resolves.toBe(row);
    const [, sql, params] = queryOne.mock.calls[0];
    expect(sql).toContain('product_type_scope, code, name, value_type');
    expect(sql).not.toContain('organization_id');
    expect(params).toEqual([
      PRODUCT_TYPE_SCOPE,
      'color',
      'Color',
      'color',
      null,
      false,
      0,
      true,
    ]);
  });

  it('resolves a type code to its shared product scope', async () => {
    queryOne.mockResolvedValue({ scope: PRODUCT_TYPE_SCOPE });

    await expect(
      repository.findProductTypeScope(context, PRODUCT_TYPE_CODE),
    ).resolves.toBe(PRODUCT_TYPE_SCOPE);
    const [, sql, params] = queryOne.mock.calls[0];
    expect(sql).toContain('SELECT scope::text AS scope');
    expect(sql).toContain('FROM product_types');
    expect(params).toEqual([PRODUCT_TYPE_CODE]);
  });

  it('resolves an item product type and scope using the tenant-scoped catalog table', async () => {
    queryOne.mockResolvedValue({
      productTypeCode: 'tshirt',
      productTypeScope: PRODUCT_TYPE_SCOPE,
    });

    await expect(
      repository.findCatalogItemProductType(context, ITEM_ID),
    ).resolves.toEqual({
      productTypeCode: 'tshirt',
      productTypeScope: PRODUCT_TYPE_SCOPE,
    });
    const [, sql, params] = queryOne.mock.calls[0];
    expect(sql).toContain('FROM catalog_items');
    expect(sql).toContain('LEFT JOIN product_types');
    expect(sql).toContain('WHERE ci.id = $1');
    expect(params).toEqual([ITEM_ID]);
  });

  it('keeps organization isolation for article attribute values', async () => {
    const valueRow: AttributeValuesRow = {
      catalogItemId: ITEM_ID,
      attributeDefinitionId: DEFINITION_ID,
      organizationId: ORGANIZATION_ID,
      value: '#000000',
    };
    queryOne.mockResolvedValue(valueRow);

    await repository.upsertValue(
      context,
      ORGANIZATION_ID,
      ITEM_ID,
      DEFINITION_ID,
      '#000000',
    );
    const [, sql, params] = queryOne.mock.calls[0];
    expect(sql).toContain(
      'catalog_item_id, attribute_definition_id, organization_id',
    );
    expect(sql).toContain(
      'ON CONFLICT (catalog_item_id, attribute_definition_id)',
    );
    expect(params).toEqual([
      ITEM_ID,
      DEFINITION_ID,
      ORGANIZATION_ID,
      '"#000000"',
    ]);
  });
});

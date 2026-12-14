import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PlatformRegimesController } from './platform.controller';

describe('PlatformRegimesController', () => {
  const service = {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  };
  const controller = new PlatformRegimesController(service as never);
  const context = {
    userId: 'platform-user-id',
    organizationId: null,
  } as RequestContext;

  beforeEach(() => vi.resetAllMocks());

  it('passes validated catalogue filters to the application service', async () => {
    const query = { limit: 25, isGlobal: true };
    const response = { items: [], nextCursor: null };
    service.list.mockResolvedValue(response);

    await expect(controller.list(context, query)).resolves.toBe(response);
    expect(service.list).toHaveBeenCalledWith(context, query);
  });

  it('creates catalog entries through the service without adding inferred rules', async () => {
    const body = {
      code: 'regime_global',
      label: 'Régime global',
      description: null,
      countryCode: null,
      isActive: true,
    };
    const response = { id: 'regime-id' };
    service.create.mockResolvedValue(response);

    await expect(controller.create(context, body)).resolves.toBe(response);
    expect(service.create).toHaveBeenCalledWith(context, body);
  });

  it('requires the platform validation permission on every operation', () => {
    const prototype = PlatformRegimesController.prototype;

    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        Object.getOwnPropertyDescriptor(prototype, 'list')?.value,
      ),
    ).toEqual(['platform.validate_rules']);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        Object.getOwnPropertyDescriptor(prototype, 'findById')?.value,
      ),
    ).toEqual(['platform.validate_rules']);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        Object.getOwnPropertyDescriptor(prototype, 'create')?.value,
      ),
    ).toEqual(['platform.validate_rules']);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        Object.getOwnPropertyDescriptor(prototype, 'update')?.value,
      ),
    ).toEqual(['platform.validate_rules']);
  });
});

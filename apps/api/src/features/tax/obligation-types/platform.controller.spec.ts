import { describe, expect, it, vi } from 'vitest';
import { PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { PlatformObligationTypesController } from './platform.controller';

describe('PlatformObligationTypesController', () => {
  const service = {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const context = { userId: 'platform-user-id' } as never;

  it('expose uniquement le chemin de gestion plateforme et exige son rôle', () => {
    expect(
      Reflect.getMetadata(PATH_METADATA, PlatformObligationTypesController),
    ).toBe('platform/tax/obligation-types');
    expect(
      Reflect.getMetadata('guards', PlatformObligationTypesController),
    ).toContain(PlatformRoleGuard);
  });

  it('exige platform.validate_rules pour chaque opération', () => {
    const prototype = PlatformObligationTypesController.prototype;

    for (const method of [
      'list',
      'findById',
      'create',
      'update',
      'delete',
    ] as const) {
      expect(
        Reflect.getMetadata(PERMISSION_METADATA_KEY, prototype[method]),
      ).toEqual(['platform.validate_rules']);
    }
  });

  it('délègue les opérations plateforme au service avec leurs arguments', async () => {
    const controller = new PlatformObligationTypesController(service as never);
    const query = { limit: 25, isActive: false } as never;
    const createBody = { code: 'vat_return' } as never;
    const updateBody = { isActive: false } as never;
    const page = { items: [], nextCursor: null };
    const type = { id: 'type-id' };

    service.list.mockResolvedValue(page);
    service.findById.mockResolvedValue(type);
    service.create.mockResolvedValue(type);
    service.update.mockResolvedValue(type);
    service.delete.mockResolvedValue(undefined);

    await expect(controller.list(context, query)).resolves.toBe(page);
    await expect(controller.findById(context, 'type-id')).resolves.toBe(type);
    await expect(controller.create(context, createBody)).resolves.toBe(type);
    await expect(
      controller.update(context, 'type-id', updateBody),
    ).resolves.toBe(type);
    await expect(
      controller.delete(context, 'type-id'),
    ).resolves.toBeUndefined();

    expect(service.list).toHaveBeenCalledWith(context, query);
    expect(service.findById).toHaveBeenCalledWith(context, 'type-id');
    expect(service.create).toHaveBeenCalledWith(context, createBody);
    expect(service.update).toHaveBeenCalledWith(context, 'type-id', updateBody);
    expect(service.delete).toHaveBeenCalledWith(context, 'type-id');
  });
});

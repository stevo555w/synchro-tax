import { describe, expect, it, vi } from 'vitest';
import { PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { ObligationTypesController } from './obligation-types.controller';

describe('ObligationTypesController', () => {
  it('exposes an organization-scoped route without an organization ID segment', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ObligationTypesController)).toBe(
      'tax/obligation-types',
    );
  });

  it('requires tax.read for organization-scoped reads', () => {
    const prototype = ObligationTypesController.prototype;

    for (const method of ['list', 'findById']) {
      expect(
        Reflect.getMetadata(
          PERMISSION_METADATA_KEY,
          prototype[method as keyof typeof prototype],
        ),
      ).toEqual(['tax.read']);
    }
  });

  it('delegates organization reads with the session context and validated query', async () => {
    const service = {
      listForOrganization: vi
        .fn()
        .mockResolvedValue({ items: [], nextCursor: null }),
      findByIdForOrganization: vi.fn().mockResolvedValue({ id: 'type-id' }),
    };
    const controller = new ObligationTypesController(service as never);
    const context = {
      userId: 'user-id',
      organizationId: 'organization-id',
    } as never;
    const query = { limit: 10, q: 'TVA' };

    await expect(controller.list(context, query)).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    await expect(controller.findById(context, 'type-id')).resolves.toEqual({
      id: 'type-id',
    });
    expect(service.listForOrganization).toHaveBeenCalledWith(context, query);
    expect(service.findByIdForOrganization).toHaveBeenCalledWith(
      context,
      'type-id',
    );
  });
});

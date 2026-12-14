import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PATH_METADATA } from '@nestjs/common/constants';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RegimesController } from './regimes.controller';

describe('RegimesController', () => {
  const service = {
    listForOrganization: vi.fn(),
    findByIdForOrganization: vi.fn(),
  };
  const controller = new RegimesController(service as never);
  const context = {
    organizationId: 'organization-id',
  } as RequestContext;

  beforeEach(() => vi.resetAllMocks());

  it('passes the session context and validated query without a route tenant', async () => {
    const query = { limit: 25, q: 'normal' };
    const response = { items: [], nextCursor: null };
    service.listForOrganization.mockResolvedValue(response);

    await expect(controller.list(context, query)).resolves.toBe(response);
    expect(service.listForOrganization).toHaveBeenCalledWith(context, query);
  });

  it('passes the regime ID and active session context to the service', async () => {
    const response = { id: 'regime-id' };
    service.findByIdForOrganization.mockResolvedValue(response);

    await expect(controller.findById(context, 'regime-id')).resolves.toBe(
      response,
    );
    expect(service.findByIdForOrganization).toHaveBeenCalledWith(
      context,
      'regime-id',
    );
  });

  it('requires tax.read for both organization-scoped read methods', () => {
    const prototype = RegimesController.prototype;

    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        Object.getOwnPropertyDescriptor(prototype, 'list')?.value,
      ),
    ).toEqual(['tax.read']);
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        Object.getOwnPropertyDescriptor(prototype, 'findById')?.value,
      ),
    ).toEqual(['tax.read']);
  });

  it('uses a tenant-scoped route without exposing an organization path parameter', () => {
    expect(Reflect.getMetadata(PATH_METADATA, RegimesController)).toBe(
      'tax/regimes',
    );
  });
});

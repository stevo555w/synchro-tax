import { PATH_METADATA } from '@nestjs/common/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { ORGANIZATIONS_PERMISSIONS } from '../../organizations/organizations.permissions';
import { RegimeAssignmentsController } from './regime-assignments.controller';

describe('RegimeAssignmentsController', () => {
  const service = {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
  };
  const controller = new RegimeAssignmentsController(service as never);
  const context = {
    organizationId: 'organization-id',
    userId: 'user-id',
  } as RequestContext;

  beforeEach(() => vi.resetAllMocks());

  it('scopes history reads to the active session without a route tenant', async () => {
    const query = { limit: 50, effectiveOn: '2026-03-01' };
    const response = { items: [], nextCursor: null };
    service.list.mockResolvedValue(response);

    await expect(controller.list(context, query)).resolves.toBe(response);
    expect(service.list).toHaveBeenCalledWith(context, query);
  });

  it('passes an assignment ID with the active context, not a route tenant', async () => {
    const response = { id: 'assignment-id' };
    service.findById.mockResolvedValue(response);

    await expect(controller.findById(context, 'assignment-id')).resolves.toBe(
      response,
    );
    expect(service.findById).toHaveBeenCalledWith(context, 'assignment-id');
  });

  it('delegates a declaration without adding client-controlled provenance', async () => {
    const body = {
      regimeId: '22222222-2222-4222-8222-222222222222',
      validDuring: { from: '2026-01-01', to: null },
    };
    const response = { id: 'assignment-id' };
    service.create.mockResolvedValue(response);

    await expect(controller.create(context, body)).resolves.toBe(response);
    expect(service.create).toHaveBeenCalledWith(context, body);
  });

  it('uses the existing read and organization-update permissions', () => {
    const prototype = RegimeAssignmentsController.prototype;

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
    expect(
      Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        Object.getOwnPropertyDescriptor(prototype, 'create')?.value,
      ),
    ).toEqual([ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE]);
  });

  it('uses a tenant-scoped route without exposing an organization path parameter', () => {
    expect(
      Reflect.getMetadata(PATH_METADATA, RegimeAssignmentsController),
    ).toBe('tax/regime-assignments');
  });
});

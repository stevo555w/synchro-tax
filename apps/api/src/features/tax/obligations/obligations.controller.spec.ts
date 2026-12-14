import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { OrganizationObligationsService } from './obligations.service';
import { ObligationsController } from './obligations.controller';

const OBLIGATION_ID = '00000000-0000-4000-8000-000000000001';
const context: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000002',
  organizationIds: ['00000000-0000-4000-8000-000000000003'],
  organizationId: '00000000-0000-4000-8000-000000000003',
  permissions: new Set(['tax.read']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000004',
  rateLimitPolicy: null,
};

describe('ObligationsController', () => {
  it('passes the current request context and validated filters to the service', async () => {
    const result = { items: [], nextCursor: null };
    const service = {
      list: vi.fn().mockResolvedValue(result),
      findById: vi.fn(),
    };
    const controller = new ObligationsController(
      service as unknown as OrganizationObligationsService,
    );
    const query = { limit: 50 };

    await expect(controller.list(context, query)).resolves.toEqual(result);
    expect(service.list).toHaveBeenCalledWith(context, query);
  });

  it('passes only the organization-scoped obligation identifier to detail lookup', async () => {
    const result = { id: OBLIGATION_ID };
    const service = {
      list: vi.fn(),
      findById: vi.fn().mockResolvedValue(result),
    };
    const controller = new ObligationsController(
      service as unknown as OrganizationObligationsService,
    );

    await expect(controller.findById(context, OBLIGATION_ID)).resolves.toEqual(
      result,
    );
    expect(service.findById).toHaveBeenCalledWith(context, OBLIGATION_ID);
  });
});

import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  OrganizationObligationRow,
  OrganizationObligationsRepository,
  PlatformObligationRow,
} from './obligations.repository';
import { OrganizationObligationsService } from './obligations.service';

const ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const OBLIGATION_ID = '00000000-0000-4000-8000-000000000002';

const context: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000003',
  organizationIds: [ORGANIZATION_ID],
  organizationId: ORGANIZATION_ID,
  permissions: new Set(['tax.read']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000004',
  rateLimitPolicy: null,
};

const organizationRow: OrganizationObligationRow = {
  id: OBLIGATION_ID,
  organizationId: ORGANIZATION_ID,
  obligationTypeId: '00000000-0000-4000-8000-000000000005',
  obligationCode: 'VAT',
  obligationLabel: 'Taxe sur la valeur ajoutée',
  frequency: 'monthly',
  periodStart: '2026-01-01',
  periodEnd: '2026-01-31',
  dueDate: '2026-02-28',
  status: 'open',
  generatedAt: new Date('2026-02-01T00:00:00.000Z'),
  completedAt: null,
  waivedReason: null,
  declarationCaseId: null,
  declarationReference: null,
  declarationStatus: null,
  daysUntilDue: 0,
  isOverdue: false,
};

const platformRow: PlatformObligationRow = {
  id: OBLIGATION_ID,
  organizationId: ORGANIZATION_ID,
  obligationCode: 'VAT',
  obligationLabel: 'Taxe sur la valeur ajoutée',
  frequency: 'monthly',
  periodStart: '2026-01-01',
  periodEnd: '2026-01-31',
  dueDate: '2026-02-28',
  status: 'open',
  declarationCaseId: null,
  declarationReference: null,
  declarationStatus: null,
  daysUntilDue: 0,
  isOverdue: false,
};

describe('OrganizationObligationsService', () => {
  it('scopes organization list reads to the active tenant and maps dates', async () => {
    const repository = {
      list: vi.fn().mockResolvedValue({
        rows: [organizationRow],
        nextCursor: null,
      }),
    };
    const service = new OrganizationObligationsService(
      repository as unknown as OrganizationObligationsRepository,
    );
    const query = { limit: 50 };

    await expect(service.list(context, query)).resolves.toEqual({
      items: [
        {
          ...organizationRow,
          generatedAt: '2026-02-01T00:00:00.000Z',
        },
      ],
      nextCursor: null,
    });
    expect(repository.list).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      query,
    );
  });

  it('rejects organization reads when the guard context has no active tenant', async () => {
    const repository = { list: vi.fn() };
    const service = new OrganizationObligationsService(
      repository as unknown as OrganizationObligationsRepository,
    );

    await expect(
      service.list({ ...context, organizationId: null }, { limit: 50 }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.list).not.toHaveBeenCalled();
  });

  it('returns a tenant-safe not-found response for a missing obligation', async () => {
    const repository = {
      findById: vi.fn().mockResolvedValue(null),
    };
    const service = new OrganizationObligationsService(
      repository as unknown as OrganizationObligationsRepository,
    );

    await expect(
      service.findById(context, OBLIGATION_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('supports platform-wide reads without requiring a tenant context', async () => {
    const repository = {
      listForPlatform: vi.fn().mockResolvedValue({
        rows: [platformRow],
        nextCursor: null,
      }),
    };
    const service = new OrganizationObligationsService(
      repository as unknown as OrganizationObligationsRepository,
    );
    const platformContext = { ...context, organizationId: null };
    const query = { limit: 50 };

    await expect(
      service.listForPlatform(platformContext, query),
    ).resolves.toEqual({
      items: [platformRow],
      nextCursor: null,
    });
    expect(repository.listForPlatform).toHaveBeenCalledWith(
      platformContext,
      query,
    );
  });
});

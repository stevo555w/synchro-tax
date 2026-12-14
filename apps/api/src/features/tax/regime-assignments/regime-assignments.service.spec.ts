import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import {
  CreateOrganizationRegimeAssignmentSchema,
  type CreateOrganizationRegimeAssignmentDto,
} from './regime-assignments.dto';
import type { OrganizationRegimeAssignmentsRow } from './regime-assignments.repository';
import { OrganizationRegimeAssignmentsService } from './regime-assignments.service';

function makeContext(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'user-id',
    organizationIds: ['organization-id'],
    organizationId: 'organization-id',
    permissions: new Set(['tax.read', 'organization.update']),
    user: null,
    sessionId: 'session-id',
    membershipId: 'membership-id',
    correlationId: 'correlation-id',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<OrganizationRegimeAssignmentsRow> = {},
): OrganizationRegimeAssignmentsRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: 'organization-id',
    regimeId: '22222222-2222-4222-8222-222222222222',
    regimeCode: 'regime_reel_normal',
    regimeLabel: 'Régime réel normal',
    regimeCountryCode: 'CM',
    validDuring: { from: '2026-01-01', to: null },
    source: 'declared_by_user',
    assignedBy: 'user-id',
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('OrganizationRegimeAssignmentsService', () => {
  const repository = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
  };
  let service: OrganizationRegimeAssignmentsService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new OrganizationRegimeAssignmentsService(repository as never);
  });

  it('maps assignment rows to the nested regime and historical period contract', async () => {
    const ctx = makeContext();
    repository.findById.mockResolvedValue(makeRow());

    await expect(service.findById(ctx, 'assignment-id')).resolves.toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      organizationId: 'organization-id',
      regime: {
        id: '22222222-2222-4222-8222-222222222222',
        code: 'regime_reel_normal',
        label: 'Régime réel normal',
        countryCode: 'CM',
      },
      validDuring: { from: '2026-01-01', to: null },
      source: 'declared_by_user',
      assignedBy: 'user-id',
      createdAt: '2026-01-01T10:00:00.000Z',
    });
    expect(repository.findById).toHaveBeenCalledWith(
      ctx,
      'organization-id',
      'assignment-id',
    );
  });

  it('does not disclose an assignment from another organization', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(
      service.findById(makeContext(), 'foreign-assignment-id'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findById).toHaveBeenCalledWith(
      makeContext(),
      'organization-id',
      'foreign-assignment-id',
    );
  });

  it('maps a valid declaration using the guarded user and organization', async () => {
    const ctx = makeContext();
    const input: CreateOrganizationRegimeAssignmentDto = {
      regimeId: '22222222-2222-4222-8222-222222222222',
      validDuring: { from: '2026-01-01', to: null },
    };
    repository.create.mockResolvedValue(makeRow());

    const result = await service.create(ctx, input);

    expect(repository.create).toHaveBeenCalledWith(
      ctx,
      'organization-id',
      'user-id',
      input,
    );
    expect(result.source).toBe('declared_by_user');
    expect(result.assignedBy).toBe('user-id');
  });

  it('returns not found when a regime is inactive or outside the organization country', async () => {
    repository.create.mockResolvedValue(null);

    await expect(
      service.create(makeContext(), {
        regimeId: '22222222-2222-4222-8222-222222222222',
        validDuring: { from: '2026-01-01', to: null },
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('translates exclusion violations into a stable overlap conflict', async () => {
    repository.create.mockRejectedValue(
      Object.assign(new Error('exclusion violation'), { code: '23P01' }),
    );

    await expect(
      service.create(makeContext(), {
        regimeId: '22222222-2222-4222-8222-222222222222',
        validDuring: { from: '2026-01-01', to: null },
      }),
    ).rejects.toMatchObject({
      response: {
        status: 409,
        code: 'tax_regime_assignments.overlap',
      },
    });
  });

  it('handles a regime deactivation race as a conflict', async () => {
    repository.create.mockRejectedValue(
      Object.assign(new Error('check violation'), { code: '23514' }),
    );

    await expect(
      service.create(makeContext(), {
        regimeId: '22222222-2222-4222-8222-222222222222',
        validDuring: { from: '2026-01-01', to: null },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails explicitly when the session guard did not provide an actor', async () => {
    await expect(
      service.create(makeContext({ userId: null }), {
        regimeId: '22222222-2222-4222-8222-222222222222',
        validDuring: { from: '2026-01-01', to: null },
      }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('fails explicitly when the session guard did not provide an organization', async () => {
    await expect(
      service.create(makeContext({ organizationId: null }), {
        regimeId: '22222222-2222-4222-8222-222222222222',
        validDuring: { from: '2026-01-01', to: null },
      }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('rejects invalid date order and client-controlled source or tenant fields', () => {
    expect(
      CreateOrganizationRegimeAssignmentSchema.safeParse({
        regimeId: '22222222-2222-4222-8222-222222222222',
        validDuring: { from: '2026-01-01', to: '2026-01-01' },
      }).success,
    ).toBe(false);

    const maliciousInput = {
      regimeId: '22222222-2222-4222-8222-222222222222',
      validDuring: { from: '2026-01-01', to: null },
      organizationId: 'another-organization',
      source: 'official_confirmation',
      assignedBy: 'another-user',
    };
    expect(
      CreateOrganizationRegimeAssignmentSchema.safeParse(maliciousInput)
        .success,
    ).toBe(false);
  });
});

import {
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TaxRegimesRow } from './regimes.repository';
import { CreateTaxRegimeSchema, UpdateTaxRegimeSchema } from './regimes.dto';
import { TaxRegimesService } from './regimes.service';

function makeContext(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'platform-user-id',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.validate_rules', 'tax.read']),
    user: null,
    sessionId: 'session-id',
    membershipId: null,
    correlationId: 'correlation-id',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(overrides: Partial<TaxRegimesRow> = {}): TaxRegimesRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'regime_reel_normal',
    label: 'Régime réel normal',
    description: 'Description administrative.',
    countryCode: 'CM',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-02-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('TaxRegimesService', () => {
  const repository = {
    findById: vi.fn(),
    findByIdForOrganization: vi.fn(),
    list: vi.fn(),
    listForOrganization: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  };
  let service: TaxRegimesService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new TaxRegimesService(repository as never);
  });

  it('maps catalogue rows to complete HTTP DTOs with ISO timestamps', async () => {
    repository.findById.mockResolvedValue(makeRow());

    await expect(service.findById(makeContext(), 'regime-id')).resolves.toEqual(
      {
        id: '11111111-1111-4111-8111-111111111111',
        code: 'regime_reel_normal',
        label: 'Régime réel normal',
        description: 'Description administrative.',
        countryCode: 'CM',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
    );
  });

  it('keeps global regimes distinguishable from country-specific regimes', async () => {
    repository.list.mockResolvedValue({
      rows: [makeRow({ countryCode: null })],
      nextCursor: null,
    });

    const result = await service.list(makeContext(), {
      limit: 50,
      isGlobal: true,
    });

    expect(result.items[0]?.countryCode).toBeNull();
    expect(repository.list).toHaveBeenCalledWith(makeContext(), {
      limit: 50,
      isGlobal: true,
    });
  });

  it('requires the active organization in request context before tenant reads', async () => {
    await expect(
      service.listForOrganization(makeContext(), { limit: 50 }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.listForOrganization).not.toHaveBeenCalled();
  });

  it('derives the tenant from request context for applicable regime reads', async () => {
    const ctx = makeContext({
      organizationId: 'org-a',
      organizationIds: ['org-a'],
    });
    repository.listForOrganization.mockResolvedValue({
      rows: [],
      nextCursor: null,
    });
    repository.findByIdForOrganization.mockResolvedValue(
      makeRow({ countryCode: null }),
    );

    await service.listForOrganization(ctx, { limit: 50 });
    expect(repository.listForOrganization).toHaveBeenCalledWith(ctx, 'org-a', {
      limit: 50,
    });

    const result = await service.findByIdForOrganization(ctx, 'regime-id');

    expect(result.countryCode).toBeNull();
    expect(repository.findByIdForOrganization).toHaveBeenCalledWith(
      ctx,
      'org-a',
      'regime-id',
    );
  });

  it('maps duplicate regime codes to a stable conflict', async () => {
    repository.create.mockRejectedValue(
      Object.assign(new Error('duplicate key'), { code: '23505' }),
    );

    await expect(
      service.create(makeContext(), {
        code: 'regime_reel_normal',
        label: 'Régime réel normal',
        description: null,
        countryCode: null,
        isActive: true,
      }),
    ).rejects.toMatchObject({
      response: { status: 409, code: 'tax_regimes.code_conflict' },
    });
  });

  it('maps unknown country references to a client validation error', async () => {
    repository.create.mockRejectedValue(
      Object.assign(new Error('foreign key violation'), { code: '23503' }),
    );

    await expect(
      service.create(makeContext(), {
        code: 'regime_test',
        label: 'Régime test',
        description: null,
        countryCode: 'ZZ',
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects empty updates and invalid regime codes at runtime', () => {
    expect(UpdateTaxRegimeSchema.safeParse({}).success).toBe(false);
    expect(
      CreateTaxRegimeSchema.safeParse({
        code: 'Régime réel',
        label: 'Régime réel normal',
      }).success,
    ).toBe(false);
  });

  it('propagates unrelated persistence errors instead of returning a fallback', async () => {
    const databaseError = new Error('connection lost');
    repository.list.mockRejectedValue(databaseError);

    await expect(service.list(makeContext(), { limit: 50 })).rejects.toBe(
      databaseError,
    );
  });

  it('requires a valid organization context for organization reads', async () => {
    await expect(
      service.findByIdForOrganization(makeContext(), 'regime-id'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});

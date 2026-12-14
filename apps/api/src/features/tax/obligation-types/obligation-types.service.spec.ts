import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TaxObligationTypesRow } from './obligation-types.repository';
import { TaxObligationTypesService } from './obligation-types.service';

function makeContext(): RequestContext {
  return {
    userId: 'platform-user',
    organizationIds: ['organization-id'],
    organizationId: 'organization-id',
    permissions: new Set(['platform.validate_rules']),
    user: null,
    sessionId: 'session-id',
    membershipId: null,
    correlationId: 'correlation-id',
    rateLimitPolicy: null,
  };
}

function makeRow(
  overrides: Partial<TaxObligationTypesRow> = {},
): TaxObligationTypesRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'vat_return',
    label: 'Déclaration de TVA',
    description: 'Déclaration périodique',
    frequency: 'monthly',
    countryCode: 'CM',
    authorityId: '22222222-2222-4222-8222-222222222222',
    authorityCode: 'cm_dgi',
    authorityName: 'Direction Générale des Impôts',
    authorityKind: 'tax',
    authorityCountryCode: 'CM',
    authorityLogoUrl: null,
    authorityWebsiteUrl: 'https://impots.cm',
    logoUrl: 'https://assets.example.test/tax/vat.svg',
    sourceReference: 'Code général des impôts, article 149',
    sourceUrl: 'https://impots.cm/textes',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-02-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('TaxObligationTypesService', () => {
  const ctx = makeContext();
  const repository = {
    findById: vi.fn(),
    list: vi.fn(),
    listForOrganization: vi.fn(),
    findByIdForOrganization: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new TaxObligationTypesService(repository as never);

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('maps database columns to the complete API shape and serializes dates', async () => {
    repository.findById.mockResolvedValue(makeRow());

    await expect(service.findById(ctx, 'obligation-id')).resolves.toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      code: 'vat_return',
      label: 'Déclaration de TVA',
      description: 'Déclaration périodique',
      frequency: 'monthly',
      countryCode: 'CM',
      authority: {
        id: '22222222-2222-4222-8222-222222222222',
        code: 'cm_dgi',
        name: 'Direction Générale des Impôts',
        kind: 'tax',
        countryCode: 'CM',
        logoUrl: null,
        websiteUrl: 'https://impots.cm',
      },
      logoUrl: 'https://assets.example.test/tax/vat.svg',
      sourceReference: 'Code général des impôts, article 149',
      sourceUrl: 'https://impots.cm/textes',
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
    expect(repository.findById).toHaveBeenCalledWith(ctx, 'obligation-id');
  });

  it('does not expose missing or out-of-scope records as existing', async () => {
    repository.findByIdForOrganization.mockResolvedValue(null);

    await expect(
      service.findByIdForOrganization(ctx, 'foreign-id'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findByIdForOrganization).toHaveBeenCalledWith(
      ctx,
      'organization-id',
      'foreign-id',
    );
  });

  it('maps pages while preserving the opaque cursor', async () => {
    repository.list.mockResolvedValue({
      rows: [makeRow()],
      nextCursor: 'opaque-cursor',
    });

    const result = await service.list(ctx, { limit: 25, cursor: undefined });

    expect(result.items).toHaveLength(1);
    expect(result.nextCursor).toBe('opaque-cursor');
    expect(repository.list).toHaveBeenCalledWith(ctx, {
      limit: 25,
      cursor: undefined,
    });
  });

  it('derives organization scope from the authenticated context', async () => {
    repository.listForOrganization.mockResolvedValue({
      rows: [],
      nextCursor: null,
    });
    const query = {
      limit: 50,
      cursor: undefined,
      frequency: 'annual' as const,
    };

    await expect(service.listForOrganization(ctx, query)).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(repository.listForOrganization).toHaveBeenCalledWith(
      ctx,
      'organization-id',
      query,
    );
  });

  it('fails explicitly when organization context is missing', async () => {
    const contextWithoutOrganization = { ...ctx, organizationId: null };

    await expect(
      service.listForOrganization(contextWithoutOrganization, {
        limit: 25,
        cursor: undefined,
      }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.listForOrganization).not.toHaveBeenCalled();
  });

  it('propagates database failures without converting them into success-shaped responses', async () => {
    const databaseError = new Error('database unavailable');
    repository.create.mockRejectedValue(databaseError);

    await expect(
      service.create(ctx, {
        code: 'vat_return',
        label: 'Déclaration de TVA',
        frequency: 'monthly',
        isActive: true,
      }),
    ).rejects.toBe(databaseError);
  });

  it('returns a conflict when referenced types cannot be deleted', async () => {
    const foreignKeyError = Object.assign(new Error('foreign key violation'), {
      code: '23503',
    });
    repository.delete.mockRejectedValue(foreignKeyError);

    const deletion = service.delete(ctx, 'obligation-id');
    await expect(deletion).rejects.toBeInstanceOf(ConflictException);
    await expect(deletion).rejects.toMatchObject({
      response: { status: 409, code: 'tax_obligation_types.referenced' },
    });
  });
});

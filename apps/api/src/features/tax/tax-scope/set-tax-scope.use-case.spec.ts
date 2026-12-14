import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { PlatformTaxScopeAccessRow } from './tax-scope.repository';
import { SetPlatformTaxScopeUseCase } from './set-tax-scope.use-case';

function makeContext(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: '11111111-1111-4111-8111-111111111111',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.validate_rules']),
    user: null,
    sessionId: '22222222-2222-4222-8222-222222222222',
    membershipId: null,
    correlationId: '33333333-3333-4333-8333-333333333333',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeAccess(
  overrides: Partial<PlatformTaxScopeAccessRow> = {},
): PlatformTaxScopeAccessRow {
  return {
    assignedCountryCode: null,
    canValidateTax: true,
    roleCode: 'rules_validator',
    ...overrides,
  };
}

function createHarness() {
  const repository = {
    findAccessForUser: vi.fn(),
    isEnabledCountry: vi.fn(),
    setCurrentCountry: vi.fn(),
  };
  return {
    repository,
    useCase: new SetPlatformTaxScopeUseCase(repository as never),
  };
}

describe('SetPlatformTaxScopeUseCase', () => {
  let harness: ReturnType<typeof createHarness>;

  beforeEach(() => {
    harness = createHarness();
    harness.repository.findAccessForUser.mockResolvedValue(makeAccess());
    harness.repository.isEnabledCountry.mockResolvedValue(true);
    harness.repository.setCurrentCountry.mockImplementation(
      async (_ctx, _userId, _sessionId, countryCode) => countryCode,
    );
  });

  it('returns the active and assigned country scopes for the current session', async () => {
    harness.repository.findAccessForUser.mockResolvedValue(
      makeAccess({ assignedCountryCode: 'CM' }),
    );

    await expect(
      harness.useCase.get(makeContext({ taxCountryCode: 'CM' })),
    ).resolves.toEqual({
      countryCode: 'CM',
      assignedCountryCode: 'CM',
      roleCode: 'rules_validator',
      canSelectCountry: false,
    });
  });

  it('prevents a country-fixed validator from selecting another country', async () => {
    harness.repository.findAccessForUser.mockResolvedValue(
      makeAccess({ assignedCountryCode: 'CM' }),
    );

    await expect(
      harness.useCase.set(makeContext(), { countryCode: 'CF' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(harness.repository.setCurrentCountry).not.toHaveBeenCalled();
  });

  it('rejects disabled countries before writing the session scope', async () => {
    harness.repository.isEnabledCountry.mockResolvedValue(false);

    await expect(
      harness.useCase.set(makeContext(), { countryCode: 'CF' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(harness.repository.setCurrentCountry).not.toHaveBeenCalled();
  });

  it('persists a selected country for a supranational validator', async () => {
    await expect(
      harness.useCase.set(makeContext(), { countryCode: 'CF' }),
    ).resolves.toEqual({
      countryCode: 'CF',
      assignedCountryCode: null,
      roleCode: 'rules_validator',
      canSelectCountry: true,
    });
    expect(harness.repository.setCurrentCountry).toHaveBeenCalledWith(
      expect.any(Object),
      expect.any(String),
      expect.any(String),
      'CF',
    );
  });

  it('rejects a stale or revoked current session', async () => {
    harness.repository.setCurrentCountry.mockResolvedValue(undefined);

    await expect(
      harness.useCase.set(makeContext(), { countryCode: null }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

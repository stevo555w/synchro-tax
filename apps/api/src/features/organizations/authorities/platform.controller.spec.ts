/**
 * Tests unitaires de `PlatformOrganizationAuthoritiesController`.
 *
 * La suite vérifie la délégation au service, la transmission non transformée
 * des identifiants de portée, le passthrough des réponses et la propagation
 * explicite des erreurs métier.
 */
import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ListOrganizationAuthoritiesResponse,
  OrganizationAuthorityResponse,
} from './authorities.dto';
import { PlatformOrganizationAuthoritiesController } from './platform.controller';

const ORGANIZATION_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const AUTHORITY_LINK_ID = 'c8324aef-d487-4e91-a9a8-c68782e37571';

function makeCtx(): RequestContext {
  return {
    userId: 'platform-admin-id',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_users']),
    user: null,
    sessionId: 'platform-session-id',
    membershipId: null,
    correlationId: 'correlation-id',
    rateLimitPolicy: null,
  };
}

function makeAuthorityResponse(): OrganizationAuthorityResponse {
  return {
    id: AUTHORITY_LINK_ID,
    organizationId: ORGANIZATION_ID,
    authority: {
      id: '90d5d45b-6694-4212-bf49-21a56c1cd932',
      code: 'cm_dgi',
      name: 'Direction générale des impôts',
      countryCode: 'CM',
      kind: 'tax',
      logoUrl: null,
    },
    centre: null,
    isPrimary: true,
    status: 'active',
    registeredAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    identifiers: [],
    regimeAssignments: [],
  };
}

describe('PlatformOrganizationAuthoritiesController', () => {
  let controller: PlatformOrganizationAuthoritiesController;
  let service: {
    listForPlatform: ReturnType<typeof vi.fn>;
    findByIdForPlatform: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    service = {
      listForPlatform: vi.fn(),
      findByIdForPlatform: vi.fn(),
    };
    controller = new PlatformOrganizationAuthoritiesController(
      service as never,
    );
  });

  describe('listAuthorities', () => {
    it('returns the service response and scopes the call to the path organization', async () => {
      const ctx = makeCtx();
      const response: ListOrganizationAuthoritiesResponse = {
        items: [makeAuthorityResponse()],
      };
      service.listForPlatform.mockResolvedValue(response);

      await expect(
        controller.listAuthorities(ctx, ORGANIZATION_ID),
      ).resolves.toBe(response);
      expect(service.listForPlatform).toHaveBeenCalledTimes(1);
      expect(service.listForPlatform).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
      );
    });

    it('propagates service errors without replacing them', async () => {
      const error = new Error('database unavailable');
      service.listForPlatform.mockRejectedValue(error);

      await expect(
        controller.listAuthorities(makeCtx(), ORGANIZATION_ID),
      ).rejects.toBe(error);
    });
  });

  describe('findAuthority', () => {
    it('returns the complete authority link and passes both path identifiers', async () => {
      const ctx = makeCtx();
      const response = makeAuthorityResponse();
      service.findByIdForPlatform.mockResolvedValue(response);

      await expect(
        controller.findAuthority(ctx, ORGANIZATION_ID, AUTHORITY_LINK_ID),
      ).resolves.toBe(response);
      expect(service.findByIdForPlatform).toHaveBeenCalledTimes(1);
      expect(service.findByIdForPlatform).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        AUTHORITY_LINK_ID,
      );
    });

    it('propagates an out-of-organization not-found result', async () => {
      const error = new NotFoundException();
      service.findByIdForPlatform.mockRejectedValue(error);

      await expect(
        controller.findAuthority(makeCtx(), ORGANIZATION_ID, AUTHORITY_LINK_ID),
      ).rejects.toBe(error);
    });
  });

  it('exposes only the two authority audit handlers', () => {
    const handlers = Object.getOwnPropertyNames(
      PlatformOrganizationAuthoritiesController.prototype,
    )
      .filter((name) => name !== 'constructor')
      .sort();

    expect(handlers).toEqual(['findAuthority', 'listAuthorities']);
  });
});

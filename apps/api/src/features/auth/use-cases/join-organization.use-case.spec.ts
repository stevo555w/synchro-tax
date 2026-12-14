import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { JoinOrganizationUseCase } from './join-organization.use-case';

const USER_ID = 'user-uuid';
const ORG_ID = 'org-uuid';

function makeContext(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationIds: [],
    organizationId: ORG_ID,
    permissions: new Set(),
    user: {
      id: USER_ID,
      fullName: 'Amina Fotso',
      email: 'amina@example.cm',
      phoneE164: '+237655000000',
      locale: 'fr',
      status: 'active',
      avatarUrl: null,
    },
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'correlation-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

describe('JoinOrganizationUseCase', () => {
  let orgs: { findById: ReturnType<typeof vi.fn> };
  let memberships: { findByOrgAndUser: ReturnType<typeof vi.fn> };
  let parties: {
    findByOrgAndUser: ReturnType<typeof vi.fn>;
    createForUser: ReturnType<typeof vi.fn>;
  };
  let useCase: JoinOrganizationUseCase;

  beforeEach(() => {
    orgs = { findById: vi.fn() };
    memberships = { findByOrgAndUser: vi.fn() };
    parties = {
      findByOrgAndUser: vi.fn(),
      createForUser: vi.fn(),
    };
    useCase = new JoinOrganizationUseCase(
      orgs as never,
      memberships as never,
      parties as never,
    );
    orgs.findById.mockResolvedValue({
      id: ORG_ID,
      isMarketplacePublic: true,
      closedAt: null,
    });
    memberships.findByOrgAndUser.mockResolvedValue(null);
    parties.findByOrgAndUser.mockResolvedValue(null);
    parties.createForUser.mockResolvedValue({
      id: 'party-uuid',
      isCustomer: true,
      isSupplier: false,
    });
  });

  it('refuse une session sans organisation de portail', async () => {
    await expect(
      useCase.execute(makeContext({ organizationId: null })),
    ).rejects.toThrow(BadRequestException);
    expect(parties.createForUser).not.toHaveBeenCalled();
  });

  it('masque une organisation absente ou non publiée', async () => {
    orgs.findById.mockResolvedValue(null);

    await expect(useCase.execute(makeContext())).rejects.toThrow(
      NotFoundException,
    );
    expect(parties.createForUser).not.toHaveBeenCalled();
  });

  it('ne convertit pas un accès staff en accès client', async () => {
    memberships.findByOrgAndUser.mockResolvedValue({
      id: 'membership-uuid',
      status: 'active',
    });

    await expect(useCase.execute(makeContext())).rejects.toThrow(
      ConflictException,
    );
    expect(parties.createForUser).not.toHaveBeenCalled();
  });

  it('retourne le rattachement existant sans créer de doublon', async () => {
    parties.findByOrgAndUser.mockResolvedValue({
      id: 'party-existing',
      isCustomer: true,
      isSupplier: false,
    });

    await expect(useCase.execute(makeContext())).resolves.toEqual({
      organizationId: ORG_ID,
      businessPartyId: 'party-existing',
      isCustomer: true,
      alreadyJoined: true,
    });
    expect(parties.createForUser).not.toHaveBeenCalled();
  });

  it('crée une fiche cliente depuis le profil authentifié et le scope de session', async () => {
    await expect(useCase.execute(makeContext())).resolves.toEqual({
      organizationId: ORG_ID,
      businessPartyId: 'party-uuid',
      isCustomer: true,
      alreadyJoined: false,
    });

    expect(orgs.findById).toHaveBeenCalledWith(
      { userId: USER_ID, organizationIds: [ORG_ID] },
      ORG_ID,
    );
    expect(parties.createForUser).toHaveBeenCalledWith(
      { userId: USER_ID, organizationIds: [ORG_ID] },
      {
        organizationId: ORG_ID,
        userId: USER_ID,
        name: 'Amina Fotso',
        email: 'amina@example.cm',
        phone: '+237655000000',
        isCustomer: true,
        isSupplier: false,
        signupSource: 'landing',
        invitedBy: null,
      },
    );
  });
});

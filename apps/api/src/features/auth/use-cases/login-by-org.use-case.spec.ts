/**
 * Rôle : Tests unitaires de `LoginByOrgUseCase`. Tous les repositories
 * et `LoginUseCase` mockés — aucune connexion DB.
 *
 * Vérifie :
 *   - slug inconnu → 404 (anti-énumération)
 *   - org non publiée → 404
 *   - org fermée → 404
 *   - happy path staff → `{ token, response }` avec `isStaff: true`
 *   - happy path client → `isCustomer: true`
 *   - happy path onboarding → `needsOnboarding: true`
 *   - `organizationId = org.id` propagé à `LoginUseCase`
 *   - le jeton n'apparaît JAMAIS dans `response`
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/login-by-org.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migration d'origine : 0024_organization_marketplace
 */

import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { LoginByOrgUseCase } from './login-by-org.use-case';

function makeCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

const BASE_ORG = {
  id: 'org-uuid',
  slug: 'acme-cm',
  legalName: 'Acme SARL',
  tradeName: null as string | null,
  logoUrl: 'https://cdn.example/acme.png',
  isMarketplacePublic: true,
  closedAt: null as Date | null,
};

const BASE_LOGIN_RESULT = {
  kind: 'session' as const,
  token: 'guc_abc_def',
  session: {
    id: 'session-uuid',
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0',
    createdAt: '2026-06-01T10:00:00.000Z',
    lastSeenAt: '2026-06-01T10:00:00.000Z',
    expiresAt: '2026-06-02T10:00:00.000Z',
    revokedAt: null,
    revocationReason: null,
    deviceId: null,
    organizationId: 'org-uuid',
    isCurrent: true,
  },
  user: {
    id: 'user-uuid',
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    emailVerifiedAt: '2026-01-01T00:00:00.000Z',
    phoneE164: null,
    phoneVerifiedAt: null,
    status: 'active',
    locale: 'fr',
    lastLoginAt: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    anonymizedAt: null,
  },
};

describe('LoginByOrgUseCase', () => {
  let orgs: { findBySlug: ReturnType<typeof vi.fn> };
  let memberships: { findByOrgAndUser: ReturnType<typeof vi.fn> };
  let parties: { findByOrgAndUser: ReturnType<typeof vi.fn> };
  let login: { execute: ReturnType<typeof vi.fn> };
  let useCase: LoginByOrgUseCase;

  beforeEach(() => {
    orgs = { findBySlug: vi.fn() };
    memberships = { findByOrgAndUser: vi.fn() };
    parties = { findByOrgAndUser: vi.fn() };
    login = { execute: vi.fn() };
    useCase = new LoginByOrgUseCase(
      orgs as never,
      memberships as never,
      parties as never,
      login as never,
    );
  });

  const body = { email: 'amina@example.cm', password: 'pwd' };
  const http = {
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0',
    deviceId: null,
  };
  const TTL = 86_400;

  it('slug inconnu → 404 (anti-énumération)', async () => {
    orgs.findBySlug.mockResolvedValue(null);

    await expect(
      useCase.execute(makeCtx(), 'unknown', body, http, TTL),
    ).rejects.toThrow(NotFoundException);
    expect(login.execute).not.toHaveBeenCalled();
  });

  it('org non publiée → 404', async () => {
    orgs.findBySlug.mockResolvedValue({
      ...BASE_ORG,
      isMarketplacePublic: false,
    });

    await expect(
      useCase.execute(makeCtx(), 'acme-cm', body, http, TTL),
    ).rejects.toThrow(NotFoundException);
    expect(login.execute).not.toHaveBeenCalled();
  });

  it('org fermée → 404', async () => {
    orgs.findBySlug.mockResolvedValue({
      ...BASE_ORG,
      closedAt: new Date('2026-01-01'),
    });

    await expect(
      useCase.execute(makeCtx(), 'acme-cm', body, http, TTL),
    ).rejects.toThrow(NotFoundException);
  });

  it('staff → isStaff:true, isCustomer:false, needsOnboarding:false', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    login.execute.mockResolvedValue(BASE_LOGIN_RESULT);
    memberships.findByOrgAndUser.mockResolvedValue({ id: 'm-uuid' });
    parties.findByOrgAndUser.mockResolvedValue(null);

    const result = await useCase.execute(makeCtx(), 'acme-cm', body, http, TTL);

    expect(result.token).toBe('guc_abc_def');
    expect(
      (result.response as unknown as Record<string, unknown>).token,
    ).toBeUndefined();
    expect(result.response.isStaff).toBe(true);
    expect(result.response.isCustomer).toBe(false);
    expect(result.response.needsOnboarding).toBe(false);
    expect(result.response.organization).toEqual({
      id: 'org-uuid',
      slug: 'acme-cm',
      displayName: 'Acme SARL',
      logoUrl: 'https://cdn.example/acme.png',
    });
  });

  it('client → isCustomer:true', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    login.execute.mockResolvedValue(BASE_LOGIN_RESULT);
    memberships.findByOrgAndUser.mockResolvedValue(null);
    parties.findByOrgAndUser.mockResolvedValue({ id: 'p-uuid' });

    const result = await useCase.execute(makeCtx(), 'acme-cm', body, http, TTL);

    expect(result.response.isStaff).toBe(false);
    expect(result.response.isCustomer).toBe(true);
    expect(result.response.needsOnboarding).toBe(false);
  });

  it('ni staff ni client → needsOnboarding:true', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    login.execute.mockResolvedValue(BASE_LOGIN_RESULT);
    memberships.findByOrgAndUser.mockResolvedValue(null);
    parties.findByOrgAndUser.mockResolvedValue(null);

    const result = await useCase.execute(makeCtx(), 'acme-cm', body, http, TTL);

    expect(result.response.needsOnboarding).toBe(true);
  });

  it('passe organizationId=org.id à LoginUseCase', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    login.execute.mockResolvedValue(BASE_LOGIN_RESULT);
    memberships.findByOrgAndUser.mockResolvedValue(null);
    parties.findByOrgAndUser.mockResolvedValue(null);

    await useCase.execute(makeCtx(), 'acme-cm', body, http, TTL);

    expect(login.execute).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ organizationId: 'org-uuid' }),
    );
  });

  it('vérifie les appartenances avec un contexte authentifié et scoped', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    login.execute.mockResolvedValue(BASE_LOGIN_RESULT);
    memberships.findByOrgAndUser.mockResolvedValue(null);
    parties.findByOrgAndUser.mockResolvedValue(null);

    await useCase.execute(makeCtx(), 'acme-cm', body, http, TTL);

    const authenticatedContext = {
      userId: 'user-uuid',
      organizationIds: ['org-uuid'],
    };
    expect(memberships.findByOrgAndUser).toHaveBeenCalledWith(
      authenticatedContext,
      'org-uuid',
      'user-uuid',
    );
    expect(parties.findByOrgAndUser).toHaveBeenCalledWith(
      authenticatedContext,
      'org-uuid',
      'user-uuid',
    );
  });

  it('utilise tradeName si présent, sinon legalName', async () => {
    orgs.findBySlug.mockResolvedValue({
      ...BASE_ORG,
      tradeName: 'Acme Distribution',
    });
    login.execute.mockResolvedValue(BASE_LOGIN_RESULT);
    memberships.findByOrgAndUser.mockResolvedValue(null);
    parties.findByOrgAndUser.mockResolvedValue(null);

    const result = await useCase.execute(makeCtx(), 'acme-cm', body, http, TTL);

    expect(result.response.organization.displayName).toBe('Acme Distribution');
  });
});

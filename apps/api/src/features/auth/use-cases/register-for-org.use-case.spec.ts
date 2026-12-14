/**
 * Rôle : Tests unitaires de `RegisterForOrgUseCase`. Tous les repositories
 * et `RegisterUseCase` mockés — aucune connexion DB.
 *
 * Vérifie :
 *   - slug inconnu → 404 (anti-énumération)
 *   - org non publiée → 404
 *   - org fermée → 404
 *   - happy path → user + businessPartyId retournés, sans codes de vérification
 *   - `organizationId = org.id` propagé à `createForUser`
 *   - `is_customer = true`, `is_supplier = false`, `signup_source = 'landing'`
 *   - aucune session créée (pas de cookie)
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/register-for-org.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migration d'origine : 0024_organization_marketplace
 */

import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { RegisterForOrgUseCase } from './register-for-org.use-case';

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

const BASE_REGISTER_RESULT = {
  user: {
    id: 'user-uuid',
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    phoneE164: null,
    status: 'pending_verification' as const,
  },
  linkWatchIds: { email: 'watch-email' },
};

describe('RegisterForOrgUseCase', () => {
  let orgs: { findBySlug: ReturnType<typeof vi.fn> };
  let parties: { createForUser: ReturnType<typeof vi.fn> };
  let register: { execute: ReturnType<typeof vi.fn> };
  let useCase: RegisterForOrgUseCase;

  beforeEach(() => {
    orgs = { findBySlug: vi.fn() };
    parties = { createForUser: vi.fn() };
    register = { execute: vi.fn() };
    useCase = new RegisterForOrgUseCase(
      orgs as never,
      parties as never,
      register as never,
    );
  });

  const body = {
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    password: 'CorrectHorseBattery&123',
    locale: 'fr' as const,
    acceptedConsents: [
      { consent: 'terms_of_use' as const, documentVersion: '1.0' },
      {
        consent: 'personal_data_processing' as const,
        documentVersion: '1.0',
      },
    ],
  };

  it('slug inconnu → 404 (anti-énumération)', async () => {
    orgs.findBySlug.mockResolvedValue(null);

    await expect(useCase.execute(makeCtx(), 'unknown', body)).rejects.toThrow(
      NotFoundException,
    );
    expect(register.execute).not.toHaveBeenCalled();
  });

  it('org non publiée → 404', async () => {
    orgs.findBySlug.mockResolvedValue({
      ...BASE_ORG,
      isMarketplacePublic: false,
    });

    await expect(useCase.execute(makeCtx(), 'acme-cm', body)).rejects.toThrow(
      NotFoundException,
    );
    expect(register.execute).not.toHaveBeenCalled();
  });

  it('org fermée → 404', async () => {
    orgs.findBySlug.mockResolvedValue({
      ...BASE_ORG,
      closedAt: new Date('2026-01-01'),
    });

    await expect(useCase.execute(makeCtx(), 'acme-cm', body)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('happy path → user + party + organization, sans code de vérification', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    register.execute.mockResolvedValue(BASE_REGISTER_RESULT);
    parties.createForUser.mockResolvedValue({
      id: 'party-uuid',
      isCustomer: true,
      isSupplier: false,
    });

    const result = await useCase.execute(makeCtx(), 'acme-cm', body);

    expect(result.user.id).toBe('user-uuid');
    expect(result).not.toHaveProperty('challenges');
    expect(result.linkWatchIds).toEqual({ email: 'watch-email' });
    expect(result.businessPartyId).toBe('party-uuid');
    expect(result.organization).toEqual({
      id: 'org-uuid',
      slug: 'acme-cm',
      displayName: 'Acme SARL',
      logoUrl: 'https://cdn.example/acme.png',
    });
  });

  it('passe organizationId=org.id à createForUser', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    register.execute.mockResolvedValue(BASE_REGISTER_RESULT);
    parties.createForUser.mockResolvedValue({
      id: 'party-uuid',
      isCustomer: true,
      isSupplier: false,
    });

    await useCase.execute(makeCtx(), 'acme-cm', body);

    expect(parties.createForUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-uuid',
        organizationIds: ['org-uuid'],
      }),
      expect.objectContaining({
        organizationId: 'org-uuid',
        userId: 'user-uuid',
        isCustomer: true,
        isSupplier: false,
        signupSource: 'landing',
        invitedBy: null,
      }),
    );
  });

  it('aucune session créée (retour = DTO, pas de cookie)', async () => {
    orgs.findBySlug.mockResolvedValue(BASE_ORG);
    register.execute.mockResolvedValue(BASE_REGISTER_RESULT);
    parties.createForUser.mockResolvedValue({
      id: 'party-uuid',
      isCustomer: true,
      isSupplier: false,
    });

    const result = await useCase.execute(makeCtx(), 'acme-cm', body);

    // Le résultat n'a PAS de champ `token` ni `session` — pas de cookie
    expect(
      (result as unknown as Record<string, unknown>).token,
    ).toBeUndefined();
    expect(
      (result as unknown as Record<string, unknown>).session,
    ).toBeUndefined();
    expect(result.user.status).toBe('pending_verification');
  });

  it('utilise tradeName si présent', async () => {
    orgs.findBySlug.mockResolvedValue({
      ...BASE_ORG,
      tradeName: 'Acme Distribution',
    });
    register.execute.mockResolvedValue(BASE_REGISTER_RESULT);
    parties.createForUser.mockResolvedValue({
      id: 'party-uuid',
      isCustomer: true,
      isSupplier: false,
    });

    const result = await useCase.execute(makeCtx(), 'acme-cm', body);

    expect(result.organization.displayName).toBe('Acme Distribution');
  });
});

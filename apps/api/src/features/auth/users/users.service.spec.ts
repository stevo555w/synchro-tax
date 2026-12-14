/**
 * Rôle : Tests unitaires de `UsersService`. Repository mocké via
 * `vi.fn()` — aucune connexion DB, aucun réseau.
 *
 * Vérifie les règles métier pures :
 *   - existence (404 si absent)
 *   - unicité email / téléphone (409 si collision)
 *   - transitions de statut (400 si non autorisée)
 *   - idempotence de l'anonymisation
 *   - mapping `UserRow` → `UserResponse` (retrait des champs sensibles)
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/users/users.service.ts`
 *   - `apps/api/src/features/auth/users/users.repository.ts` (type seulement)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * À respecter :
 *   - Chaque test prépare un repository mock qui ne répond QUE ce que
 *     le test attend. Pas de fixtures globales magiques.
 *   - `UserRow` construit via un factory `makeUserRow(overrides)`.
 *   - Aucune assertion sur l'implémentation SQL (c'est le rôle des
 *     tests d'intégration, pas des unit tests).
 *
 * Migrations d'origine : 0002_identity
 */

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { UserRow } from './users.repository';
import { UsersService } from './users.service';

/** Contexte tenant minimal pour les tests. */
function makeCtx(): TenantContext {
  return { userId: 'admin-uuid', organizationIds: [] };
}

/** Ligne `users` par défaut — surchargée par test. */
function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'user-uuid',
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    avatarUrl: null,
    phoneE164: '+237655000000',
    phoneVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    passwordHash: '$argon2id$...',
    status: 'active',
    locale: 'fr',
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: new Date('2026-06-01T10:00:00Z'),
    passwordChangedAt: null,
    anonymizedAt: null,
    createdAt: new Date('2025-01-01T00:00:00Z'),
    updatedAt: new Date('2026-06-01T10:00:00Z'),
    identityProvider: null,
    identitySubject: null,
    ...overrides,
  };
}

describe('UsersService', () => {
  let repo: ReturnType<typeof makeRepo>;
  let service: UsersService;

  function makeRepo() {
    return {
      findById: vi.fn(),
      findAdminById: vi.fn(),
      findByEmail: vi.fn(),
      findByPhone: vi.fn(),
      listEffectiveRolePermissions: vi.fn(),
      list: vi.fn(),
      update: vi.fn(),
      changeStatus: vi.fn(),
      anonymize: vi.fn(),
    };
  }

  beforeEach(() => {
    repo = makeRepo();
    // Cast : le service n'utilise que les méthodes de l'interface
    // fonctionnelle, pas l'héritage SqlRepository.
    service = new UsersService(repo as never);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findById
  // ══════════════════════════════════════════════════════════════════════════

  describe('findById', () => {
    it('appelle repository.findById avec ctx et id', async () => {
      const row = makeUserRow();
      repo.findAdminById.mockResolvedValue({
        ...row,
        platformRoles: ['platform_admin'],
        organizationRoles: [],
      });

      await service.findById(makeCtx(), 'user-uuid');

      expect(repo.findAdminById).toHaveBeenCalledTimes(1);
      expect(repo.findAdminById).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'admin-uuid' }),
        'user-uuid',
      );
    });

    it('retire password_hash et champs sensibles de la réponse', async () => {
      repo.findAdminById.mockResolvedValue({
        ...makeUserRow(),
        platformRoles: ['platform_admin'],
        organizationRoles: [],
      });

      const result = await service.findById(makeCtx(), 'user-uuid');

      expect(result).not.toHaveProperty('passwordHash');
      expect(result).not.toHaveProperty('failedLoginCount');
      expect(result).not.toHaveProperty('lockedUntil');
      expect(result).not.toHaveProperty('identityProvider');
      expect(result).not.toHaveProperty('identitySubject');
      expect(result.platformRoles).toEqual(['platform_admin']);
    });

    it('lance NotFoundException si la ligne est absente', async () => {
      repo.findAdminById.mockResolvedValue(null);

      await expect(service.findById(makeCtx(), 'user-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('list', () => {
    it('inclut les rôles plateforme et organisation dans la réponse de liste', async () => {
      const organizationRole = {
        roleCode: 'org_owner',
        roleLabel: 'Propriétaire',
        organizationId: 'organization-uuid',
        organizationName: 'GUC Services',
      };
      repo.list.mockResolvedValue({
        rows: [
          {
            ...makeUserRow(),
            platformRoles: ['platform_admin'],
            organizationRoles: [organizationRole],
          },
        ],
        nextCursor: null,
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(result.items[0]?.platformRoles).toEqual(['platform_admin']);
      expect(result.items[0]?.organizationRoles).toEqual([organizationRole]);
      expect(result.items[0]).not.toHaveProperty('passwordHash');
    });
  });

  describe('listUserPermissions', () => {
    it('retourne les permissions décrites avec la provenance du grant organisationnel', async () => {
      const grantedAt = new Date('2026-03-10T09:30:00.000Z');
      repo.findById.mockResolvedValue(makeUserRow());
      repo.listEffectiveRolePermissions.mockResolvedValue([
        {
          assignmentId: 'grant-uuid',
          source: 'organization',
          roleId: 'role-uuid',
          roleCode: 'org_owner',
          roleLabel: 'Propriétaire',
          membershipId: 'membership-uuid',
          organizationId: 'organization-uuid',
          organizationName: 'GUC Services',
          reason: null,
          grantedBy: 'grantor-uuid',
          grantedByFullName: 'Administrateur',
          grantedAt,
          periodFrom: '2026-01-01',
          periodTo: null,
          validUntil: null,
          permissions: [
            {
              code: 'organization.manage',
              description: 'Gérer l’organisation',
            },
          ],
        },
      ]);

      const result = await service.listUserPermissions(makeCtx(), 'user-uuid');

      expect(result.items).toEqual([
        {
          assignmentId: 'grant-uuid',
          source: 'organization',
          roleId: 'role-uuid',
          roleCode: 'org_owner',
          roleLabel: 'Propriétaire',
          membershipId: 'membership-uuid',
          organizationId: 'organization-uuid',
          organizationName: 'GUC Services',
          reason: null,
          grantedBy: 'grantor-uuid',
          grantedByFullName: 'Administrateur',
          grantedAt: '2026-03-10T09:30:00.000Z',
          periodFrom: '2026-01-01',
          periodTo: null,
          validUntil: null,
          permissions: [
            {
              code: 'organization.manage',
              description: 'Gérer l’organisation',
            },
          ],
        },
      ]);
      expect(repo.listEffectiveRolePermissions).toHaveBeenCalledWith(
        makeCtx(),
        'user-uuid',
      );
    });

    it('lance NotFoundException si le compte est absent', async () => {
      repo.findById.mockResolvedValue(null);

      await expect(
        service.listUserPermissions(makeCtx(), 'missing-user'),
      ).rejects.toThrow(NotFoundException);
      expect(repo.listEffectiveRolePermissions).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // update
  // ══════════════════════════════════════════════════════════════════════════

  describe('update', () => {
    it("refuse si l'utilisateur n'existe pas", async () => {
      repo.findById.mockResolvedValue(null);

      await expect(
        service.update(makeCtx(), 'user-uuid', { fullName: 'X Y' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('transmet uniquement le profil modifiable au repository', async () => {
      const current = makeUserRow();
      const updated = makeUserRow({ fullName: 'Amina N. Fotso', locale: 'en' });
      repo.findById.mockResolvedValue(current);
      repo.update.mockResolvedValue(updated);

      const result = await service.update(makeCtx(), 'user-uuid', {
        fullName: 'Amina N. Fotso',
        locale: 'en',
      });

      expect(repo.update).toHaveBeenCalledWith(makeCtx(), 'user-uuid', {
        fullName: 'Amina N. Fotso',
        locale: 'en',
      });
      expect(result.fullName).toBe('Amina N. Fotso');
      expect(result.locale).toBe('en');
    });

    it('does not perform contact lookups for profile updates', async () => {
      repo.findById.mockResolvedValue(makeUserRow());
      repo.update.mockResolvedValue(makeUserRow());

      await service.update(makeCtx(), 'user-uuid', {
        fullName: 'Amina N. Fotso',
      });

      expect(repo.findByEmail).not.toHaveBeenCalled();
      expect(repo.findByPhone).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // changeStatus
  // ══════════════════════════════════════════════════════════════════════════

  describe('changeStatus', () => {
    it('refuse un statut source introuvable (404)', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(
        service.changeStatus(makeCtx(), 'user-uuid', { status: 'locked' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuse une transition invalide (active → active)', async () => {
      repo.findById.mockResolvedValue(makeUserRow({ status: 'active' }));
      await expect(
        service.changeStatus(makeCtx(), 'user-uuid', { status: 'active' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuse de sortir de l’état anonymized', async () => {
      repo.findById.mockResolvedValue(makeUserRow({ status: 'anonymized' }));
      await expect(
        service.changeStatus(makeCtx(), 'user-uuid', { status: 'active' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepte active → locked', async () => {
      repo.findById.mockResolvedValue(makeUserRow({ status: 'active' }));
      repo.changeStatus.mockResolvedValue(makeUserRow({ status: 'locked' }));

      const result = await service.changeStatus(makeCtx(), 'user-uuid', {
        status: 'locked',
        reason: 'Compte compromis',
      });

      expect(repo.changeStatus).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'locked',
      );
      expect(result.status).toBe('locked');
    });

    it('accepte pending_verification → active', async () => {
      repo.findById.mockResolvedValue(
        makeUserRow({ status: 'pending_verification' }),
      );
      repo.changeStatus.mockResolvedValue(makeUserRow({ status: 'active' }));

      const result = await service.changeStatus(makeCtx(), 'user-uuid', {
        status: 'active',
      });
      expect(result.status).toBe('active');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // anonymize
  // ══════════════════════════════════════════════════════════════════════════

  describe('anonymize', () => {
    it('efface les PII et passe le statut à anonymized', async () => {
      repo.findById.mockResolvedValue(makeUserRow());
      const anonymized = makeUserRow({
        status: 'anonymized',
        email: null,
        phoneE164: null,
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
        passwordHash: null,
        identityProvider: null,
        identitySubject: null,
        anonymizedAt: new Date(),
      });
      repo.anonymize.mockResolvedValue(anonymized);

      const result = await service.anonymize(makeCtx(), 'user-uuid', {
        reason: 'Demande RGPD #DR-2026-001',
      });

      expect(repo.anonymize).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
      );
      expect(result.status).toBe('anonymized');
      expect(result.email).toBeNull();
      expect(result.phoneE164).toBeNull();
    });

    it('est idempotent : ne rappelle pas anonymize si déjà anonymisé', async () => {
      repo.findById.mockResolvedValue(makeUserRow({ status: 'anonymized' }));

      await service.anonymize(makeCtx(), 'user-uuid', {
        reason: 'Demande RGPD #DR-2026-002',
      });

      expect(repo.anonymize).not.toHaveBeenCalled();
    });
  });
});

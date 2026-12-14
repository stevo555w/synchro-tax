/**
 * Rôle : Tests unitaires du `BusinessPartiesService`.
 *
 * Périmètre :
 *   - Pass-through repo pour `findById`, `list`
 *   - 404 sur `findById`, `update`, `archive` si introuvable
 *   - `create` — `organizationId` déduit de `ctx` (500 si absent)
 *   - `update` — verrou optimiste : 404 (introuvable) vs 409 (version
 *     périmée), distinction via re-fetch
 *   - `archive` — distinction 404 (jamais existé) vs 409 (déjà archivé)
 *   - Mapping row → DTO (Dates → ISO 8601, `signupAt`/`archivedAt`
 *     nullables)
 *   - Aucun throw sur `list` (page vide valide)
 *
 * Dépend de :
 *   - `./business-parties.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { BusinessPartiesRow } from './business-parties.repository';
import { BusinessPartiesService } from './business-parties.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const PARTY_ID = '33333333-3333-4333-8333-333333333333';
const LINKED_USER_ID = '44444444-4444-4444-8444-444444444444';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['parties.read', 'parties.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<BusinessPartiesRow> = {},
): BusinessPartiesRow {
  return {
    id: PARTY_ID,
    organizationId: ORG_ID,
    name: 'Atelier Nguemo Couture',
    isCustomer: true,
    isSupplier: false,
    phone: '+237612345678',
    email: 'contact@atelier-nguemo.cm',
    city: 'Douala',
    address: '12 rue de la Réunification',
    logoUrl: null,
    taxIdentifier: 'P012345678912M',
    taxIdentifierScheme: 'cm_niu',
    countryCode: 'CM',
    notes: null,
    userId: null,
    signupSource: 'manual',
    invitedBy: null,
    signupAt: null,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    archivedAt: null,
    rowVersion: 1,
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    archive: ReturnType<typeof vi.fn>;
  };
  service: BusinessPartiesService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    archive: vi.fn(),
  };
  const service = new BusinessPartiesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('BusinessPartiesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : DTO mappé (Dates → ISO, nullables préservés)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());

      const result = await h.service.findById(ctx, PARTY_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, PARTY_ID);
      expect(result.createdAt).toBe('2026-01-15T08:00:00.000Z');
      expect(result.updatedAt).toBe('2026-01-15T08:00:00.000Z');
      expect(result.signupAt).toBeNull();
      expect(result.archivedAt).toBeNull();
      expect(result.signupSource).toBe('manual');
      expect(result.userId).toBeNull();
    });

    it('happy path : tier lié à un compte (userId + signupAt renseignés)', async () => {
      h.repo.findById.mockResolvedValue(
        makeRow({
          userId: LINKED_USER_ID,
          signupSource: 'invitation',
          invitedBy: USER_ID,
          signupAt: new Date('2026-02-01T10:00:00Z'),
        }),
      );

      const result = await h.service.findById(ctx, PARTY_ID);

      expect(result.userId).toBe(LINKED_USER_ID);
      expect(result.signupSource).toBe('invitation');
      expect(result.invitedBy).toBe(USER_ID);
      expect(result.signupAt).toBe('2026-02-01T10:00:00.000Z');
    });

    it('happy path : tier archivé (archivedAt ISO)', async () => {
      h.repo.findById.mockResolvedValue(
        makeRow({ archivedAt: new Date('2026-03-01T08:00:00Z') }),
      );

      const result = await h.service.findById(ctx, PARTY_ID);

      expect(result.archivedAt).toBe('2026-03-01T08:00:00.000Z');
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, PARTY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code business_parties.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, PARTY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'business_parties.not_found',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'aaaa' })],
        nextCursor: 'cursor-opaque',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-opaque');
    });

    it('page vide → { items: [], nextCursor: null } (pas de throw)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('filtres passés tels quels', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        isCustomer: true,
        isSupplier: false,
        includeArchived: true,
        hasUser: true,
        q: 'nguemo',
        countryCode: 'CM',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        isCustomer: true,
        isSupplier: false,
        includeArchived: true,
        hasUser: true,
        q: 'nguemo',
        countryCode: 'CM',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const validInput = {
      name: 'Atelier Nguemo Couture',
      isCustomer: true,
      isSupplier: false,
      phone: '+237612345678',
      email: 'contact@atelier-nguemo.cm',
      city: 'Douala',
      address: '12 rue de la Réunification',
      logoUrl: null,
      taxIdentifier: 'P012345678912M',
      taxIdentifierScheme: 'cm_niu',
      countryCode: 'CM',
      notes: null,
    };

    it('happy path : passe (ctx, orgId, input) au repo', async () => {
      h.repo.create.mockResolvedValue(makeRow());

      const result = await h.service.create(ctx, validInput);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, ORG_ID, validInput);
      expect(result.signupSource).toBe('manual');
      expect(result.userId).toBeNull();
    });

    it('500 si ctx.organizationId absent (repo non appelé)', async () => {
      await expect(
        h.service.create(
          makeCtx({ organizationId: null, organizationIds: [] }),
          validInput,
        ),
      ).rejects.toThrow(InternalServerErrorException);

      expect(h.repo.create).not.toHaveBeenCalled();
    });

    it('propagation ConflictException (409 — FK invalide)', async () => {
      h.repo.create.mockRejectedValue(
        new ConflictException('country_code not found'),
      );

      await expect(h.service.create(ctx, validInput)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path sans verrou : patch name', async () => {
      h.repo.update.mockResolvedValue(
        makeRow({ name: 'Nouveau nom', rowVersion: 2 }),
      );

      const result = await h.service.update(ctx, PARTY_ID, {
        name: 'Nouveau nom',
      });

      expect(h.repo.update).toHaveBeenCalledWith(
        ctx,
        PARTY_ID,
        {
          name: 'Nouveau nom',
        },
        undefined,
      );
      expect(result.name).toBe('Nouveau nom');
      expect(result.rowVersion).toBe(2);
    });

    it('happy path avec verrou : expectedRowVersion transmis', async () => {
      h.repo.update.mockResolvedValue(makeRow({ rowVersion: 3 }));

      await h.service.update(ctx, PARTY_ID, {
        name: 'Patch',
        rowVersion: 2,
      });

      expect(h.repo.update).toHaveBeenCalledWith(
        ctx,
        PARTY_ID,
        {
          name: 'Patch',
          rowVersion: 2,
        },
        2,
      );
    });

    it('404 si introuvable (rowVersion non fourni)', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, PARTY_ID, { name: 'X' }),
      ).rejects.toThrow(NotFoundException);
      // Pas de re-fetch inutile quand rowVersion absent
      expect(h.repo.findById).not.toHaveBeenCalled();
    });

    it('404 si introuvable (rowVersion fourni, findById → null)', async () => {
      h.repo.update.mockResolvedValue(null);
      h.repo.findById.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, PARTY_ID, { name: 'X', rowVersion: 5 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('409 version_conflict si rowVersion fourni mais version périmée', async () => {
      h.repo.update.mockResolvedValue(null);
      // Le re-fetch trouve la row avec une version différente
      h.repo.findById.mockResolvedValue(makeRow({ rowVersion: 7 }));

      await expect(
        h.service.update(ctx, PARTY_ID, { name: 'X', rowVersion: 3 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'business_parties.version_conflict',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // archive
  // ──────────────────────────────────────────────────────────────────────

  describe('archive', () => {
    it('happy path : archive → void', async () => {
      h.repo.archive.mockResolvedValue(
        makeRow({ archivedAt: new Date('2026-03-01T08:00:00Z') }),
      );

      await expect(h.service.archive(ctx, PARTY_ID)).resolves.toBeUndefined();

      expect(h.repo.archive).toHaveBeenCalledWith(ctx, PARTY_ID);
      // Pas de re-fetch si archive réussit
      expect(h.repo.findById).not.toHaveBeenCalled();
    });

    it('404 si introuvable (findById → null après archive null)', async () => {
      h.repo.archive.mockResolvedValue(null);
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.archive(ctx, PARTY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('409 already_archived si déjà archivé (findById → row)', async () => {
      h.repo.archive.mockResolvedValue(null);
      h.repo.findById.mockResolvedValue(
        makeRow({ archivedAt: new Date('2026-02-01T08:00:00Z') }),
      );

      await expect(h.service.archive(ctx, PARTY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'business_parties.already_archived',
        }),
      });
    });
  });
});

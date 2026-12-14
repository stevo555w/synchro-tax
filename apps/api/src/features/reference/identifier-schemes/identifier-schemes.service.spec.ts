/**
 * Rôle : Tests unitaires du `IdentifierSchemesService`. Le
 * `IdentifierSchemesRepository` est mocké via `vi.fn()` — aucune
 * connexion DB, aucun réseau.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT :
 *   - La délégation au repo (6 méthodes : findByCode, list,
 *     listByCountry, create, update, delete)
 *   - Le mapping `IdentifierSchemesRow → IdentifierSchemeResponse`
 *     (7 champs dont `countryCode` et `formatRegex` nullables)
 *   - Les exceptions typées (404 `identifier_schemes.not_found`)
 *   - La propagation des erreurs PG (le service ne les catch PAS)
 *
 *   **L'invariant `formatRegex ⇔ formatConfirmed`** est appliqué par
 *   le Zod pipe (`.refine()`) au contrôleur, PAS par le service — les
 *   tests ne simulent PAS le pipe (ils vérifient que le service
 *   transmet le DTO tel quel). Un test anti-régression vérifie que le
 *   service NE FAIT PAS de validation supplémentaire.
 *
 * ⚠️ **`countryCode` nullable** — un schéma peut être global
 *    (`countryCode: null`) ou national. Les deux cas sont testés dans
 *    le mapping (`null` préservé, string préservée).
 *
 * ⚠️ **Pas de `requireOrgId`** — table globale plateforme.
 *    `ctx.organizationId = null` dans tous les tests.
 *
 * Stratégie :
 *   - Instanciation directe : `new IdentifierSchemesService(mockRepo)`.
 *   - Un harness expose 6 méthodes mockées.
 *
 * Couverture exhaustive :
 *   - **findByCode** :
 *     - happy : retourne le DTO mappé
 *     - 404 si repo retourne null
 *     - 404 code `identifier_schemes.not_found`
 *     - propagation erreur inattendue
 *   - **list** :
 *     - happy : `{ items, nextCursor }` mappé
 *     - items vide → `{ items: [], nextCursor: null }`
 *     - nextCursor propagé tel quel
 *     - filtres `countryCode` + `kind` + `isEnabled` + `cursor` +
 *       `limit` passés
 *   - **listByCountry** :
 *     - happy : tableau mappé
 *     - vide → `[]` (pas de 404)
 *   - **create** :
 *     - happy : passe `(ctx, input)` au repo
 *     - `countryCode: null` (schéma global) — préservé
 *     - `formatRegex: null` + `formatConfirmed: false` (cohérent)
 *     - `formatRegex: non-null` + `formatConfirmed: true` (cohérent)
 *     - propagation 409 (code existant)
 *     - propagation 400 (countryCode invalide)
 *   - **update** :
 *     - happy : passe `(ctx, code, dto)`
 *     - 404 si repo retourne null
 *     - body vide : passe `{}`
 *     - transition `formatConfirmed` false → true avec `formatRegex`
 *       fourni dans le même patch
 *     - transition `formatConfirmed` true → false avec `formatRegex:
 *       null` dans le même patch
 *   - **delete** :
 *     - happy : delete retourne true → void
 *     - 404 si delete retourne false
 *     - propagation 409 (FK bloquante — schéma référencé)
 *   - **mapping `toResponse`** :
 *     - exhaustif 7 champs préservés
 *     - `countryCode: null` préservé (schéma global)
 *     - `formatRegex: null` préservé (pas de fallback `''`)
 *     - `formatConfirmed` / `isEnabled` booléens stricts
 *   - **anti-régression — pas de pré-check invariant** :
 *     - le service NE rejette PAS un body avec `formatRegex` non null
 *       + `formatConfirmed: false` (c'est le Zod pipe qui rejette,
 *       pas le service — la DB est le filet de sécurité)
 *
 * Dépend de :
 *   - `./identifier-schemes.service.ts`
 *   - `./identifier-schemes.repository.ts` (type `IdentifierSchemesRow`)
 *   - `./identifier-schemes.dto.ts` (type `IdentifierSchemeResponse`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  IdentifierSchemeKind,
  IdentifierSchemeResponse,
} from './identifier-schemes.dto';
import type { IdentifierSchemesRow } from './identifier-schemes.repository';
import { IdentifierSchemesService } from './identifier-schemes.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant plateforme (table globale — `organizationId: null`). */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_users']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Row `identifier_schemes` factice — schéma national confirmé. */
function makeIdentifierSchemeRow(
  overrides: Partial<IdentifierSchemesRow> = {},
): IdentifierSchemesRow {
  return {
    code: 'cm_niu',
    countryCode: 'CM',
    authorityId: null,
    logoUrl: null,
    authority: null,
    kind: 'tax_id',
    label: 'Numéro d’Identifiant Unique (NIU)',
    exampleValue: 'M000000000000X',
    formatRegex: '^[A-Z]\\d{12}[A-Z]$',
    formatConfirmed: true,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `IdentifierSchemesRepository` entièrement mocké avec les 6
 * méthodes consommées par le service.
 */
interface Harness {
  repo: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listByCountry: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: IdentifierSchemesService;
}

function createHarness(): Harness {
  const repo = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listByCountry: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new IdentifierSchemesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('IdentifierSchemesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('happy path : retourne le DTO mappé', async () => {
      h.repo.findByCode.mockResolvedValue(makeIdentifierSchemeRow());

      const result = await h.service.findByCode(ctx, 'cm_niu');

      expect(h.repo.findByCode).toHaveBeenCalledWith(ctx, 'cm_niu');
      expect(result.code).toBe('cm_niu');
      expect(result.kind).toBe('tax_id');
      expect(result.formatConfirmed).toBe(true);
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(h.service.findByCode(ctx, 'xx_unknown')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code identifier_schemes.not_found', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(
        h.service.findByCode(ctx, 'xx_unknown'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'identifier_schemes.not_found',
        }),
      });
    });

    it('propagation d’une erreur inattendue (panne DB)', async () => {
      h.repo.findByCode.mockRejectedValue(new Error('connection lost'));

      await expect(h.service.findByCode(ctx, 'cm_niu')).rejects.toThrow(
        'connection lost',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeIdentifierSchemeRow(),
          makeIdentifierSchemeRow({
            code: 'cm_rccm',
            kind: 'company_registry',
          }),
        ],
        nextCursor: 'cm_rccm',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('cm_niu');
      expect(result.items[1].code).toBe('cm_rccm');
      expect(result.nextCursor).toBe('cm_rccm');
    });

    it('items vide → { items: [], nextCursor: null } (pas de 404)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('nextCursor propagé tel quel (code brut, pas d’encodage)', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeIdentifierSchemeRow()],
        nextCursor: 'cm_rc',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.nextCursor).toBe('cm_rc');
    });

    it('filtres countryCode + kind + isEnabled + cursor + limit passés', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        countryCode: 'CM',
        kind: 'tax_id',
        isEnabled: true,
        cursor: 'cm_niu',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        countryCode: 'CM',
        kind: 'tax_id',
        isEnabled: true,
        cursor: 'cm_niu',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listByCountry
  // ──────────────────────────────────────────────────────────────────────

  describe('listByCountry', () => {
    it('happy path : tableau mappé', async () => {
      h.repo.listByCountry.mockResolvedValue([
        makeIdentifierSchemeRow(),
        makeIdentifierSchemeRow({
          code: 'cm_rccm',
          kind: 'company_registry',
        }),
      ]);

      const result = await h.service.listByCountry(ctx, 'CM');

      expect(h.repo.listByCountry).toHaveBeenCalledWith(ctx, 'CM');
      expect(result).toHaveLength(2);
      expect(result[0].code).toBe('cm_niu');
      expect(result[1].code).toBe('cm_rccm');
    });

    it('vide → [] (pas de 404)', async () => {
      h.repo.listByCountry.mockResolvedValue([]);

      const result = await h.service.listByCountry(ctx, 'XX');

      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, input) au repo', async () => {
      const row = makeIdentifierSchemeRow({
        code: 'ga_niu',
        countryCode: 'GA',
        label: 'NIU Gabon',
      });
      h.repo.create.mockResolvedValue(row);

      const input = {
        code: 'ga_niu',
        countryCode: 'GA',
        kind: 'tax_id' as IdentifierSchemeKind,
        label: 'NIU Gabon',
        formatRegex: null,
        formatConfirmed: false,
        isEnabled: true,
      };

      const result = await h.service.create(ctx, input);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, input);
      expect(result.code).toBe('ga_niu');
      expect(result.countryCode).toBe('GA');
    });

    it('`countryCode: null` (schéma global) — préservé', async () => {
      h.repo.create.mockResolvedValue(
        makeIdentifierSchemeRow({
          code: 'iban',
          countryCode: null,
          kind: 'other',
          label: 'IBAN',
          formatRegex: null,
          formatConfirmed: false,
        }),
      );

      const result = await h.service.create(ctx, {
        code: 'iban',
        countryCode: null,
        kind: 'other',
        label: 'IBAN',
        formatRegex: null,
        formatConfirmed: false,
        isEnabled: true,
      });

      expect(result.countryCode).toBeNull();
      expect(result.code).toBe('iban');
    });

    it('`formatRegex: null` + `formatConfirmed: false` (cohérent)', async () => {
      h.repo.create.mockResolvedValue(
        makeIdentifierSchemeRow({
          code: 'xx_pending',
          formatRegex: null,
          formatConfirmed: false,
        }),
      );

      const result = await h.service.create(ctx, {
        code: 'xx_pending',
        countryCode: 'XX',
        kind: 'other',
        label: 'Schéma en attente',
        formatRegex: null,
        formatConfirmed: false,
        isEnabled: true,
      });

      expect(result.formatRegex).toBeNull();
      expect(result.formatConfirmed).toBe(false);
    });

    it('`formatRegex` fourni + `formatConfirmed: true` (cohérent)', async () => {
      h.repo.create.mockResolvedValue(makeIdentifierSchemeRow());

      const result = await h.service.create(ctx, {
        code: 'cm_niu',
        countryCode: 'CM',
        kind: 'tax_id',
        label: 'NIU',
        formatRegex: '^[A-Z]\\d{12}[A-Z]$',
        formatConfirmed: true,
        isEnabled: true,
      });

      expect(result.formatRegex).toBe('^[A-Z]\\d{12}[A-Z]$');
      expect(result.formatConfirmed).toBe(true);
    });

    it('propagation 409 (code existant — SQLSTATE 23505 mappé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Schéma déjà existant',
        status: 409,
        code: 'pg.unique_violation',
      });
      h.repo.create.mockRejectedValue(conflict);

      await expect(
        h.service.create(ctx, {
          code: 'cm_niu',
          countryCode: 'CM',
          kind: 'tax_id',
          label: 'Doublon',
          formatRegex: null,
          formatConfirmed: false,
          isEnabled: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propagation 400 (countryCode invalide — SQLSTATE 23503)', async () => {
      const badRequest = new Error('foreign key violation');
      (badRequest as unknown as { code: string }).code = '23503';
      h.repo.create.mockRejectedValue(badRequest);

      await expect(
        h.service.create(ctx, {
          code: 'xx_niu',
          countryCode: 'XX',
          kind: 'tax_id',
          label: 'Test',
          formatRegex: null,
          formatConfirmed: false,
          isEnabled: true,
        }),
      ).rejects.toThrow('foreign key violation');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe (ctx, code, dto) au repo', async () => {
      const row = makeIdentifierSchemeRow({ label: 'NIU (MAJ)' });
      h.repo.update.mockResolvedValue(row);

      const result = await h.service.update(ctx, 'cm_niu', {
        label: 'NIU (MAJ)',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'cm_niu', {
        label: 'NIU (MAJ)',
      });
      expect(result.label).toBe('NIU (MAJ)');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'xx_unknown', { label: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code identifier_schemes.not_found', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'xx_unknown', { label: 'Test' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'identifier_schemes.not_found',
        }),
      });
    });

    it('body vide → passe {} au repo', async () => {
      h.repo.update.mockResolvedValue(makeIdentifierSchemeRow());

      await h.service.update(ctx, 'cm_niu', {});

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'cm_niu', {});
    });

    it('transition `formatConfirmed` false → true (avec formatRegex)', async () => {
      h.repo.update.mockResolvedValue(
        makeIdentifierSchemeRow({
          formatRegex: '^CM\\d{10}$',
          formatConfirmed: true,
        }),
      );

      const result = await h.service.update(ctx, 'cm_niu', {
        formatRegex: '^CM\\d{10}$',
        formatConfirmed: true,
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'cm_niu', {
        formatRegex: '^CM\\d{10}$',
        formatConfirmed: true,
      });
      expect(result.formatConfirmed).toBe(true);
    });

    it('transition `formatConfirmed` true → false (avec formatRegex: null)', async () => {
      h.repo.update.mockResolvedValue(
        makeIdentifierSchemeRow({
          formatRegex: null,
          formatConfirmed: false,
        }),
      );

      const result = await h.service.update(ctx, 'cm_niu', {
        formatRegex: null,
        formatConfirmed: false,
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'cm_niu', {
        formatRegex: null,
        formatConfirmed: false,
      });
      expect(result.formatConfirmed).toBe(false);
      expect(result.formatRegex).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete retourne true → void', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(h.service.delete(ctx, 'cm_niu')).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(ctx, 'cm_niu');
    });

    it('404 si delete retourne false', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, 'xx_unknown')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code identifier_schemes.not_found', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, 'xx_unknown')).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'identifier_schemes.not_found',
        }),
      });
    });

    it('propagation 409 (FK bloquante — schéma référencé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Schéma référencé',
        status: 409,
        code: 'pg.foreign_key_violation',
      });
      h.repo.delete.mockRejectedValue(conflict);

      await expect(h.service.delete(ctx, 'cm_niu')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — mapping exhaustif
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — mapping toResponse', () => {
    it('tous les champs de IdentifierSchemeResponse sont peuplés', async () => {
      h.repo.findByCode.mockResolvedValue(makeIdentifierSchemeRow());

      const result: IdentifierSchemeResponse = await h.service.findByCode(
        ctx,
        'cm_niu',
      );

      // Vérifie tous les champs — un oubli dans le mapper
      // casserait ce test avant la prod.
      expect(result).toEqual({
        code: 'cm_niu',
        countryCode: 'CM',
        authorityId: null,
        logoUrl: null,
        authority: null,
        kind: 'tax_id',
        label: 'Numéro d’Identifiant Unique (NIU)',
        exampleValue: 'M000000000000X',
        formatRegex: '^[A-Z]\\d{12}[A-Z]$',
        formatConfirmed: true,
        isEnabled: true,
      });
    });

    it('`countryCode: null` (schéma global) préservé', async () => {
      h.repo.findByCode.mockResolvedValue(
        makeIdentifierSchemeRow({
          code: 'iban',
          countryCode: null,
          kind: 'other',
        }),
      );

      const result = await h.service.findByCode(ctx, 'iban');

      // null !== '' — sémantique : null = schéma global, '' = code
      // pays vide (invalide, jamais inséré)
      expect(result.countryCode).toBeNull();
      expect(result.countryCode).not.toBe('');
    });

    it('`formatRegex: null` préservé (pas de fallback string vide)', async () => {
      h.repo.findByCode.mockResolvedValue(
        makeIdentifierSchemeRow({ formatRegex: null, formatConfirmed: false }),
      );

      const result = await h.service.findByCode(ctx, 'cm_niu');

      // null !== '' — null = pas de validation, '' = regex vide
      // (invalide côté DB)
      expect(result.formatRegex).toBeNull();
      expect(result.formatRegex).not.toBe('');
    });

    it('`formatConfirmed` / `isEnabled` : booléens stricts', async () => {
      h.repo.findByCode.mockResolvedValueOnce(
        makeIdentifierSchemeRow({ formatConfirmed: true, isEnabled: true }),
      );
      const enabled = await h.service.findByCode(ctx, 'cm_niu');
      expect(typeof enabled.formatConfirmed).toBe('boolean');
      expect(typeof enabled.isEnabled).toBe('boolean');

      h.repo.findByCode.mockResolvedValueOnce(
        makeIdentifierSchemeRow({ formatConfirmed: false, isEnabled: false }),
      );
      const disabled = await h.service.findByCode(ctx, 'cm_niu');
      expect(disabled.formatConfirmed).toBe(false);
      expect(disabled.isEnabled).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — pas de pré-check invariant dans le service
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — pas de pré-check invariant', () => {
    it('le service NE rejette PAS formatRegex non null + formatConfirmed false', async () => {
      // L'invariant est appliqué par le Zod pipe au contrôleur, PAS
      // par le service. Si le repo réussit (ce qui est impossible en
      // prod car la DB rejette, mais simulable en mock), le service
      // doit retourner le résultat sans throw.
      h.repo.create.mockResolvedValue(
        makeIdentifierSchemeRow({
          formatRegex: '^ABC$',
          formatConfirmed: false, // incohérent mais le service ne pré-check PAS
        }),
      );

      // Le service n'expose PAS de méthode privée qui rejetterait —
      // on s'assure qu'aucun throw avant le repo.
      await expect(
        h.service.create(ctx, {
          code: 'test',
          countryCode: 'CM',
          kind: 'other',
          label: 'Test',
          formatRegex: '^ABC$',
          formatConfirmed: false,
          isEnabled: true,
        }),
      ).resolves.toBeDefined();

      // Le repo a bien été appelé (le service n'a pas bloqué en amont)
      expect(h.repo.create).toHaveBeenCalledTimes(1);
    });
  });
});

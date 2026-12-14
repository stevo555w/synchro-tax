/**
 * Rôle : Tests unitaires du `IdentifierSchemesRepository`. Les
 * méthodes héritées de `SqlRepository` (`query`, `queryOne`,
 * `execute`) sont espionnées via `vi.spyOn` — aucune connexion DB,
 * aucun réseau.
 *
 * ⚠️ **Particularité** — 4ᵉ repository avec `code` PK, mais :
 *    - `country_code` est NULLABLE (schémas globaux possibles)
 *    - `format_regex` est conditionné par `format_confirmed`
 *      (CHECK DB `identifier_schemes_regex_needs_confirmation`)
 *    - L'invariant est appliqué par le DTO Zod (`.refine()`) — le
 *      repo ne pré-check PAS (la DB est le filet)
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b) les
 *     paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findByCode** :
 *     - happy path : SELECT `code = $1`, retour row
 *     - not found : null
 *   - **list** :
 *     - sans filtre : SELECT simple, ORDER BY code ASC, LIMIT 51
 *     - filtre countryCode : WHERE country_code = $1
 *     - filtre kind : WHERE kind = $1
 *     - filtre isEnabled : WHERE is_enabled = $1
 *     - filtres combinés (countryCode + kind + isEnabled)
 *     - curseur : WHERE code > $cursor
 *     - filtre + curseur combinés
 *     - pagination : rows > limit → nextCursor = dernier code
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **listByCountry** :
 *     - SELECT WHERE country_code = $1, ORDER BY code ASC
 *     - retour vide si aucun
 *     - **ne retourne PAS les schémas globaux** (country_code NULL
 *       ne matche pas `country_code = 'CM'`)
 *   - **create** :
 *     - happy path : INSERT ... RETURNING, 7 params
 *     - countryCode null (schéma global) → null en base
 *     - formatRegex null + formatConfirmed=false → cohérent
 *     - formatRegex non null + formatConfirmed=true → cohérent
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch partiel : SET label = $1, WHERE code = $2
 *     - body vide → pas d'UPDATE, appelle findByCode
 *     - formatRegex + formatConfirmed ensemble (transition false→true)
 *     - formatRegex null + formatConfirmed false (transition true→false)
 *     - multi-champs ordre préservé
 *     - retour null si introuvable
 *   - **delete** :
 *     - happy : DELETE WHERE code = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *
 * Dépend de :
 *   - `./identifier-schemes.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { TenantContextRunner } from '../../../database/tenant-context';
import {
  IdentifierSchemesRepository,
  type IdentifierSchemesRow,
} from './identifier-schemes.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant minimal — pas utilisé par les policies (table globale). */
function makeCtx(): TenantContext {
  return {
    userId: 'user-uuid',
    organizationIds: [],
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
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `IdentifierSchemesRepository` — les stubber garantit qu'aucune
 * requête réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: IdentifierSchemesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new IdentifierSchemesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  // Remplace les helpers hérités de SqlRepository.
  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('IdentifierSchemesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('SELECT par code = $1, retourne la row', async () => {
      const row = makeIdentifierSchemeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'cm_niu');

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM identifier_schemes');
      expect(sql).toContain('WHERE s.code = $1');
      expect(params).toEqual(['cm_niu']);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'xx_unknown');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : SELECT simple, ORDER BY code ASC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY s.code ASC');
      expect(sql).toContain(`LIMIT $1`);
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre countryCode : WHERE country_code = $1', async () => {
      await h.repo.list(ctx, { limit: 50, countryCode: 'CM' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('s.country_code = $1');
      expect(params).toEqual(['CM', 51]);
    });

    it('filtre kind : WHERE kind = $1', async () => {
      await h.repo.list(ctx, { limit: 50, kind: 'company_registry' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1');
      expect(params).toEqual(['company_registry', 51]);
    });

    it('filtre isEnabled=true : WHERE is_enabled = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isEnabled: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_enabled = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtres combinés countryCode + kind + isEnabled', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        countryCode: 'CM',
        kind: 'tax_id',
        isEnabled: true,
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('s.country_code = $1');
      expect(sql).toContain('kind = $2');
      expect(sql).toContain('is_enabled = $3');
      expect(params).toEqual(['CM', 'tax_id', true, 51]);
    });

    it('curseur : WHERE code > $cursor', async () => {
      await h.repo.list(ctx, { limit: 50, cursor: 'ga_niu' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('code > $1');
      expect(params).toEqual(['ga_niu', 51]);
    });

    it('filtre + curseur combinés', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        countryCode: 'CM',
        cursor: 'cm_niu',
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('country_code = $1');
      expect(sql).toContain('code > $2');
      expect(params).toEqual(['CM', 'cm_niu', 51]);
    });

    it('pagination : rows > limit → nextCursor = dernier code', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeIdentifierSchemeRow({
          code: `s${String(i).padStart(2, '0')}_test`,
        }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 50,
      });

      expect(pageRows).toHaveLength(50);
      expect(nextCursor).toBe(pageRows[49].code);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([
        makeIdentifierSchemeRow(),
        makeIdentifierSchemeRow({ code: 'cm_rccm', kind: 'company_registry' }),
      ]);

      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });

      expect(rows).toHaveLength(2);
      expect(nextCursor).toBeNull();
    });

    it('page vide : nextCursor = null', async () => {
      h.query.mockResolvedValue([]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });
      expect(rows).toEqual([]);
      expect(nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listByCountry
  // ──────────────────────────────────────────────────────────────────────

  describe('listByCountry', () => {
    it('SELECT WHERE country_code = $1, ORDER BY code ASC', async () => {
      const rows = [
        makeIdentifierSchemeRow(),
        makeIdentifierSchemeRow({ code: 'cm_rccm', kind: 'company_registry' }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listByCountry(ctx, 'CM');

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE s.country_code = $1');
      expect(sql).toContain('ORDER BY s.code ASC');
      expect(params).toEqual(['CM']);
      expect(result).toEqual(rows);
    });

    it('retourne [] si aucun schéma national pour ce pays', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listByCountry(ctx, 'XX');
      expect(result).toEqual([]);
    });

    it('exclut les schémas globaux (country_code = NULL)', async () => {
      // On teste sémantiquement : le SQL ne doit PAS contenir
      // "country_code IS NULL" ni de clause OR — la liste nationale
      // exclut les schémas globaux (comportement documenté).
      h.query.mockResolvedValue([makeIdentifierSchemeRow()]);
      await h.repo.listByCountry(ctx, 'CM');
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('country_code = $1');
      expect(sql).not.toContain('country_code IS NULL');
      expect(sql).not.toMatch(/\bOR\b/i);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT avec les champs de logo et administration facultatifs', async () => {
      const row = makeIdentifierSchemeRow({
        code: 'ga_niu',
        countryCode: 'GA',
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        code: 'ga_niu',
        countryCode: 'GA',
        kind: 'tax_id',
        label: 'Numéro d’Identifiant Unique (Gabon)',
        exampleValue: 'G000000000000B',
        formatRegex: '^[A-Z]\\d{12}[A-Z]$',
        formatConfirmed: true,
        isEnabled: true,
        authorityId: null,
        logoUrl: null,
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO identifier_schemes');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'ga_niu',
        'GA',
        'tax_id',
        'Numéro d’Identifiant Unique (Gabon)',
        'G000000000000B',
        '^[A-Z]\\d{12}[A-Z]$',
        true,
        true,
        null,
        null,
      ]);
      expect(result).toEqual(row);
    });

    it('countryCode null (schéma global) → null en base', async () => {
      h.queryOne.mockResolvedValue(
        makeIdentifierSchemeRow({ code: 'iban', countryCode: null }),
      );
      await h.repo.create(ctx, {
        code: 'iban',
        countryCode: null,
        kind: 'other',
        label: 'International Bank Account Number',
        formatConfirmed: false,
        isEnabled: true,
        authorityId: null,
        logoUrl: null,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[1]).toBeNull(); // countryCode
      expect(params[4]).toBeNull(); // exampleValue (non fourni)
      expect(params[5]).toBeNull(); // formatRegex (non fourni)
    });

    it('formatRegex null + formatConfirmed=false (cohérent)', async () => {
      h.queryOne.mockResolvedValue(
        makeIdentifierSchemeRow({
          code: 'xx_pending',
          formatRegex: null,
          formatConfirmed: false,
        }),
      );
      await h.repo.create(ctx, {
        code: 'xx_pending',
        countryCode: 'XX',
        kind: 'other',
        label: 'Schéma en attente de confirmation',
        formatConfirmed: false,
        isEnabled: true,
        authorityId: null,
        logoUrl: null,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[5]).toBeNull();
      expect(params[6]).toBe(false);
    });

    it('formatRegex non null + formatConfirmed=true (cohérent)', async () => {
      h.queryOne.mockResolvedValue(makeIdentifierSchemeRow());
      await h.repo.create(ctx, {
        code: 'cm_niu',
        countryCode: 'CM',
        kind: 'tax_id',
        label: 'NIU',
        formatRegex: '^[A-Z]\\d{12}[A-Z]$',
        formatConfirmed: true,
        isEnabled: true,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[5]).toBe('^[A-Z]\\d{12}[A-Z]$');
      expect(params[6]).toBe(true);
    });

    it('persiste une valeur d’exemple facultative', async () => {
      h.queryOne.mockResolvedValue(makeIdentifierSchemeRow());
      await h.repo.create(ctx, {
        code: 'cm_niu',
        countryCode: 'CM',
        kind: 'tax_id',
        label: 'NIU',
        exampleValue: 'M000000000000X',
        formatConfirmed: false,
        isEnabled: true,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('example_value');
      expect(params[4]).toBe('M000000000000X');
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          code: 'test_scheme',
          countryCode: 'CM',
          kind: 'other',
          label: 'Test',
          formatConfirmed: false,
          isEnabled: true,
        }),
      ).rejects.toThrow('identifier_schemes: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch partiel : SET label = $1, WHERE code = $2', async () => {
      const row = makeIdentifierSchemeRow({ label: 'NIU (MAJ)' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'cm_niu', { label: 'NIU (MAJ)' });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE identifier_schemes');
      expect(sql).toContain('SET label = $1');
      expect(sql).toContain('WHERE code = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['NIU (MAJ)', 'cm_niu']);
      expect(result).toEqual(row);
    });

    it('met à jour la valeur d’exemple sans modifier les autres champs', async () => {
      h.queryOne.mockResolvedValue(
        makeIdentifierSchemeRow({ exampleValue: 'M000000000000X' }),
      );

      await h.repo.update(ctx, 'cm_niu', { exampleValue: 'M000000000000X' });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET example_value = $1');
      expect(sql).toContain('WHERE code = $2');
      expect(params).toEqual(['M000000000000X', 'cm_niu']);
    });

    it('body vide → pas d’UPDATE, appelle findByCode', async () => {
      const row = makeIdentifierSchemeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'cm_niu', {});

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM identifier_schemes');
      expect(sql).toContain('WHERE s.code = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('transition formatConfirmed false→true avec formatRegex', async () => {
      // Le client envoie les DEUX champs ensemble (règle 1 du refine)
      h.queryOne.mockResolvedValue(
        makeIdentifierSchemeRow({
          formatRegex: '^CM\\d{10}$',
          formatConfirmed: true,
        }),
      );

      await h.repo.update(ctx, 'cm_niu', {
        formatRegex: '^CM\\d{10}$',
        formatConfirmed: true,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('format_regex = $1');
      expect(sql).toContain('format_confirmed = $2');
      expect(sql).toContain('WHERE code = $3');
      expect(params).toEqual(['^CM\\d{10}$', true, 'cm_niu']);
    });

    it('transition formatConfirmed true→false avec formatRegex null', async () => {
      // Le client envoie les DEUX champs ensemble (règle 2 du refine)
      h.queryOne.mockResolvedValue(
        makeIdentifierSchemeRow({
          formatRegex: null,
          formatConfirmed: false,
        }),
      );

      await h.repo.update(ctx, 'cm_niu', {
        formatRegex: null,
        formatConfirmed: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('format_regex = $1');
      expect(sql).toContain('format_confirmed = $2');
      expect(sql).toContain('WHERE code = $3');
      expect(params).toEqual([null, false, 'cm_niu']);
    });

    it('multi-champs : SET ordonné, params dans l’ordre', async () => {
      h.queryOne.mockResolvedValue(makeIdentifierSchemeRow());

      await h.repo.update(ctx, 'cm_niu', {
        kind: 'other',
        label: 'NIU v2',
        isEnabled: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('kind = $1');
      expect(sql).toContain('label = $2');
      expect(sql).toContain('is_enabled = $3');
      expect(sql).toContain('WHERE code = $4');
      expect(params).toEqual(['other', 'NIU v2', false, 'cm_niu']);
    });

    it('retourne null si le schéma est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'xx_unknown', { label: 'Test' });
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE code = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, 'cm_niu');

      expect(h.execute).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM identifier_schemes');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['cm_niu']);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'xx_unknown');
      expect(result).toBe(false);
    });
  });
});

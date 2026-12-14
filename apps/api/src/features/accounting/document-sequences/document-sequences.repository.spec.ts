/**
 * Rôle : Tests unitaires du `DocumentSequencesRepository`. Les
 * méthodes héritées de `SqlRepository` (`query`, `queryOne`,
 * `execute`) sont espionnées via `vi.spyOn` — aucune connexion DB,
 * aucun réseau.
 *
 * ⚠️ **Table minimaliste sans UUID** — 4 colonnes, PK composite
 *    `(organization_id, sequence_key, sequence_year)`. Pas de
 *    `findById`, pas de `list`, pas de `create`/`update`/`delete`
 *    standalone. Uniquement `nextValue()` (mutation atomique) et
 *    `peek()` (lecture).
 *
 * ⚠️ **`last_value bigint` casté `::text`** — vérifié explicitement
 *    dans les tests (précision préservée au-delà de 2^53).
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b)
 *     les paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **nextValue** :
 *     - happy path : premier appel (returns "1"), INSERT avec
 *       `last_value = 1`
 *     - happy path : appel ultérieur (returns "43"), UPSERT
 *       incrémente `last_value`
 *     - SQL contient `ON CONFLICT DO UPDATE` (garantie atomicité)
 *     - SQL contient `RETURNING last_value::text AS "nextValue"`
 *     - params sont `[orgId, key, year]`
 *     - `year` est un number (pas un string)
 *     - throws si RETURNING vide (bug schéma)
 *     - indépendance par année (2026 vs 2027 ne partagent pas le
 *       compteur)
 *     - indépendance par clé (invoice vs declaration ne partagent
 *       pas le compteur)
 *   - **peek** :
 *     - happy path : retourne la valeur existante (string)
 *     - retourne null si aucune ligne
 *     - SQL est SELECT-only (`FROM document_sequences WHERE`)
 *     - params sont `[orgId, key, year]`
 *     - indépendance par année (le peek 2026 ne voit pas 2027)
 *   - **anti-régression — workflow monotone** :
 *     - le repo n'expose PAS de `delete()` (séquences permanentes)
 *     - le repo n'expose PAS de `reset()` (pas de remise à zéro)
 *     - le repo n'expose PAS de `create()` (only via UPSERT dans
 *       nextValue)
 *     - le repo n'expose PAS de `update()` (only via UPSERT dans
 *       nextValue)
 *     - le repo n'expose PAS de `findById()` (composite PK)
 *     - le repo n'expose PAS de `list()` (pas de cas d'usage)
 *     - `nextValue()` est UNE SEULE instruction (pas de SELECT +
 *       UPDATE race-prone)
 *     - `peek()` est SELECT-only (aucun INSERT/UPDATE)
 *
 * Total : **20 tests**.
 *
 * Dépend de :
 *   - `./document-sequences.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0001_foundations`
 *   - `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import { DocumentSequencesRepository } from './document-sequences.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return {
    userId: 'admin-org-uuid',
    organizationIds: ['11111111-1111-4111-8111-111111111111'],
  };
}

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_ID = '22222222-2222-4222-8222-222222222222';
const KEY = 'entry_number';
const OTHER_KEY = 'invoice';
const YEAR = 2026;
const OTHER_YEAR = 2027;

interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: DocumentSequencesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new DocumentSequencesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('DocumentSequencesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // nextValue — mutation atomique
  // ──────────────────────────────────────────────────────────────────────

  describe('nextValue', () => {
    it('premier appel : INSERT avec last_value = 1, returns "1"', async () => {
      h.queryOne.mockResolvedValue({ nextValue: '1' });

      const result = await h.repo.nextValue(ctx, ORG_ID, KEY, YEAR);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('INSERT INTO document_sequences');
      expect(sql).toContain('VALUES');
      expect(sql).toContain('$1, $2, $3, 1');
      expect(params).toEqual([ORG_ID, KEY, YEAR]);
      expect(result).toBe('1');
    });

    it('appel ultérieur : UPSERT incrémente, returns la nouvelle valeur', async () => {
      h.queryOne.mockResolvedValue({ nextValue: '43' });

      const result = await h.repo.nextValue(ctx, ORG_ID, KEY, YEAR);

      expect(result).toBe('43');
    });

    it('SQL contient ON CONFLICT DO UPDATE (garantie atomicité)', async () => {
      h.queryOne.mockResolvedValue({ nextValue: '1' });

      await h.repo.nextValue(ctx, ORG_ID, KEY, YEAR);

      const [, sql] = h.queryOne.mock.calls[0];
      // L'atomicité de l'incrément repose sur l'UPSERT single-statement.
      // Sans ON CONFLICT DO UPDATE, un SELECT-then-UPDATE serait race-prone.
      expect(sql).toContain(
        'ON CONFLICT (organization_id, sequence_key, sequence_year)',
      );
      expect(sql).toContain(
        'DO UPDATE SET last_value = document_sequences.last_value + 1',
      );
    });

    it('SQL contient RETURNING last_value::text AS "nextValue"', async () => {
      h.queryOne.mockResolvedValue({ nextValue: '1' });

      await h.repo.nextValue(ctx, ORG_ID, KEY, YEAR);

      const [, sql] = h.queryOne.mock.calls[0];
      // Le cast ::text préserve la précision bigint au-delà de 2^53.
      expect(sql).toContain('RETURNING last_value::text AS "nextValue"');
    });

    it('year est un number (pas un string)', async () => {
      h.queryOne.mockResolvedValue({ nextValue: '1' });

      await h.repo.nextValue(ctx, ORG_ID, KEY, YEAR);

      const [, , params] = h.queryOne.mock.calls[0];
      expect(typeof params[2]).toBe('number');
      expect(params[2]).toBe(2026);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(h.repo.nextValue(ctx, ORG_ID, KEY, YEAR)).rejects.toThrow(
        'document_sequences: UPSERT sans RETURNING',
      );
    });

    it('indépendance par année (2026 vs 2027 = compteurs distincts)', async () => {
      h.queryOne.mockResolvedValueOnce({ nextValue: '1' });
      h.queryOne.mockResolvedValueOnce({ nextValue: '1' });

      const v2026 = await h.repo.nextValue(ctx, ORG_ID, KEY, 2026);
      const v2027 = await h.repo.nextValue(ctx, ORG_ID, KEY, 2027);

      // Deux INSERT distincts (lignes séparées par la PK composite)
      expect(v2026).toBe('1');
      expect(v2027).toBe('1');
      expect(h.queryOne.mock.calls[0][2]).toEqual([ORG_ID, KEY, 2026]);
      expect(h.queryOne.mock.calls[1][2]).toEqual([ORG_ID, KEY, 2027]);
    });

    it('indépendance par clé (invoice vs declaration = compteurs distincts)', async () => {
      h.queryOne.mockResolvedValueOnce({ nextValue: '1' });
      h.queryOne.mockResolvedValueOnce({ nextValue: '1' });

      await h.repo.nextValue(ctx, ORG_ID, 'invoice', YEAR);
      await h.repo.nextValue(ctx, ORG_ID, 'declaration', YEAR);

      expect(h.queryOne.mock.calls[0][2]).toEqual([ORG_ID, 'invoice', YEAR]);
      expect(h.queryOne.mock.calls[1][2]).toEqual([
        ORG_ID,
        'declaration',
        YEAR,
      ]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // peek — lecture sans incrément
  // ──────────────────────────────────────────────────────────────────────

  describe('peek', () => {
    it('happy path : retourne la valeur existante', async () => {
      h.queryOne.mockResolvedValue({ lastValue: '42' });

      const result = await h.repo.peek(ctx, ORG_ID, KEY, YEAR);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM document_sequences');
      expect(sql).toContain('WHERE organization_id = $1');
      expect(sql).toContain('AND sequence_key = $2');
      expect(sql).toContain('AND sequence_year = $3');
      expect(sql).toContain('last_value::text AS "lastValue"');
      expect(params).toEqual([ORG_ID, KEY, YEAR]);
      expect(result).toBe('42');
    });

    it('retourne null si aucune ligne', async () => {
      h.queryOne.mockResolvedValue(null);

      const result = await h.repo.peek(ctx, ORG_ID, KEY, YEAR);

      expect(result).toBeNull();
    });

    it('SQL est SELECT-only (pas d’INSERT/UPDATE)', async () => {
      h.queryOne.mockResolvedValue({ lastValue: '42' });

      await h.repo.peek(ctx, ORG_ID, KEY, YEAR);

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toMatch(/^\s*SELECT\s/);
      expect(sql).not.toContain('INSERT');
      expect(sql).not.toContain('UPDATE');
      expect(sql).not.toContain('DELETE');
    });

    it('indépendance par année (peek 2026 ne voit pas 2027)', async () => {
      h.queryOne.mockResolvedValueOnce({ lastValue: '42' });
      h.queryOne.mockResolvedValueOnce(null);

      const v2026 = await h.repo.peek(ctx, ORG_ID, KEY, 2026);
      const v2027 = await h.repo.peek(ctx, ORG_ID, KEY, 2027);

      expect(v2026).toBe('42');
      expect(v2027).toBeNull();
      expect(h.queryOne.mock.calls[0][2]).toEqual([ORG_ID, KEY, 2026]);
      expect(h.queryOne.mock.calls[1][2]).toEqual([ORG_ID, KEY, 2027]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow monotone
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow monotone', () => {
    it('le repo n’expose PAS de méthode delete() (séquences permanentes)', () => {
      // Supprimer une ligne casserait la numérotation historique —
      // les entry_number / invoice.number déjà émis seraient sans
      // référence de compteur.
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode reset() (pas de remise à zéro)', () => {
      // Un reset ramènerait le compteur à 1 et créerait des doublons
      // de numéros (violation PK composite).
      expect(
        (h.repo as unknown as Record<string, unknown>).reset,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode create() (only via nextValue UPSERT)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).create,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode update() (only via nextValue UPSERT)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).update,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode findById() (PK composite, pas d’UUID)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).findById,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode list() (pas de cas d’usage)', () => {
      // Aucun endpoint « lister toutes les séquences » — l'admin UI
      // n'affiche que la preview d'une clé précise.
      expect(
        (h.repo as unknown as Record<string, unknown>).list,
      ).toBeUndefined();
    });

    it('nextValue() est UNE SEULE instruction SQL (pas de SELECT + UPDATE)', async () => {
      h.queryOne.mockResolvedValue({ nextValue: '1' });

      await h.repo.nextValue(ctx, ORG_ID, KEY, YEAR);

      // Une seule invocation de queryOne = une seule instruction = atomicité.
      // Un `SELECT last_value` suivi d'un `UPDATE` serait race-prone.
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT');
      expect(sql).toContain('ON CONFLICT');
      expect(sql).toContain('RETURNING');
      // Le SELECT de lecture est INCLUS dans l'instruction (RETURNING),
      // pas séparé.
      expect(sql).not.toMatch(/^SELECT[\s\S]*FROM[\s\S]*UPDATE/);
    });

    it('peek() est SELECT-only (aucune mutation implicite)', async () => {
      h.queryOne.mockResolvedValue({ lastValue: '42' });

      await h.repo.peek(ctx, ORG_ID, KEY, YEAR);

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toMatch(/^\s*SELECT\s/);
      expect(sql).not.toContain('INSERT');
      expect(sql).not.toContain('UPDATE');
      expect(sql).not.toContain('DELETE');
      expect(sql).not.toContain('ON CONFLICT');
    });
  });
});

/**
 * Spécification du repository SQL des journaux comptables.
 *
 * Contrats vérifiés :
 *   - toutes les lectures/mutations imposent l'UUID de l'organisation;
 *   - la détection d'un plan validé reflète la jointure vers le plan affecté;
 *   - la liste convertit le filtre textuel actif en booléen, applique les
 *     filtres facultatifs, respecte le tri `(code, id)` et calcule le curseur
 *     uniquement lorsqu'une page suivante existe;
 *   - un curseur mal formé ou contenant un UUID invalide est refusé avant
 *     toute requête;
 *   - création et mise à jour transmettent leurs valeurs en paramètres et le
 *     changement de type reste conditionné à l'absence d'écritures;
 *   - suppression ne cible qu'un journal du tenant sans écriture liée.
 *
 * Le runner est un faux `TenantContextRunner`; les requêtes SQL sont
 * enregistrées et reçoivent des réponses synthétiques. Cette suite vérifie
 * les clauses/paramètres et la logique de pagination, pas un serveur
 * PostgreSQL, une transaction réelle ou les politiques RLS.
 *
 * Dépend de `JournalsRepository`, `TenantContextRunner`, `Buffer`,
 * `BadRequestException` et Vitest.
 *
 * Ressources DB touchées : aucune; SQL simulé.
 * Migration liée : `0017_treasury_ledger`.
 */
import { BadRequestException } from '@nestjs/common';
import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../../database/tenant-context';
import { JournalsRepository } from './journals.repository';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const journalId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createRepository(query: ReturnType<typeof vi.fn>) {
  const runner = {
    run: vi.fn(
      async (
        _ctx: unknown,
        callback: (queryContext: { query: typeof query }) => Promise<unknown>,
      ) => callback({ query }),
    ),
  } as unknown as TenantContextRunner;
  return new JournalsRepository(runner);
}

describe('JournalsRepository.findById', () => {
  it('limite la recherche au tenant et à l’identifiant du journal', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await repository.findById(
      { userId: 'user-id', organizationIds: [organizationId] },
      organizationId,
      journalId,
    );

    expect(query.mock.calls[0]?.[0]).toContain(
      'WHERE id = $1 AND organization_id = $2',
    );
    expect(query.mock.calls[0]?.[1]).toEqual([journalId, organizationId]);
  });
});

describe('JournalsRepository.hasValidatedPlan', () => {
  it('renvoie vrai uniquement si l’organisation possède un plan validé', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: 'plan-id' }] });
    const repository = createRepository(query);

    await expect(
      repository.hasValidatedPlan(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
      ),
    ).resolves.toBe(true);
    expect(query.mock.calls[0]?.[1]).toEqual([organizationId]);
    expect(query.mock.calls[0]?.[0]).toContain("p.status = 'validated'");
  });

  it('renvoie faux si la jointure ne trouve aucun plan validé', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await expect(
      repository.hasValidatedPlan(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
      ),
    ).resolves.toBe(false);
  });
});

describe('JournalsRepository.list', () => {
  it('applique les filtres, l’ordre stable, limit + 1 et le curseur keyset', async () => {
    const first = {
      id: journalId,
      organizationId,
      code: 'BQ',
      label: 'Banque',
      kind: 'bank',
      isActive: false,
    };
    const sentinel = {
      ...first,
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      code: 'CA',
    };
    const query = vi.fn().mockResolvedValue({ rows: [first, sentinel] });
    const repository = createRepository(query);

    const page = await repository.list(
      { userId: 'user-id', organizationIds: [organizationId] },
      organizationId,
      { limit: 1, kind: 'bank', isActive: 'false' },
    );

    expect(page.rows).toEqual([first]);
    expect(page.nextCursor).toBeTruthy();
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('organization_id = $1');
    expect(sql).toContain('kind = $2');
    expect(sql).toContain('is_active = $3');
    expect(sql).toContain('ORDER BY code ASC, id ASC');
    expect(params).toEqual([organizationId, 'bank', false, 2]);
  });

  it('refuse un curseur dont le JSON ou l’UUID ne correspond pas au contrat', async () => {
    const query = vi.fn();
    const repository = createRepository(query);
    const invalidUuidCursor = Buffer.from(
      JSON.stringify({ key: 'OD', id: 'not-a-uuid' }),
    ).toString('base64url');

    await expect(
      repository.list(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
        { limit: 10, cursor: invalidUuidCursor },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      repository.list(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
        { limit: 10, cursor: 'not-a-cursor' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('reprend la liste après le couple code/UUID du curseur', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);
    const cursor = Buffer.from(
      JSON.stringify({ key: 'OD', id: journalId }),
    ).toString('base64url');

    await repository.list(
      { userId: 'user-id', organizationIds: [organizationId] },
      organizationId,
      { limit: 5, cursor },
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('(code, id) > ($2, $3)');
    expect(params).toEqual([organizationId, 'OD', journalId, 6]);
  });
});

describe('JournalsRepository.create et update', () => {
  it('paramètre les champs de création et l’organisation', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);
    const input = {
      code: 'OD',
      label: 'Opérations diverses',
      kind: 'general' as const,
    };

    await repository.create(
      { userId: 'user-id', organizationIds: [organizationId] },
      organizationId,
      input,
    );

    expect(query.mock.calls[0]?.[0]).toContain(
      'INSERT INTO journals (organization_id, code, label, kind)',
    );
    expect(query.mock.calls[0]?.[1]).toEqual([
      organizationId,
      'OD',
      'Opérations diverses',
      'general',
    ]);
  });

  it('construit une mise à jour paramétrée et conserve le type si des écritures existent', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await repository.update(
      { userId: 'user-id', organizationIds: [organizationId] },
      journalId,
      organizationId,
      { label: 'Nouveau libellé', kind: 'bank' },
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('label = $1, kind = $2');
    expect(sql).toContain('NOT EXISTS');
    expect(params).toEqual([
      'Nouveau libellé',
      'bank',
      'bank',
      journalId,
      organizationId,
    ]);
  });

  it('inclut seulement les champs explicitement fournis à la mise à jour', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await repository.update(
      { userId: 'user-id', organizationIds: [organizationId] },
      journalId,
      organizationId,
      { isActive: false },
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('is_active = $1');
    expect(params).toEqual([false, null, journalId, organizationId]);
  });
});

describe('JournalsRepository.deleteIfUnused', () => {
  it('limite la suppression au tenant et aux journaux sans écritures liées', async () => {
    const query = vi.fn().mockResolvedValue({ rowCount: 1, rows: [] });
    const repository = createRepository(query);

    await expect(
      repository.deleteIfUnused(
        { userId: 'user-id', organizationIds: [organizationId] },
        journalId,
        organizationId,
      ),
    ).resolves.toBe(true);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('j.organization_id = $2');
    expect(sql).toContain('NOT EXISTS');
    expect(params).toEqual([journalId, organizationId]);
  });

  it('renvoie false si aucune ligne admissible n’est supprimée', async () => {
    const query = vi.fn().mockResolvedValue({ rowCount: 0, rows: [] });
    const repository = createRepository(query);

    await expect(
      repository.deleteIfUnused(
        { userId: 'user-id', organizationIds: [organizationId] },
        journalId,
        organizationId,
      ),
    ).resolves.toBe(false);
  });
});

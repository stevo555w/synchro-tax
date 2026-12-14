/**
 * Spécification du repository de consultation des lignes de journal.
 *
 * Les tests couvrent les clauses SQL tenant-scoped et les deux schémas de
 * pagination keyset sans simuler une base PostgreSQL réelle :
 *   - filtre global explicite par organisation et filtre facultatif par
 *     écriture;
 *   - ordre stable de tri et paramètre `limit + 1`;
 *   - rejet des curseurs base64url/JSON/UUID invalides avant la requête SQL;
 *   - encodage d'un curseur suivant, puis reprise exacte à partir de cette
 *     clé dans la page suivante;
 *   - isolation de la liste imbriquée par organisation et écriture;
 *   - vérification d'existence du parent dans la même portée organisationnelle.
 *
 * Le runner est un faux `TenantContextRunner` qui exécute la callback avec un
 * `query` espion. Aucune connexion, transaction réelle ou fixture seedée
 * n'est créée; l'objectif est la composition des clauses/paramètres et le
 * comportement de pagination.
 *
 * Dépend de `JournalLinesRepository`, `TenantContextRunner`, `BadRequestException`
 * et `Buffer` pour les curseurs synthétiques.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Modèle persisté introduit par `0017_treasury_ledger`.
 */
import { BadRequestException } from '@nestjs/common';
import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../../database/tenant-context';
import { JournalLinesRepository } from './journal-lines.repository';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const journalEntryId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('JournalLinesRepository.listForOrganization', () => {
  it('isole les lignes par organisation et accepte un filtre d’écriture', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);

    await repository.listForOrganization(
      { userId: 'user-id', organizationIds: [organizationId] },
      organizationId,
      20,
      journalEntryId,
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('jl.organization_id = $1');
    expect(sql).toContain('jl.journal_entry_id = $2');
    expect(sql).toContain(
      'ORDER BY jl.journal_entry_id ASC, jl.line_no ASC, jl.id ASC',
    );
    expect(params).toEqual([organizationId, journalEntryId, 21]);
  });

  it('refuse les curseurs globaux mal formés', async () => {
    const query = vi.fn();
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);

    await expect(
      repository.listForOrganization(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
        20,
        undefined,
        'not-a-cursor',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('crée et applique un curseur global stable', async () => {
    const firstLine = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      organizationId,
      journalEntryId,
      lineNo: 1,
      ledgerAccountId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      accountNumber: '411',
      accountLabel: 'Clients',
      debit: '10.00',
      credit: '0.00',
      description: null,
      partyId: null,
      originalCurrency: null,
      originalAmount: null,
      exchangeRate: null,
    };
    const secondLine = {
      ...firstLine,
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      lineNo: 2,
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [firstLine, secondLine] })
      .mockResolvedValueOnce({ rows: [] });
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);
    const ctx = { userId: 'user-id', organizationIds: [organizationId] };

    const firstPage = await repository.listForOrganization(
      ctx,
      organizationId,
      1,
    );
    expect(firstPage.rows).toEqual([firstLine]);
    expect(firstPage.nextCursor).toBeTruthy();

    await repository.listForOrganization(
      ctx,
      organizationId,
      1,
      undefined,
      firstPage.nextCursor ?? undefined,
    );

    const [sql, params] = query.mock.calls[1] as [string, unknown[]];
    expect(sql).toContain(
      '(jl.journal_entry_id, jl.line_no, jl.id) > ($2::uuid, $3, $4::uuid)',
    );
    expect(params).toEqual([
      organizationId,
      journalEntryId,
      1,
      firstLine.id,
      2,
    ]);
  });

  it('demande limit + 1, retire la ligne sentinelle et produit le curseur depuis la dernière ligne visible', async () => {
    const line = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      organizationId,
      journalEntryId,
      lineNo: 1,
      ledgerAccountId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      accountNumber: '411',
      accountLabel: 'Clients',
      debit: '10.00',
      credit: '0.00',
      description: null,
      partyId: null,
      originalCurrency: null,
      originalAmount: null,
      exchangeRate: null,
    };
    const query = vi.fn().mockResolvedValue({
      rows: [line, { ...line, id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' }],
    });
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);

    const page = await repository.listForOrganization(
      { userId: 'user-id', organizationIds: [organizationId] },
      organizationId,
      1,
    );

    expect(page.rows).toEqual([line]);
    expect(page.nextCursor).toBeTruthy();
    expect(query.mock.calls[0]?.[1]).toEqual([organizationId, 2]);
  });

  it('rejette un curseur global contenant un UUID de ligne invalide avant le SQL', async () => {
    const query = vi.fn();
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);
    const cursor = Buffer.from(
      JSON.stringify({ journalEntryId, lineNo: 1, id: 'not-a-uuid' }),
    ).toString('base64url');

    await expect(
      repository.listForOrganization(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
        10,
        undefined,
        cursor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('JournalLinesRepository.listForEntry', () => {
  it('isole la page par tenant et écriture et applique la clé keyset', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);
    const cursor = Buffer.from(
      JSON.stringify({
        key: '2',
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      }),
    ).toString('base64url');

    await repository.listForEntry(
      { userId: 'user-id', organizationIds: [organizationId] },
      organizationId,
      journalEntryId,
      5,
      cursor,
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('jl.organization_id = $1');
    expect(sql).toContain('jl.journal_entry_id = $2');
    expect(sql).toContain('(jl.line_no, jl.id) > ($3, $4)');
    expect(sql).toContain('ORDER BY jl.line_no ASC, jl.id ASC');
    expect(params).toEqual([
      organizationId,
      journalEntryId,
      2,
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      6,
    ]);
  });

  it('refuse un numéro de ligne non entier ou un UUID de ligne invalide', async () => {
    const query = vi.fn();
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);
    const malformedCursors = [
      { key: '1.5', id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' },
      { key: '1', id: 'not-a-uuid' },
    ];

    for (const value of malformedCursors) {
      const cursor = Buffer.from(JSON.stringify(value)).toString('base64url');
      await expect(
        repository.listForEntry(
          { userId: 'user-id', organizationIds: [organizationId] },
          organizationId,
          journalEntryId,
          10,
          cursor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(query).not.toHaveBeenCalled();
  });
});

describe('JournalLinesRepository.entryExists', () => {
  it('recherche le parent avec les deux identifiants de portée', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ id: journalEntryId }],
    });
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);

    await expect(
      repository.entryExists(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
        journalEntryId,
      ),
    ).resolves.toBe(true);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('organization_id = $1 AND id = $2');
    expect(params).toEqual([organizationId, journalEntryId]);
  });

  it('renvoie false lorsque le parent est absent ou hors organisation', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const runner = {
      run: vi.fn(
        async (
          _ctx: unknown,
          callback: (queryContext: { query: typeof query }) => Promise<unknown>,
        ) => callback({ query }),
      ),
    } as unknown as TenantContextRunner;
    const repository = new JournalLinesRepository(runner);

    await expect(
      repository.entryExists(
        { userId: 'user-id', organizationIds: [organizationId] },
        organizationId,
        journalEntryId,
      ),
    ).resolves.toBe(false);
  });
});

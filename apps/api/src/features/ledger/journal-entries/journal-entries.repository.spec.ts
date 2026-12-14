/**
 * Spécifications ciblées du dépôt d'écritures de journal.
 *
 * Priorité du fichier :
 *   - vérifier les décisions de persistance et les paramètres SQL sensibles
 *     au tenant, aux transitions d'état, aux lignes comptables et aux audits;
 *   - confirmer le pont comptable depuis `accounting_entries`, en particulier
 *     l'exigence du mapping organisationnel `accounting_category_accounts`;
 *   - protéger les écritures de devise étrangère : lignes en devise de base
 *     et conservation des valeurs/taux d'origine;
 *   - confirmer que l'extourne inverse débit/crédit, poste la nouvelle
 *     écriture et audite la transition dans la même transaction.
 *
 * La fixture `createRepository` injecte un faux `TenantContextRunner`; chaque
 * test fournit des réponses SQL contrôlées par `vi.fn()`. Ces tests valident
 * le comportement observable du dépôt et ses paramètres, non la syntaxe ou
 * le plan d'exécution PostgreSQL. Ils n'ouvrent aucune connexion réelle.
 *
 * Scénarios de posting déjà couverts et conservés :
 *   - rejet si aucun plan validé n'est affecté;
 *   - rejet d'un mapping de catégorie absent avant toute insertion de journal
 *     ou de ligne;
 *   - posting réussi d'une recette en devise étrangère avec débit/crédit et
 *     métadonnées de conversion corrects.
 *
 * Scénarios complémentaires :
 *   - lecture tenant-scoped et paramètres exacts;
 *   - posting manuel : succès/audit ainsi que brouillon absent, mauvais état
 *     ou période fermée;
 *   - absence de plan et propagation des bornes inclusives de balance;
 *   - lecture groupée des lignes, y compris l'optimisation d'une liste vide;
 *   - création atomique d'un brouillon et annulation avant insertion sans
 *     plan;
 *   - suppression limitée aux brouillons manuels et audit seulement après
 *     succès;
 *   - audit secondaire Accounting best-effort et journalisé en cas d'échec.
 *
 * Cette suite s'ajoute aux tests de service (mappage HTTP/erreurs) et aux
 * tests de cas d'usage (orchestration et traduction des résultats).
 *
 * Dépend de `JournalEntriesRepository`, `TenantContextRunner`, Nest
 * `HttpException` et Vitest.
 *
 * Ressources DB touchées : aucune; SQL simulé.
 * Migration liée : `0017_treasury_ledger`.
 */
import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../../database/tenant-context';
import { JournalEntriesRepository } from './journal-entries.repository';

const ctx = {
  userId: '22222222-2222-4222-8222-222222222222',
  organizationIds: ['11111111-1111-4111-8111-111111111111'],
};
const organizationId = '11111111-1111-4111-8111-111111111111';

function createRepository(query: ReturnType<typeof vi.fn>) {
  const runner = {
    run: vi.fn(
      async (
        _ctx: unknown,
        callback: (queryContext: { query: typeof query }) => Promise<unknown>,
      ) => callback({ query }),
    ),
  } as unknown as TenantContextRunner;
  return new JournalEntriesRepository(runner);
}

describe('JournalEntriesRepository.postAccountingEntryToLedger', () => {
  it('exige un plan comptable validé pour le tenant', async () => {
    const query = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('FROM accounting_entries')) {
        return {
          rows: [{ id: 'entry-id', organizationId, status: 'draft' }],
        };
      }
      return { rows: [] };
    });
    const repository = createRepository(query);

    await expect(
      repository.postAccountingEntryToLedger(
        ctx,
        organizationId,
        ctx.userId,
        'entry-id',
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'account_plans.organization_plan_required',
      }),
    });
  });

  it('exige le mapping organisationnel de catégorie avant toute insertion de lignes', async () => {
    const query = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('FROM accounting_entries')) {
        return {
          rows: [
            {
              id: 'entry-id',
              organizationId,
              status: 'draft',
              kind: 'expense',
              categoryId: 'category-id',
              financialAccountId: 'financial-account-id',
            },
          ],
        };
      }
      if (sql.includes('SELECT p.id')) return { rows: [{ id: 'plan-id' }] };
      if (sql.includes('fa.kind::text')) {
        return {
          rows: [
            {
              baseCurrency: 'XAF',
              financialAccountKind: 'bank',
              cashLedgerAccountId: 'cash-account-id',
              cashLedgerAccountActive: true,
              cashLedgerAccountPostable: true,
              categoryLedgerAccountId: null,
              categoryLedgerAccountActive: null,
              categoryLedgerAccountPostable: null,
            },
          ],
        };
      }
      return { rows: [] };
    });
    const repository = createRepository(query);

    await expect(
      repository.postAccountingEntryToLedger(
        ctx,
        organizationId,
        ctx.userId,
        'entry-id',
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'accounting_category_accounts.mapping_required',
      }),
    });

    const [postingSql, postingParams] = query.mock.calls.find(([sql]) =>
      sql.includes('fa.kind::text'),
    ) as [string, unknown[]];
    expect(postingSql).toContain('LEFT JOIN accounting_category_accounts aca');
    expect(postingSql).toContain('aca.organization_id = o.id');
    expect(postingParams).toEqual([
      organizationId,
      'financial-account-id',
      'category-id',
      'expense',
    ]);
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO journal_entries'),
      ),
    ).toBe(false);
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO journal_lines'),
      ),
    ).toBe(false);
  });
});

describe('JournalEntriesRepository.reverseManualEntry', () => {
  it('crée, poste et audite l’extourne dans une transaction tenant', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM journal_entries') && sql.includes('FOR UPDATE')) {
        return {
          rows: [
            {
              id: 'source-entry',
              journalId: 'journal-id',
              status: 'posted',
              currency: 'XAF',
              sourceType: 'manual',
            },
          ],
        };
      }
      if (sql.includes('FROM accounting_periods')) {
        return { rows: [{ id: 'period-id' }] };
      }
      if (sql.includes('INSERT INTO journal_entries')) {
        return { rows: [{ id: 'reversal-entry' }] };
      }
      if (sql.includes('UPDATE journal_entries')) {
        return {
          rows: [
            {
              id: sql.includes("status = 'reversed'")
                ? 'source-entry'
                : 'reversal-entry',
            },
          ],
        };
      }
      return { rows: [] };
    });
    const repository = createRepository(query);

    await expect(
      repository.reverseManualEntry(
        ctx,
        organizationId,
        'source-entry',
        ctx.userId,
        'corr-id',
        { reversalDate: '2026-02-01', reason: 'Correction' },
      ),
    ).resolves.toEqual({
      kind: 'reversed',
      id: 'reversal-entry',
      reversedEntryId: 'source-entry',
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('credit, debit'),
      [organizationId, 'reversal-entry', 'source-entry'],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('ledger.journal_entry_reversed'),
      expect.any(Array),
    );
  });
});

describe('JournalEntriesRepository.postAccountingEntryToLedger — devise étrangère', () => {
  it('poste les lignes en devise de base et conserve les montants/taux d’origine', async () => {
    let journalLineParams: unknown[] | undefined;
    const query = vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM accounting_entries')) {
        return {
          rows: [
            {
              id: 'entry-id',
              organizationId,
              entryNumber: 'TRX-2026-001',
              kind: 'income',
              entryDate: '2026-01-15',
              amount: '100.00',
              amountBase: '65595.70',
              exchangeRate: '655.9570000000',
              currency: 'EUR',
              categoryId: 'category-id',
              description: 'Vente',
              partyId: null,
              status: 'draft',
              financialAccountId: 'financial-account-id',
            },
          ],
        };
      }
      if (sql.includes('SELECT p.id')) return { rows: [{ id: 'plan-id' }] };
      if (sql.includes('fa.kind::text')) {
        return {
          rows: [
            {
              baseCurrency: 'XAF',
              financialAccountKind: 'bank',
              cashLedgerAccountId: 'cash-account-id',
              cashLedgerAccountActive: true,
              cashLedgerAccountPostable: true,
              categoryLedgerAccountId: 'sales-account-id',
              categoryLedgerAccountActive: true,
              categoryLedgerAccountPostable: true,
            },
          ],
        };
      }
      if (sql.includes('FROM journals'))
        return { rows: [{ id: 'journal-id' }] };
      if (sql.includes('INSERT INTO journal_entries')) {
        return { rows: [{ id: 'journal-entry-id' }] };
      }
      if (sql.includes('INSERT INTO journal_lines')) {
        journalLineParams = params;
        return { rows: [] };
      }
      if (sql.includes('UPDATE journal_entries')) {
        return { rows: [{ id: 'journal-entry-id' }] };
      }
      if (sql.includes('UPDATE accounting_entries')) {
        return {
          rows: [{ id: 'entry-id', journalEntryId: 'journal-entry-id' }],
        };
      }
      return { rows: [] };
    });
    const repository = createRepository(query);

    const result = await repository.postAccountingEntryToLedger(
      ctx,
      organizationId,
      ctx.userId,
      'entry-id',
    );

    expect(result.journalEntryId).toBe('journal-entry-id');
    expect(journalLineParams).toEqual([
      organizationId,
      'journal-entry-id',
      'cash-account-id',
      '65595.70',
      'sales-account-id',
      'Vente',
      null,
      'EUR',
      '100.00',
      '655.9570000000',
    ]);
  });
});

describe('JournalEntriesRepository.findById', () => {
  it('inclut le tenant et l’identifiant dans la requête', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ id: 'entry-id', organizationId, status: 'draft' }],
    });
    const repository = createRepository(query);

    await repository.findById(ctx, organizationId, 'entry-id');

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('WHERE je.organization_id = $1 AND je.id = $2');
    expect(params).toEqual([organizationId, 'entry-id']);
  });
});

describe('JournalEntriesRepository.postDraft', () => {
  it('poste et audite un brouillon dans une période ouverte', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FOR UPDATE')) {
        return { rows: [{ id: 'entry-id', status: 'draft' }] };
      }
      if (sql.includes('FROM accounting_periods')) {
        return { rows: [{ id: 'period-id' }] };
      }
      if (sql.includes("SET status = 'posted'")) {
        return { rows: [{ id: 'entry-id' }] };
      }
      return { rows: [] };
    });
    const repository = createRepository(query);

    await expect(
      repository.postDraft(
        ctx,
        organizationId,
        'entry-id',
        ctx.userId,
        'corr-id',
      ),
    ).resolves.toEqual({ kind: 'posted', id: 'entry-id' });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('ledger.journal_entry_posted'),
      [ctx.userId, organizationId, 'entry-id', 'corr-id'],
    );
  });

  it('retourne not-found, not-draft et period-closed sans transition', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FOR UPDATE')) {
        return { rows: [{ id: 'entry-id', status: 'posted' }] };
      }
      return { rows: [] };
    });
    const repository = createRepository(query);
    query.mockResolvedValueOnce({ rows: [] });

    await expect(
      repository.postDraft(ctx, organizationId, 'missing', ctx.userId, 'corr'),
    ).resolves.toEqual({ kind: 'not-found' });

    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FOR UPDATE')) {
        return { rows: [{ id: 'entry-id', status: 'posted' }] };
      }
      return { rows: [] };
    });
    await expect(
      repository.postDraft(ctx, organizationId, 'entry-id', ctx.userId, 'corr'),
    ).resolves.toEqual({ kind: 'not-draft' });

    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FOR UPDATE')) {
        return { rows: [{ id: 'entry-id', status: 'draft' }] };
      }
      return { rows: [] };
    });
    await expect(
      repository.postDraft(ctx, organizationId, 'entry-id', ctx.userId, 'corr'),
    ).resolves.toEqual({ kind: 'period-closed' });
    expect(query.mock.calls.some(([sql]) => sql.includes('SET status ='))).toBe(
      false,
    );
  });
});

describe('JournalEntriesRepository.trialBalance', () => {
  it('retourne null sans plan et n’exécute pas la requête des comptes', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await expect(
      repository.trialBalance(ctx, organizationId, {}),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0]?.[0]).toContain('account_plans');
  });

  it('filtre les dates inclusives et conserve les montants décimaux textuels', async () => {
    const query = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('SELECT p.id, o.base_currency')) {
        return { rows: [{ id: 'plan-id', baseCurrency: 'XAF' }] };
      }
      return {
        rows: [
          {
            id: 'account-id',
            number: '411',
            label: 'Clients',
            debit: '100.10',
            credit: '20.05',
            balance: '80.05',
          },
        ],
      };
    });
    const repository = createRepository(query);

    await expect(
      repository.trialBalance(ctx, organizationId, {
        from: '2026-01-01',
        to: '2026-01-31',
      }),
    ).resolves.toEqual({
      planId: 'plan-id',
      baseCurrency: 'XAF',
      accounts: [
        {
          id: 'account-id',
          number: '411',
          label: 'Clients',
          debit: '100.10',
          credit: '20.05',
          balance: '80.05',
        },
      ],
    });
    expect(query.mock.calls[1]?.[1]).toEqual([
      organizationId,
      'plan-id',
      '2026-01-01',
      '2026-01-31',
    ]);
  });
});

describe('JournalEntriesRepository.linesForEntries', () => {
  it('évite le SQL pour une liste vide d’identifiants', async () => {
    const query = vi.fn();
    const repository = createRepository(query);

    await expect(
      repository.linesForEntries(ctx, organizationId, []),
    ).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('restreint les lignes au tenant et aux UUID demandés', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await repository.linesForEntries(ctx, organizationId, ['entry-id']);

    expect(query.mock.calls[0]?.[0]).toContain('jl.organization_id = $1');
    expect(query.mock.calls[0]?.[1]).toEqual([organizationId, ['entry-id']]);
  });
});

describe('JournalEntriesRepository.createDraft', () => {
  it('crée le brouillon, ses lignes et son audit dans la portée tenant', async () => {
    const insertedLine = {
      id: 'line-id',
      organizationId,
      journalEntryId: 'new-entry-id',
      lineNo: 1,
      ledgerAccountId: 'account-id',
      accountNumber: '411',
      accountLabel: '',
      debit: '10.00',
      credit: '0',
      description: null,
      partyId: null,
      originalCurrency: null,
      originalAmount: null,
      exchangeRate: null,
    };
    const fullEntry = {
      id: 'new-entry-id',
      organizationId,
      journalId: 'journal-id',
      entryDate: '2026-01-15',
      reference: null,
      description: 'Saisie manuelle',
      status: 'draft',
      journalKind: 'general',
      currency: 'XAF',
      createdBy: ctx.userId,
      createdAt: new Date('2026-01-15T00:00:00.000Z'),
      postedAt: null,
      postedBy: null,
      reversalEntryId: null,
      sourceType: 'manual',
      sourceId: null,
    };
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('AS "planId"')) {
        return { rows: [{ planId: 'plan-id' }] };
      }
      if (sql.includes('INSERT INTO journal_entries')) {
        return { rows: [{ id: 'new-entry-id' }] };
      }
      if (sql.includes('INSERT INTO journal_lines')) {
        return { rows: [insertedLine] };
      }
      if (sql.includes('SELECT number, label FROM ledger_accounts')) {
        return { rows: [{ number: '411', label: 'Clients' }] };
      }
      if (sql.includes('FROM journal_entries je')) {
        return { rows: [fullEntry] };
      }
      return { rows: [] };
    });
    const repository = createRepository(query);
    const input = {
      journalId: 'journal-id',
      entryDate: '2026-01-15',
      description: 'Saisie manuelle',
      lines: [{ ledgerAccountId: 'account-id', debit: '10.00', credit: '0' }],
    };

    await expect(
      repository.createDraft(ctx, organizationId, ctx.userId, 'corr-id', input),
    ).resolves.toEqual({
      entry: fullEntry,
      lines: [
        { ...insertedLine, accountNumber: '411', accountLabel: 'Clients' },
      ],
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('ledger.journal_entry_created'),
      expect.arrayContaining([ctx.userId, organizationId, 'new-entry-id']),
    );
  });

  it('annule la création si le plan validé manque', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await expect(
      repository.createDraft(ctx, organizationId, ctx.userId, 'corr-id', {
        journalId: 'journal-id',
        entryDate: '2026-01-15',
        description: 'Saisie manuelle',
        lines: [],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'account_plans.organization_plan_required',
      }),
    });
    expect(query).toHaveBeenCalledOnce();
  });
});

describe('JournalEntriesRepository.deleteDraft', () => {
  it('supprime et audite uniquement un brouillon manuel correspondant', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: 'entry-id' }] });
    const repository = createRepository(query);

    await expect(
      repository.deleteDraft(
        ctx,
        organizationId,
        ctx.userId,
        'corr-id',
        'entry-id',
      ),
    ).resolves.toBe(true);
    const [deleteSql, deleteParams] = query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(deleteSql).toContain("status = 'draft'");
    expect(deleteSql).toContain('source_type IS NULL');
    expect(deleteParams).toEqual([organizationId, 'entry-id']);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('ne crée pas d’audit si aucune écriture admissible n’est supprimée', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createRepository(query);

    await expect(
      repository.deleteDraft(
        ctx,
        organizationId,
        ctx.userId,
        'corr-id',
        'entry-id',
      ),
    ).resolves.toBe(false);
    expect(query).toHaveBeenCalledOnce();
  });
});

describe('JournalEntriesRepository.auditAccountingEntryPosted', () => {
  it('signale un échec d’audit secondaire sans relancer la mutation', async () => {
    const query = vi.fn().mockRejectedValue(new Error('audit indisponible'));
    const repository = createRepository(query);
    const warning = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});

    await expect(
      repository.auditAccountingEntryPosted(
        ctx,
        organizationId,
        ctx.userId,
        'corr-id',
        'entry-id',
        'journal-entry-id',
      ),
    ).resolves.toBeUndefined();
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('audit indisponible'),
    );
    warning.mockRestore();
  });
});

/**
 * Tests des requêtes critiques du dépôt de plans comptables.
 *
 * Le runner tenant est remplacé par un client transactionnel en mémoire. Ces
 * tests valident le filtre du catalogue pré-onboarding et la limite métier du
 * bootstrap : seules les catégories système possédant un compte par défaut
 * sont mappées automatiquement; aucune connexion PostgreSQL n'est ouverte.
 */
import { describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantQuery,
} from '../../../database/tenant-context';
import {
  AccountPlansRepository,
  type AccountPlansRow,
} from './account-plans.repository';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_ID = '33333333-3333-4333-8333-333333333333';
const CONTEXT: TenantContext = {
  userId: USER_ID,
  organizationIds: [ORGANIZATION_ID],
};

const PLAN_ROW: AccountPlansRow = {
  id: PLAN_ID,
  code: 'syscohada',
  version: '2017',
  name: 'SYSCOHADA révisé',
  countryCode: null,
  status: 'validated',
  sourceReference: 'Référentiel de test',
  sourceUrl: 'https://example.test/plan',
  validatedBy: '44444444-4444-4444-8444-444444444444',
  validatedAt: new Date('2025-02-04T04:05:06.000Z'),
  createdBy: USER_ID,
  createdAt: new Date('2025-02-03T04:05:06.000Z'),
};

function createRepository() {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    const rows = sql.startsWith('UPDATE organizations o') ? [PLAN_ROW] : [];
    return { rows, rowCount: rows.length };
  });
  const transaction = { query: query as unknown as TenantQuery['query'] };
  const runner = {
    run: vi.fn(
      async (
        _context: TenantContext,
        callback: (client: TenantQuery) => Promise<unknown>,
      ) => callback(transaction),
    ),
  };
  return {
    query,
    repository: new AccountPlansRepository(runner as never),
  };
}

describe('AccountPlansRepository', () => {
  it('filtre le catalogue pré-onboarding par pays et ne retourne que les plans validés', async () => {
    const { query, repository } = createRepository();

    await expect(
      repository.listSelectableForCountry(CONTEXT, {
        countryCode: 'CM',
        limit: 20,
      }),
    ).resolves.toEqual({ rows: [], nextCursor: null });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("status = 'validated'"),
      ['CM', 21],
    );
    expect(query.mock.calls[0]?.[0]).toContain(
      '(country_code IS NULL OR country_code = $1)',
    );
    expect(query.mock.calls[0]?.[0]).not.toContain('organization_id');
  });

  it('ne préremplit que les mappings des catégories système ayant un compte par défaut', async () => {
    const { query, repository } = createRepository();

    await expect(
      repository.selectAndBootstrapOrganization(
        CONTEXT,
        ORGANIZATION_ID,
        PLAN_ID,
        USER_ID,
        'correlation-ledger-bootstrap',
      ),
    ).resolves.toMatchObject({
      kind: 'selected',
      plan: { id: PLAN_ID },
    });

    const mappingQuery = query.mock.calls.find(([sql]) =>
      sql.includes('INSERT INTO accounting_category_accounts'),
    );
    expect(mappingQuery?.[0]).toContain('AND c.is_system');
    expect(mappingQuery?.[0]).toContain('c.default_account_number IS NOT NULL');
    expect(mappingQuery?.[0]).not.toContain('c.organization_id = $1');
    expect(mappingQuery?.[1]).toEqual([ORGANIZATION_ID, PLAN_ID]);
  });
});

/**
 * Spécification SQL du repository de comptes Ledger.
 *
 * Le runner tenant est remplacé par un faux client transactionnel : les tests
 * inspectent les requêtes paramétrées réellement construites sans ouvrir de
 * connexion PostgreSQL. Ils vérifient les filtres de portée, la pagination
 * keyset, le décodage de curseurs non fiables et les garde-fous de dépendance
 * des mutations organisationnelles.
 *
 * Les règles de mapping DTO, les permissions et les statuts HTTP sont testés
 * dans les suites du contrôleur et du service.
 *
 * Dépendances :
 *   - `LedgerAccountsRepository`;
 *   - `TenantContextRunner`, remplacé par un spy qui exécute le callback;
 *   - Vitest pour les doubles de requête.
 *
 * Ressources DB touchées : aucune base réelle; les chaînes SQL ciblent
 * `ledger_accounts`, `account_plans`, `organizations`, `journal_lines`,
 * `accounting_category_accounts` et `financial_accounts`.
 * Migration liée : `0017_treasury_ledger`.
 */
import { describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import { LedgerAccountsRepository } from './accounts.repository';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const PLAN_ID = '33333333-3333-4333-8333-333333333333';
const ctx = {
  userId: '44444444-4444-4444-8444-444444444444',
  organizationIds: [ORGANIZATION_ID],
} as TenantContext;

function makeRepository(
  query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
) {
  const runner = {
    run: vi.fn(
      async (
        _context: unknown,
        callback: (queryContext: { query: typeof query }) => Promise<unknown>,
      ) => callback({ query }),
    ),
  } as unknown as TenantContextRunner;
  return {
    repository: new LedgerAccountsRepository(runner),
    runner,
    query,
  };
}

function encodeCursor(value: Record<string, string>): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

describe('LedgerAccountsRepository', () => {
  describe('liste plateforme', () => {
    it('limite la liste aux comptes globaux et applique le plan', async () => {
      const rows = [
        {
          id: ACCOUNT_ID,
          planId: PLAN_ID,
          organizationId: null,
          number: '411',
          label: 'Clients',
          accountClass: 4,
          kind: 'asset',
          parentId: null,
          parentNumber: null,
          parentLabel: null,
          isPostable: true,
          isActive: true,
          planCode: 'syscohada',
          planName: 'SYSCOHADA',
          planCountryCode: 'CM',
          planStatus: 'draft',
        },
      ];
      const { repository, query } = makeRepository(
        vi.fn().mockResolvedValue({ rows, rowCount: 1 }),
      );

      await expect(
        repository.listForPlatform(ctx, { limit: 2, planId: PLAN_ID }),
      ).resolves.toEqual({ rows, nextCursor: null });
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('la.organization_id IS NULL'),
        [PLAN_ID, 3],
      );
      expect(query.mock.calls[0]?.[0]).toContain('la.plan_id = $1');
      expect(query.mock.calls[0]?.[0]).toContain(
        'ORDER BY p.code ASC, la.number ASC, la.id ASC',
      );
    });

    it('échappe les jokers de recherche et reprend après le curseur keyset', async () => {
      const cursor = encodeCursor({
        planCode: 'syscohada',
        number: '411',
        id: ACCOUNT_ID,
      });
      const { repository, query } = makeRepository();

      await repository.listForPlatform(ctx, {
        limit: 5,
        q: 'A%_',
        isActive: 'false',
        class: 4,
        kind: 'asset',
        cursor,
      });

      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('NOT la.is_active');
      expect(sql).toContain('la.class = $1');
      expect(sql).toContain('la.kind = $2');
      expect(sql).toContain('ESCAPE');
      expect(sql).toContain('(p.code, la.number, la.id) >');
      expect(params).toEqual([
        4,
        'asset',
        '%A\\%\\_%',
        'syscohada',
        '411',
        ACCOUNT_ID,
        6,
      ]);
    });

    it('rejette un curseur mal formé avant toute requête SQL', async () => {
      const { repository, query } = makeRepository();

      await expect(
        repository.listForPlatform(ctx, { limit: 10, cursor: 'not-json' }),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: 'ledger_accounts.invalid_cursor' },
      });
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe('liste organisationnelle', () => {
    it('joint le plan validé et retourne uniquement les comptes de ce plan visibles', async () => {
      const plan = {
        id: PLAN_ID,
        code: 'syscohada',
        version: '2017',
        name: 'SYSCOHADA',
        countryCode: 'CM',
      };
      const rows = [
        {
          id: ACCOUNT_ID,
          planId: PLAN_ID,
          organizationId: null,
          number: '411',
          label: 'Clients',
          accountClass: 4,
          kind: 'asset',
          parentId: null,
          parentNumber: null,
          parentLabel: null,
          isPostable: true,
          isActive: true,
        },
      ];
      const query = vi.fn(async (sql: string) => {
        if (sql.includes('FROM organizations o')) return { rows: [plan] };
        return { rows };
      });
      const { repository } = makeRepository(query);

      await expect(
        repository.listForOrganization(ctx, ORGANIZATION_ID, {
          limit: 10,
          isActive: 'true',
          class: 4,
          kind: 'asset',
        }),
      ).resolves.toEqual({ plan, rows, nextCursor: null });
      expect(query).toHaveBeenCalledTimes(2);
      expect(query.mock.calls[0]?.[1]).toEqual([ORGANIZATION_ID]);
      expect(query.mock.calls[1]?.[0]).toContain(
        '(la.organization_id IS NULL OR la.organization_id = $2)',
      );
      expect(query.mock.calls[1]?.[0]).toContain('la.class = $3');
      expect(query.mock.calls[1]?.[0]).toContain('la.kind = $4');
      expect(query.mock.calls[1]?.[1]).toEqual([
        PLAN_ID,
        ORGANIZATION_ID,
        4,
        'asset',
        11,
      ]);
    });

    it('renvoie une page vide si aucun plan validé n’est affecté', async () => {
      const { repository, query } = makeRepository();

      await expect(
        repository.listForOrganization(ctx, ORGANIZATION_ID, { limit: 10 }),
      ).resolves.toEqual({ plan: null, rows: [], nextCursor: null });
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('inclut le tenant et l’organisation dans la lecture d’un compte', async () => {
      const { repository, query } = makeRepository();

      await repository.findForOrganization(ctx, ORGANIZATION_ID, ACCOUNT_ID);

      expect(query).toHaveBeenCalledWith(
        expect.stringContaining(
          '(la.organization_id IS NULL OR la.organization_id = $2)',
        ),
        [ACCOUNT_ID, ORGANIZATION_ID],
      );
      expect(query.mock.calls[0]?.[0]).toContain(
        'o.account_plan_id = la.plan_id',
      );
    });

    it('rejette un curseur invalide après avoir déterminé le plan actif', async () => {
      const query = vi.fn().mockResolvedValue({
        rows: [
          {
            id: PLAN_ID,
            code: 'syscohada',
            version: '2017',
            name: 'SYSCOHADA',
            countryCode: 'CM',
          },
        ],
      });
      const { repository } = makeRepository(query);

      await expect(
        repository.listForOrganization(ctx, ORGANIZATION_ID, {
          limit: 10,
          cursor: 'not-json',
        }),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: 'ledger_accounts.invalid_cursor' },
      });
      expect(query).toHaveBeenCalledTimes(1);
    });
  });

  describe('mutations et dépendances', () => {
    it('insère un compte global avec classe dérivée et parent du même plan', async () => {
      const { repository, query } = makeRepository(
        vi.fn().mockResolvedValue({ rows: [{ id: ACCOUNT_ID }] }),
      );
      const input = {
        planId: PLAN_ID,
        number: '411001',
        label: 'Clients',
        kind: 'asset' as const,
        parentId: ACCOUNT_ID,
        isPostable: true,
      };

      await repository.createForPlatform(ctx, input);

      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain("p.status = 'draft'");
      expect(sql).toContain('parent.plan_id = p.id');
      expect(sql).toContain('left($2, 1)::smallint');
      expect(params).toEqual([
        PLAN_ID,
        '411001',
        'Clients',
        'asset',
        ACCOUNT_ID,
        true,
      ]);
    });

    it('protège les comptes organisationnels référencés lors des changements', async () => {
      const { repository, query } = makeRepository();

      await repository.updateOrganizationAccount(
        ctx,
        ORGANIZATION_ID,
        ACCOUNT_ID,
        { isActive: false },
      );

      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('NOT EXISTS (SELECT 1 FROM journal_lines');
      expect(sql).toContain(
        'NOT EXISTS (SELECT 1 FROM accounting_category_accounts',
      );
      expect(sql).toContain('NOT EXISTS (SELECT 1 FROM financial_accounts');
      expect(params).toEqual([false, ORGANIZATION_ID, ACCOUNT_ID]);
    });

    it('désactive logiquement uniquement un compte actif sans références', async () => {
      const { repository, query } = makeRepository();

      await repository.disableOrganizationAccount(
        ctx,
        ORGANIZATION_ID,
        ACCOUNT_ID,
      );

      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('SET is_active = false');
      expect(sql).toContain('la.organization_id = $2');
      expect(sql).toContain('AND la.is_active');
      expect(sql).toContain('NOT EXISTS');
      expect(params).toEqual([ACCOUNT_ID, ORGANIZATION_ID]);
    });
  });
});

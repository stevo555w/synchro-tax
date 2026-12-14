/**
 * Tests unitaires de `AccountingCategoryAccountsService`.
 *
 * Le dépôt est mocké pour isoler les règles d'application : contexte
 * organisationnel obligatoire, traduction des résultats de mapping,
 * distinction entre catégorie inaccessible/inactive et compte indisponible,
 * conversion des projections SQL et suppression idempotente.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountingCategoryAccountResponse,
  ListAccountingCategoryAccountsQuery,
  SetAccountingCategoryAccountDto,
} from './accounting-category-accounts.dto';
import { AccountingCategoryAccountsService } from './accounting-category-accounts.service';
import type { AccountingCategoryAccountsRow } from './accounting-category-accounts.repository';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const CATEGORY_ID = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const CREATED_AT = new Date('2025-03-04T05:06:07.000Z');

const ctx = {
  userId: '44444444-4444-4444-8444-444444444444',
  organizationId: ORGANIZATION_ID,
  organizationIds: [ORGANIZATION_ID],
  correlationId: 'corr-category-account',
} as RequestContext;

const query: ListAccountingCategoryAccountsQuery = {
  limit: 25,
  cursor: 'next-cursor',
  kind: 'expense',
  isActive: 'true',
};

const input: SetAccountingCategoryAccountDto = { ledgerAccountId: ACCOUNT_ID };

function makeRow(
  overrides: Partial<AccountingCategoryAccountsRow> = {},
): AccountingCategoryAccountsRow {
  return {
    categoryId: CATEGORY_ID,
    categoryCode: 'office_rent',
    categoryLabel: 'Loyer de bureau',
    kind: 'expense',
    isSystem: true,
    isActive: true,
    description: 'Charges locatives',
    defaultAccountNumber: '622',
    counterpartyAccountNumber: '401',
    accountClass: 6,
    ledgerKind: 'expense',
    ledgerAccountId: ACCOUNT_ID,
    ledgerAccountNumber: '622100',
    ledgerAccountLabel: 'Loyer des locaux',
    ledgerAccountKind: 'expense',
    ledgerAccountOrganizationId: null,
    ledgerAccountIsActive: true,
    createdAt: CREATED_AT,
    ...overrides,
  };
}

function makeHarness() {
  const repo = {
    findByCategoryId: vi.fn(),
    list: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  };
  const service = new AccountingCategoryAccountsService(repo as never);
  return { repo, service };
}

describe('AccountingCategoryAccountsService', () => {
  let harness: ReturnType<typeof makeHarness>;

  beforeEach(() => {
    vi.clearAllMocks();
    harness = makeHarness();
  });

  describe('lecture des catégories et mappings', () => {
    it('mappe la projection catégorie/mapping sans exposer la date SQL interne', async () => {
      const row = makeRow();
      harness.repo.findByCategoryId.mockResolvedValue(row);

      const result = await harness.service.findByCategoryId(ctx, CATEGORY_ID);

      expect(result).toEqual({
        categoryId: CATEGORY_ID,
        categoryCode: 'office_rent',
        categoryLabel: 'Loyer de bureau',
        kind: 'expense',
        isSystem: true,
        isActive: true,
        description: 'Charges locatives',
        defaultAccountNumber: '622',
        counterpartyAccountNumber: '401',
        accountClass: 6,
        ledgerKind: 'expense',
        ledgerAccountId: ACCOUNT_ID,
        ledgerAccountNumber: '622100',
        ledgerAccountLabel: 'Loyer des locaux',
        ledgerAccountKind: 'expense',
        ledgerAccountOrganizationId: null,
        ledgerAccountIsActive: true,
      } satisfies AccountingCategoryAccountResponse);
      expect(harness.repo.findByCategoryId).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        CATEGORY_ID,
      );
      expect(result).not.toHaveProperty('createdAt');
    });

    it('retourne 404 sans révéler une catégorie absente ou hors organisation', async () => {
      harness.repo.findByCategoryId.mockResolvedValue(null);

      await expect(
        harness.service.findByCategoryId(ctx, CATEGORY_ID),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'accounting_category_accounts.category_not_found' },
      });
    });

    it('mappe les éléments de liste et conserve le curseur', async () => {
      harness.repo.list.mockResolvedValue({
        rows: [
          makeRow(),
          makeRow({
            categoryId: '55555555-5555-4555-8555-555555555555',
            ledgerAccountId: null,
            ledgerAccountNumber: null,
            ledgerAccountLabel: null,
            ledgerAccountKind: null,
            ledgerAccountOrganizationId: null,
            ledgerAccountIsActive: null,
          }),
        ],
        nextCursor: 'following-page',
      });

      await expect(harness.service.list(ctx, query)).resolves.toMatchObject({
        items: [
          { categoryId: CATEGORY_ID, ledgerAccountId: ACCOUNT_ID },
          {
            ledgerAccountId: null,
            ledgerAccountNumber: null,
            ledgerAccountIsActive: null,
          },
        ],
        nextCursor: 'following-page',
      });
      expect(harness.repo.list).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        query,
      );
    });

    it('retourne une liste vide avec le curseur fourni par le dépôt', async () => {
      harness.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await expect(harness.service.list(ctx, query)).resolves.toEqual({
        items: [],
        nextCursor: null,
      });
    });

    it('refuse chaque opération sans organisation issue du contexte', async () => {
      const contextWithoutOrganization = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;

      await expect(
        harness.service.findByCategoryId(
          contextWithoutOrganization,
          CATEGORY_ID,
        ),
      ).rejects.toMatchObject({ status: 500 });
      await expect(
        harness.service.list(contextWithoutOrganization, query),
      ).rejects.toMatchObject({ status: 500 });
      await expect(
        harness.service.set(contextWithoutOrganization, CATEGORY_ID, input),
      ).rejects.toMatchObject({ status: 500 });
      await expect(
        harness.service.clear(contextWithoutOrganization, CATEGORY_ID),
      ).rejects.toMatchObject({ status: 500 });
      expect(harness.repo.findByCategoryId).not.toHaveBeenCalled();
      expect(harness.repo.list).not.toHaveBeenCalled();
      expect(harness.repo.set).not.toHaveBeenCalled();
      expect(harness.repo.delete).not.toHaveBeenCalled();
    });
  });

  describe('configuration du mapping', () => {
    it('persiste puis relit la correspondance avec ses métadonnées de compte', async () => {
      const row = makeRow({ ledgerAccountOrganizationId: ORGANIZATION_ID });
      harness.repo.set.mockResolvedValue(true);
      harness.repo.findByCategoryId.mockResolvedValue(row);

      await expect(
        harness.service.set(ctx, CATEGORY_ID, input),
      ).resolves.toMatchObject({
        categoryId: CATEGORY_ID,
        ledgerAccountId: ACCOUNT_ID,
        ledgerAccountOrganizationId: ORGANIZATION_ID,
      });
      expect(harness.repo.set).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        CATEGORY_ID,
        input,
      );
      expect(harness.repo.findByCategoryId).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        CATEGORY_ID,
      );
    });

    it.each([
      [null, 404, 'accounting_category_accounts.category_not_found'],
      [
        makeRow({ isActive: false }),
        409,
        'accounting_category_accounts.category_inactive',
      ],
      [
        makeRow({ isActive: true }),
        400,
        'accounting_category_accounts.account_not_available',
      ],
    ] as const)(
      'traduit un échec du dépôt selon la catégorie visible et active',
      async (category, status, code) => {
        harness.repo.set.mockResolvedValue(false);
        harness.repo.findByCategoryId.mockResolvedValue(category);

        await expect(
          harness.service.set(ctx, CATEGORY_ID, input),
        ).rejects.toMatchObject({ status, response: { code } });
      },
    );

    it('propage les erreurs inattendues du dépôt sans les convertir en succès', async () => {
      const failure = new Error('database unavailable');
      harness.repo.set.mockRejectedValue(failure);

      await expect(harness.service.set(ctx, CATEGORY_ID, input)).rejects.toBe(
        failure,
      );
      expect(harness.repo.findByCategoryId).not.toHaveBeenCalled();
    });
  });

  describe('suppression du mapping', () => {
    it('vérifie la visibilité de la catégorie puis supprime le mapping du tenant courant', async () => {
      harness.repo.findByCategoryId.mockResolvedValue(makeRow());
      harness.repo.delete.mockResolvedValue(true);

      await expect(
        harness.service.clear(ctx, CATEGORY_ID),
      ).resolves.toBeUndefined();
      expect(harness.repo.findByCategoryId).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        CATEGORY_ID,
      );
      expect(harness.repo.delete).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        CATEGORY_ID,
      );
    });

    it('retourne 404 et ne supprime rien si la catégorie est hors périmètre', async () => {
      harness.repo.findByCategoryId.mockResolvedValue(null);

      await expect(
        harness.service.clear(ctx, CATEGORY_ID),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'accounting_category_accounts.category_not_found' },
      });
      expect(harness.repo.delete).not.toHaveBeenCalled();
    });

    it('traite comme un succès le mapping déjà absent d’une catégorie visible', async () => {
      harness.repo.findByCategoryId.mockResolvedValue(
        makeRow({
          ledgerAccountId: null,
          ledgerAccountNumber: null,
          ledgerAccountLabel: null,
          ledgerAccountKind: null,
          ledgerAccountOrganizationId: null,
          ledgerAccountIsActive: null,
        }),
      );
      harness.repo.delete.mockResolvedValue(false);

      await expect(
        harness.service.clear(ctx, CATEGORY_ID),
      ).resolves.toBeUndefined();
      expect(harness.repo.delete).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        CATEGORY_ID,
      );
    });
  });
});

/**
 * Spécification unitaire de la couche applicative des comptes Ledger.
 *
 * Les repositories des plans et des comptes sont remplacés par des spies :
 * aucune requête SQL, transaction, fixture de base ou connexion externe n'est
 * ouverte. Les cas couvrent le mapping des lignes, la portée organisationnelle,
 * les états de plan plateforme, la hiérarchie des numéros, les transitions
 * interdites et la traduction des résultats absents/concurrents.
 *
 * Les détails des clauses SQL, de la RLS, des clés étrangères et des curseurs
 * sérialisés appartiennent à `ledger-accounts.repository.spec.ts`.
 *
 * Dépendances :
 *   - `LedgerAccountsService`;
 *   - `LedgerAccountsRepository` et `AccountPlansRepository`, tous deux mockés;
 *   - `RequestContext` synthétique sans guard HTTP réel.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Modèle de données introduit par la migration `0017_treasury_ledger`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateOrganizationLedgerAccountDto,
  CreatePlatformLedgerAccountDto,
  ListLedgerAccountsQuery,
  ListPlatformLedgerAccountsQuery,
  UpdateLedgerAccountDto,
} from './accounts.dto';
import { LedgerAccountsService } from './accounts.service';
import type {
  LedgerAccountsRow,
  OrganizationAccountPlanRow,
  PlatformLedgerAccountsRow,
} from './accounts.repository';

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORGANIZATION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PLAN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ACCOUNT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PARENT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const ctx = {
  userId: USER_ID,
  organizationId: ORGANIZATION_ID,
  organizationIds: [ORGANIZATION_ID],
  correlationId: 'corr-ledger-account',
} as RequestContext;

const organizationQuery: ListLedgerAccountsQuery = {
  limit: 25,
  isActive: 'true',
  q: 'Clients',
};

function makeRow(
  overrides: Partial<LedgerAccountsRow> = {},
): LedgerAccountsRow {
  return {
    id: ACCOUNT_ID,
    planId: PLAN_ID,
    organizationId: ORGANIZATION_ID,
    number: '411001',
    label: 'Clients locaux',
    accountClass: 4,
    kind: 'asset',
    parentId: PARENT_ID,
    parentNumber: '411',
    parentLabel: 'Clients',
    isPostable: true,
    isActive: true,
    ...overrides,
  };
}

function makePlatformRow(
  overrides: Partial<PlatformLedgerAccountsRow> = {},
): PlatformLedgerAccountsRow {
  return {
    ...makeRow({ organizationId: null }),
    planCode: 'syscohada',
    planName: 'SYSCOHADA révisé',
    planCountryCode: 'CM',
    planStatus: 'draft',
    ...overrides,
  };
}

function makePlan(
  overrides: Partial<OrganizationAccountPlanRow> = {},
): OrganizationAccountPlanRow {
  return {
    id: PLAN_ID,
    code: 'syscohada',
    version: '2017',
    name: 'SYSCOHADA révisé',
    countryCode: 'CM',
    ...overrides,
  };
}

function makeHarness() {
  const repo = {
    listForPlatform: vi.fn(),
    findGlobalById: vi.fn(),
    createForPlatform: vi.fn(),
    updateForPlatform: vi.fn(),
    deleteForPlatform: vi.fn(),
    listForOrganization: vi.fn(),
    findForOrganization: vi.fn(),
    createForOrganization: vi.fn(),
    updateOrganizationAccount: vi.fn(),
    disableOrganizationAccount: vi.fn(),
    getOrganizationAccountPlan: vi.fn(),
  };
  const plans = { findById: vi.fn() };
  return {
    service: new LedgerAccountsService(repo as never, plans as never),
    repo,
    plans,
  };
}

describe('LedgerAccountsService', () => {
  let harness: ReturnType<typeof makeHarness>;

  beforeEach(() => {
    vi.clearAllMocks();
    harness = makeHarness();
  });

  describe('consultation plateforme', () => {
    it('mappe les comptes globaux et préserve le curseur', async () => {
      const row = makePlatformRow();
      const query: ListPlatformLedgerAccountsQuery = {
        limit: 10,
        planId: PLAN_ID,
      };
      harness.repo.listForPlatform.mockResolvedValue({
        rows: [row],
        nextCursor: 'next-page',
      });

      await expect(
        harness.service.listForPlatform(ctx, query),
      ).resolves.toEqual({
        items: [
          expect.objectContaining({
            id: ACCOUNT_ID,
            organizationId: null,
            origin: 'system',
            planCode: 'syscohada',
            planName: 'SYSCOHADA révisé',
          }),
        ],
        nextCursor: 'next-page',
      });
      expect(harness.repo.listForPlatform).toHaveBeenCalledWith(ctx, query);
    });

    it('traduit un compte global absent en 404', async () => {
      harness.repo.findGlobalById.mockResolvedValue(null);

      await expect(
        harness.service.findForPlatform(ctx, ACCOUNT_ID),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'ledger_accounts.not_found' },
      });
    });
  });

  describe('mutations plateforme', () => {
    const rootInput: CreatePlatformLedgerAccountDto = {
      planId: PLAN_ID,
      number: '4',
      label: 'Tiers',
      kind: 'asset',
      parentId: null,
      isPostable: true,
    };

    it('crée une racine dans un plan brouillon', async () => {
      const row = makePlatformRow({ number: '4', parentId: null });
      harness.plans.findById.mockResolvedValue({
        id: PLAN_ID,
        status: 'draft',
      });
      harness.repo.createForPlatform.mockResolvedValue(row);
      harness.repo.findGlobalById.mockResolvedValue(makePlatformRow(row));

      await expect(
        harness.service.createForPlatform(ctx, rootInput),
      ).resolves.toMatchObject({
        id: ACCOUNT_ID,
        number: '4',
        origin: 'system',
      });
      expect(harness.repo.createForPlatform).toHaveBeenCalledWith(
        ctx,
        rootInput,
      );
    });

    it('refuse la création dans un plan validé avant insertion', async () => {
      harness.plans.findById.mockResolvedValue({
        id: PLAN_ID,
        status: 'validated',
      });

      await expect(
        harness.service.createForPlatform(ctx, rootInput),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'account_plans.draft_only' },
      });
      expect(harness.repo.createForPlatform).not.toHaveBeenCalled();
    });

    it('vérifie que le numéro d’un enfant prolonge son parent', async () => {
      const input: CreatePlatformLedgerAccountDto = {
        ...rootInput,
        number: '512',
        parentId: PARENT_ID,
      };
      harness.plans.findById.mockResolvedValue({
        id: PLAN_ID,
        status: 'draft',
      });
      harness.repo.findGlobalById.mockResolvedValue(
        makePlatformRow({ id: PARENT_ID, number: '411', isActive: true }),
      );

      await expect(
        harness.service.createForPlatform(ctx, input),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.invalid_child_number' },
      });
      expect(harness.repo.createForPlatform).not.toHaveBeenCalled();
    });

    it('refuse une racine dont le numéro ne représente pas une classe', async () => {
      harness.plans.findById.mockResolvedValue({
        id: PLAN_ID,
        status: 'draft',
      });

      await expect(
        harness.service.createForPlatform(ctx, {
          ...rootInput,
          number: '41',
        }),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.invalid_root_number' },
      });
      expect(harness.repo.createForPlatform).not.toHaveBeenCalled();
    });

    it('supprime uniquement après vérification du plan brouillon', async () => {
      harness.repo.findGlobalById.mockResolvedValue(makePlatformRow());
      harness.plans.findById.mockResolvedValue({
        id: PLAN_ID,
        status: 'draft',
      });
      harness.repo.deleteForPlatform.mockResolvedValue(true);

      await expect(
        harness.service.deleteForPlatform(ctx, ACCOUNT_ID),
      ).resolves.toBeUndefined();
      expect(harness.repo.deleteForPlatform).toHaveBeenCalledWith(
        ctx,
        ACCOUNT_ID,
      );
    });
  });

  describe('consultation organisationnelle', () => {
    it('refuse le contexte sans tenant avant toute requête', async () => {
      const contextWithoutOrganization = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;

      await expect(
        harness.service.listForOrganization(
          contextWithoutOrganization,
          organizationQuery,
        ),
      ).rejects.toMatchObject({ status: 500 });
      expect(harness.repo.listForOrganization).not.toHaveBeenCalled();
    });

    it('mappe plan, compte partagé et sous-compte dans une page unique', async () => {
      harness.repo.listForOrganization.mockResolvedValue({
        plan: makePlan(),
        rows: [
          makeRow({ id: PARENT_ID, organizationId: null, number: '411' }),
          makeRow(),
        ],
        nextCursor: 'next-page',
      });

      await expect(
        harness.service.listForOrganization(ctx, organizationQuery),
      ).resolves.toMatchObject({
        planId: PLAN_ID,
        planName: 'SYSCOHADA révisé',
        items: [
          { id: PARENT_ID, origin: 'system' },
          { id: ACCOUNT_ID, origin: 'custom' },
        ],
        nextCursor: 'next-page',
      });
      expect(harness.repo.listForOrganization).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        organizationQuery,
      );
    });

    it('signale un plan organisationnel non configuré', async () => {
      harness.repo.listForOrganization.mockResolvedValue({
        plan: null,
        rows: [],
        nextCursor: null,
      });

      await expect(
        harness.service.listForOrganization(ctx, organizationQuery),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'account_plans.organization_plan_required' },
      });
    });

    it('ne révèle pas un compte qui n’appartient pas au plan courant', async () => {
      harness.repo.findForOrganization.mockResolvedValue(null);

      await expect(
        harness.service.findForOrganization(ctx, ACCOUNT_ID),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'ledger_accounts.not_found' },
      });
      expect(harness.repo.findForOrganization).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        ACCOUNT_ID,
      );
    });
  });

  describe('mutations organisationnelles', () => {
    const createInput: CreateOrganizationLedgerAccountDto = {
      number: '411001',
      label: 'Clients locaux',
      kind: 'asset',
      parentId: PARENT_ID,
      isPostable: true,
    };

    it('crée un sous-compte quand le parent du plan est actif', async () => {
      harness.repo.getOrganizationAccountPlan.mockResolvedValue(makePlan());
      harness.repo.findForOrganization.mockResolvedValue(
        makeRow({ id: PARENT_ID, number: '411', isActive: true }),
      );
      harness.repo.createForOrganization.mockResolvedValue(makeRow());

      await expect(
        harness.service.createForOrganization(ctx, createInput),
      ).resolves.toMatchObject({
        id: ACCOUNT_ID,
        organizationId: ORGANIZATION_ID,
        number: '411001',
        origin: 'custom',
      });
      expect(harness.repo.createForOrganization).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        createInput,
      );
    });

    it('refuse un parent qui ne respecte pas le préfixe du numéro', async () => {
      harness.repo.getOrganizationAccountPlan.mockResolvedValue(makePlan());
      harness.repo.findForOrganization.mockResolvedValue(
        makeRow({ id: PARENT_ID, number: '411', isActive: true }),
      );

      await expect(
        harness.service.createForOrganization(ctx, {
          ...createInput,
          number: '512001',
        }),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.invalid_child_number' },
      });
      expect(harness.repo.createForOrganization).not.toHaveBeenCalled();
    });

    it('traduit une précondition SQL concurrente en conflit explicite', async () => {
      harness.repo.getOrganizationAccountPlan.mockResolvedValue(makePlan());
      harness.repo.findForOrganization.mockResolvedValue(
        makeRow({ id: PARENT_ID, number: '411', isActive: true }),
      );
      harness.repo.createForOrganization.mockResolvedValue(null);

      await expect(
        harness.service.createForOrganization(ctx, createInput),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.create_conflict' },
      });
    });

    it('distingue un compte système en lecture seule d’un compte utilisé', async () => {
      const input: UpdateLedgerAccountDto = { isActive: false };
      harness.repo.updateOrganizationAccount.mockResolvedValue(null);
      harness.repo.findForOrganization.mockResolvedValue(
        makeRow({ organizationId: null }),
      );

      await expect(
        harness.service.updateForOrganization(ctx, ACCOUNT_ID, input),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.system_read_only' },
      });

      harness.repo.findForOrganization.mockResolvedValue(makeRow());
      await expect(
        harness.service.updateForOrganization(ctx, ACCOUNT_ID, input),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.in_use' },
      });
    });

    it('mappe une mise à jour réussie sans exposer de détails SQL', async () => {
      const input: UpdateLedgerAccountDto = { label: 'Nouveau libellé' };
      harness.repo.updateOrganizationAccount.mockResolvedValue(
        makeRow({ label: input.label! }),
      );

      await expect(
        harness.service.updateForOrganization(ctx, ACCOUNT_ID, input),
      ).resolves.toMatchObject({ label: input.label });
      expect(harness.repo.updateOrganizationAccount).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        ACCOUNT_ID,
        input,
      );
    });

    it('distingue la désactivation répétée du conflit de dépendance', async () => {
      harness.repo.disableOrganizationAccount.mockResolvedValue(null);
      harness.repo.findForOrganization.mockResolvedValue(
        makeRow({ isActive: false }),
      );

      await expect(
        harness.service.disableForOrganization(ctx, ACCOUNT_ID),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.already_inactive' },
      });

      harness.repo.findForOrganization.mockResolvedValue(makeRow());
      await expect(
        harness.service.disableForOrganization(ctx, ACCOUNT_ID),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'ledger_accounts.in_use' },
      });
    });
  });
});

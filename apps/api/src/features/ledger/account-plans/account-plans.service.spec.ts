/**
 * Tests unitaires de la couche applicative des plans comptables.
 *
 * Les collaborateurs SQL, le use case de publication et le runner d'audit
 * sont remplacés par des mocks. Cette suite couvre le mapping HTTP, les
 * identités extraites du contexte, les transitions métier et les erreurs
 * attendues sans dépendance à PostgreSQL.
 */
import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateAccountPlanDto,
  ListAccountPlansQuery,
  ListSelectableAccountPlansQuery,
  UpdateAccountPlanDto,
} from './account-plans.dto';
import { AccountPlansService } from './account-plans.service';
import type {
  AccountPlansRow,
  OrganizationPlanSelectionResult,
} from './account-plans.repository';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_ID = '33333333-3333-4333-8333-333333333333';
const CORRELATION_ID = 'corr-account-plan';
const CREATED_AT = new Date('2025-02-03T04:05:06.000Z');
const VALIDATED_AT = new Date('2025-02-04T04:05:06.000Z');

const ctx = {
  userId: USER_ID,
  organizationId: ORGANIZATION_ID,
  organizationIds: [ORGANIZATION_ID],
  correlationId: CORRELATION_ID,
} as RequestContext;

const createInput: CreateAccountPlanDto = {
  code: 'ohada',
  version: '2017',
  name: 'Système comptable OHADA',
  countryCode: null,
  sourceReference: null,
  sourceUrl: null,
};

const updateInput: UpdateAccountPlanDto = {
  name: 'Système comptable OHADA révisé',
};

const listQuery: ListAccountPlansQuery = {
  limit: 20,
  cursor: 'opaque-cursor',
  status: 'draft',
  countryCode: 'CM',
  q: 'ohada',
};

function makeRow(overrides: Partial<AccountPlansRow> = {}): AccountPlansRow {
  return {
    id: PLAN_ID,
    code: 'ohada',
    version: '2017',
    name: 'Système comptable OHADA',
    countryCode: 'CM',
    status: 'draft',
    sourceReference: null,
    sourceUrl: null,
    validatedBy: null,
    validatedAt: null,
    createdBy: USER_ID,
    createdAt: CREATED_AT,
    ...overrides,
  };
}

function makeHarness() {
  const repo = {
    findById: vi.fn(),
    list: vi.fn(),
    listAvailableForOrganization: vi.fn(),
    listSelectableForCountry: vi.fn(),
    currentForOrganization: vi.fn(),
    selectAndBootstrapOrganization: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteDraft: vi.fn(),
  };
  const publishUseCase = { execute: vi.fn() };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(
      async (
        _context: unknown,
        callback: (client: { query: typeof auditQuery }) => Promise<unknown>,
      ) => callback({ query: auditQuery }),
    ),
  };
  const service = new AccountPlansService(
    repo as never,
    publishUseCase as never,
    runner as never,
  );
  return { repo, publishUseCase, auditQuery, runner, service };
}

describe('AccountPlansService', () => {
  let harness: ReturnType<typeof makeHarness>;

  beforeEach(() => {
    vi.clearAllMocks();
    harness = makeHarness();
  });

  describe('lecture et pagination', () => {
    it('mappe les dates SQL en chaînes ISO lors de la lecture par identifiant', async () => {
      const row = makeRow({ validatedAt: VALIDATED_AT, status: 'validated' });
      harness.repo.findById.mockResolvedValue(row);

      await expect(
        harness.service.findById(ctx, PLAN_ID),
      ).resolves.toMatchObject({
        id: PLAN_ID,
        validatedAt: VALIDATED_AT.toISOString(),
        createdAt: CREATED_AT.toISOString(),
      });
      expect(harness.repo.findById).toHaveBeenCalledWith(ctx, PLAN_ID);
    });

    it('retourne 404 quand le plan demandé est absent', async () => {
      harness.repo.findById.mockResolvedValue(null);

      await expect(
        harness.service.findById(ctx, PLAN_ID),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'account_plans.not_found' },
      });
    });

    it('mappe les plans plateforme et préserve le curseur de continuation', async () => {
      const row = makeRow();
      harness.repo.list.mockResolvedValue({
        rows: [row],
        nextCursor: 'next-page',
      });

      await expect(harness.service.list(ctx, listQuery)).resolves.toMatchObject(
        {
          items: [{ id: PLAN_ID, createdAt: CREATED_AT.toISOString() }],
          nextCursor: 'next-page',
        },
      );
      expect(harness.repo.list).toHaveBeenCalledWith(ctx, listQuery);
    });

    it('dérive l’organisation du contexte pour lister les plans compatibles', async () => {
      harness.repo.listAvailableForOrganization.mockResolvedValue({
        rows: [makeRow({ countryCode: null, status: 'validated' })],
        nextCursor: null,
      });

      await harness.service.listAvailableForOrganization(ctx, {
        limit: 50,
        q: 'ohada',
      });

      expect(harness.repo.listAvailableForOrganization).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        { limit: 50, q: 'ohada' },
      );
    });

    it('liste les plans validés du pays demandé sans exiger un contexte organisationnel', async () => {
      const query: ListSelectableAccountPlansQuery = {
        countryCode: 'CM',
        limit: 50,
        q: 'ohada',
      };
      const contextWithoutOrganization = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;
      harness.repo.listSelectableForCountry.mockResolvedValue({
        rows: [
          makeRow({
            status: 'validated',
            countryCode: null,
            validatedAt: VALIDATED_AT,
          }),
        ],
        nextCursor: null,
      });

      await expect(
        harness.service.listSelectableForCountry(
          contextWithoutOrganization,
          query,
        ),
      ).resolves.toMatchObject({
        items: [
          {
            id: PLAN_ID,
            status: 'validated',
            validatedAt: VALIDATED_AT.toISOString(),
          },
        ],
        nextCursor: null,
      });
      expect(harness.repo.listSelectableForCountry).toHaveBeenCalledWith(
        contextWithoutOrganization,
        query,
      );
    });

    it('refuse les opérations organisationnelles si le contexte ne contient pas d’organisation', async () => {
      const contextWithoutOrganization = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;

      await expect(
        harness.service.listAvailableForOrganization(
          contextWithoutOrganization,
          {
            limit: 50,
          },
        ),
      ).rejects.toMatchObject({ status: 500 });
      await expect(
        harness.service.currentForOrganization(contextWithoutOrganization),
      ).rejects.toMatchObject({ status: 500 });
      expect(harness.repo.listAvailableForOrganization).not.toHaveBeenCalled();
      expect(harness.repo.currentForOrganization).not.toHaveBeenCalled();
    });

    it('retourne null lorsqu’aucun plan courant n’est affecté', async () => {
      harness.repo.currentForOrganization.mockResolvedValue(null);

      await expect(
        harness.service.currentForOrganization(ctx),
      ).resolves.toEqual({
        accountPlan: null,
      });
      expect(harness.repo.currentForOrganization).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
      );
    });
  });

  describe('sélection et initialisation du plan', () => {
    it.each<OrganizationPlanSelectionResult['kind']>([
      'selected',
      'already-selected',
    ])('retourne le plan pour le résultat "%s"', async (kind) => {
      harness.repo.selectAndBootstrapOrganization.mockResolvedValue({
        kind,
        plan: makeRow({ status: 'validated', validatedAt: VALIDATED_AT }),
      });

      await expect(
        harness.service.selectPlanForOrganization(ctx, PLAN_ID),
      ).resolves.toMatchObject({
        accountPlan: {
          id: PLAN_ID,
          status: 'validated',
          validatedAt: VALIDATED_AT.toISOString(),
        },
      });
      expect(harness.repo.selectAndBootstrapOrganization).toHaveBeenCalledWith(
        ctx,
        ORGANIZATION_ID,
        PLAN_ID,
        USER_ID,
        CORRELATION_ID,
      );
    });

    it.each([
      ['not-found', 404, 'account_plans.not_found'],
      ['already-assigned', 409, 'account_plans.already_assigned'],
      ['not-selectable', 409, 'account_plans.not_selectable'],
    ] as const)(
      'traduit le résultat de sélection "%s" en erreur HTTP',
      async (kind, status, code) => {
        harness.repo.selectAndBootstrapOrganization.mockResolvedValue({ kind });

        await expect(
          harness.service.selectPlanForOrganization(ctx, PLAN_ID),
        ).rejects.toMatchObject({ status, response: { code } });
      },
    );

    it('exige un utilisateur authentifié avant de demander la sélection', async () => {
      const contextWithoutUser = {
        ...ctx,
        userId: null,
      } as unknown as RequestContext;

      await expect(
        harness.service.selectPlanForOrganization(contextWithoutUser, PLAN_ID),
      ).rejects.toMatchObject({ status: 500 });
      expect(
        harness.repo.selectAndBootstrapOrganization,
      ).not.toHaveBeenCalled();
    });
  });

  describe('mutations plateforme', () => {
    it('crée un brouillon, transmet son créateur et journalise l’action', async () => {
      harness.repo.create.mockResolvedValue(makeRow());

      await expect(
        harness.service.create(ctx, createInput),
      ).resolves.toMatchObject({
        id: PLAN_ID,
        createdAt: CREATED_AT.toISOString(),
      });
      expect(harness.repo.create).toHaveBeenCalledWith(
        ctx,
        USER_ID,
        createInput,
      );
      expect(harness.runner.run).toHaveBeenCalledWith(
        { userId: USER_ID, organizationIds: [ORGANIZATION_ID] },
        expect.any(Function),
      );
      expect(harness.auditQuery).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO audit_events'),
        [
          USER_ID,
          'ledger.account_plan_created',
          PLAN_ID,
          CORRELATION_ID,
          JSON.stringify({ code: 'ohada', version: '2017' }),
        ],
      );
    });

    it('refuse la création sans utilisateur avant tout accès au dépôt', async () => {
      const contextWithoutUser = {
        ...ctx,
        userId: null,
      } as unknown as RequestContext;

      await expect(
        harness.service.create(contextWithoutUser, createInput),
      ).rejects.toMatchObject({ status: 500 });
      expect(harness.repo.create).not.toHaveBeenCalled();
    });

    it('conserve le succès métier lorsque l’écriture d’audit échoue', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      harness.repo.create.mockResolvedValue(makeRow());
      harness.runner.run.mockRejectedValue(new Error('audit indisponible'));

      await expect(
        harness.service.create(ctx, createInput),
      ).resolves.toMatchObject({
        id: PLAN_ID,
      });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Audit ledger.account_plan_created ignoré'),
      );
      warn.mockRestore();
    });

    it('met à jour et audite les seuls champs fournis', async () => {
      harness.repo.update.mockResolvedValue(
        makeRow({ name: updateInput.name! }),
      );

      await expect(
        harness.service.update(ctx, PLAN_ID, updateInput),
      ).resolves.toMatchObject({ name: updateInput.name });
      expect(harness.repo.update).toHaveBeenCalledWith(
        ctx,
        PLAN_ID,
        updateInput,
      );
      expect(harness.auditQuery).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO audit_events'),
        [
          USER_ID,
          'ledger.account_plan_updated',
          PLAN_ID,
          CORRELATION_ID,
          JSON.stringify({ changedFields: ['name'] }),
        ],
      );
    });

    it('distingue un plan absent d’un plan existant non modifiable', async () => {
      harness.repo.update.mockResolvedValue(null);
      harness.repo.findById.mockResolvedValueOnce(null);
      await expect(
        harness.service.update(ctx, PLAN_ID, updateInput),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'account_plans.not_found' },
      });

      harness.repo.findById.mockResolvedValueOnce(
        makeRow({ status: 'validated' }),
      );
      await expect(
        harness.service.update(ctx, PLAN_ID, updateInput),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'account_plans.draft_only' },
      });
    });

    it('délègue la validation au use case de publication et mappe sa réponse', async () => {
      const published = makeRow({
        status: 'validated',
        validatedBy: USER_ID,
        validatedAt: VALIDATED_AT,
      });
      harness.publishUseCase.execute.mockResolvedValue(published);

      await expect(
        harness.service.validate(ctx, PLAN_ID),
      ).resolves.toMatchObject({
        status: 'validated',
        validatedBy: USER_ID,
        validatedAt: VALIDATED_AT.toISOString(),
      });
      expect(harness.publishUseCase.execute).toHaveBeenCalledWith(ctx, {
        id: PLAN_ID,
      });
    });

    it('supprime et audite un brouillon', async () => {
      harness.repo.deleteDraft.mockResolvedValue(true);

      await expect(
        harness.service.deleteDraft(ctx, PLAN_ID),
      ).resolves.toBeUndefined();
      expect(harness.repo.deleteDraft).toHaveBeenCalledWith(ctx, PLAN_ID);
      expect(harness.auditQuery).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO audit_events'),
        [USER_ID, 'ledger.account_plan_deleted', PLAN_ID, CORRELATION_ID, '{}'],
      );
    });

    it('refuse la suppression si le plan est absent ou n’est plus un brouillon', async () => {
      harness.repo.deleteDraft.mockResolvedValue(false);
      harness.repo.findById.mockResolvedValueOnce(null);
      await expect(
        harness.service.deleteDraft(ctx, PLAN_ID),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'account_plans.not_found' },
      });

      harness.repo.findById.mockResolvedValueOnce(
        makeRow({ status: 'retired' }),
      );
      await expect(
        harness.service.deleteDraft(ctx, PLAN_ID),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'account_plans.draft_only' },
      });
    });
  });
});

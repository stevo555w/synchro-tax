/**
 * Spécification du cas d'usage de validation indépendante d'un plan.
 *
 * Les tests couvrent les exigences de séparation créateur/validateur, les
 * métadonnées de source officielle, les transitions concurrentes, la
 * publication réussie et le caractère best-effort de l'audit secondaire.
 * Le repository est remplacé par des mocks; aucune base n'est sollicitée.
 *
 * Dépendances :
 *   - `PublishAccountPlanUseCase`;
 *   - `AccountPlansRepository` mocké;
 *   - `RequestContext` synthétique et `Logger` espionné dans le test d'audit.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 */
import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AccountPlansRow } from '../account-plans/account-plans.repository';
import { PublishAccountPlanUseCase } from './publish-account-plan.use-case';

const CREATOR_ID = '11111111-1111-4111-8111-111111111111';
const VALIDATOR_ID = '22222222-2222-4222-8222-222222222222';
const PLAN_ID = '33333333-3333-4333-8333-333333333333';

/**
 * Crée un contexte plateforme valide pour l'opérateur fourni.
 *
 * @param userId UUID du validateur; défaut : opérateur indépendant du créateur.
 * @returns Contexte compatible avec les dépendances du cas d'usage.
 */
function makeContext(userId = VALIDATOR_ID): RequestContext {
  return {
    userId,
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: null,
    sessionId: null,
    membershipId: null,
    correlationId: '44444444-4444-4444-8444-444444444444',
    rateLimitPolicy: null,
  };
}

/**
 * Construit un plan brouillon publiable et permet de surcharger son état.
 *
 * @param overrides Propriétés particulières au scénario testé.
 * @returns Projection complète conforme au repository.
 */
function makePlan(overrides: Partial<AccountPlansRow> = {}): AccountPlansRow {
  return {
    id: PLAN_ID,
    code: 'ohada',
    version: '2017',
    name: 'Système comptable OHADA',
    countryCode: 'CM',
    status: 'draft',
    sourceReference: 'Acte uniforme OHADA',
    sourceUrl: 'https://www.ohada.org/acte-uniforme/',
    validatedBy: null,
    validatedAt: null,
    createdBy: CREATOR_ID,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('PublishAccountPlanUseCase', () => {
  let repo: {
    findById: ReturnType<typeof vi.fn>;
    validate: ReturnType<typeof vi.fn>;
    auditValidation: ReturnType<typeof vi.fn>;
  };
  let useCase: PublishAccountPlanUseCase;

  beforeEach(() => {
    repo = {
      findById: vi.fn(),
      validate: vi.fn(),
      auditValidation: vi.fn().mockResolvedValue(undefined),
    };
    useCase = new PublishAccountPlanUseCase(repo as never);
  });

  it('refuse la validation par la personne qui a créé le plan', async () => {
    repo.findById.mockResolvedValue(makePlan());

    await expect(
      useCase.execute(makeContext(CREATOR_ID), { id: PLAN_ID }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'account_plans.creator_cannot_validate',
      }),
    });

    expect(repo.validate).not.toHaveBeenCalled();
    expect(repo.auditValidation).not.toHaveBeenCalled();
  });

  it('exige une source officielle avant validation', async () => {
    repo.findById.mockResolvedValue(makePlan({ sourceReference: null }));

    await expect(
      useCase.execute(makeContext(), { id: PLAN_ID }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'account_plans.source_reference_required',
      }),
    });
    expect(repo.validate).not.toHaveBeenCalled();
    expect(repo.auditValidation).not.toHaveBeenCalled();
  });

  it('exige un lien HTTPS officiel avant validation', async () => {
    repo.findById.mockResolvedValue(makePlan({ sourceUrl: null }));

    await expect(
      useCase.execute(makeContext(), { id: PLAN_ID }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'account_plans.source_url_required',
      }),
    });

    expect(repo.validate).not.toHaveBeenCalled();
    expect(repo.auditValidation).not.toHaveBeenCalled();
  });

  it('retourne 404 quand le plan n’existe pas', async () => {
    repo.findById.mockResolvedValue(null);

    await expect(
      useCase.execute(makeContext(), { id: PLAN_ID }),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'account_plans.not_found' },
    });
    expect(repo.validate).not.toHaveBeenCalled();
  });

  it('refuse la revalidation d’un plan qui n’est plus un brouillon', async () => {
    repo.findById.mockResolvedValue(makePlan({ status: 'validated' }));

    await expect(
      useCase.execute(makeContext(), { id: PLAN_ID }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'account_plans.invalid_transition' },
    });
    expect(repo.validate).not.toHaveBeenCalled();
  });

  it('valide le plan avec un autre utilisateur et trace l’action', async () => {
    const draft = makePlan();
    const validated = makePlan({
      status: 'validated',
      validatedBy: VALIDATOR_ID,
      validatedAt: new Date('2026-02-01T12:00:00.000Z'),
    });
    repo.findById.mockResolvedValue(draft);
    repo.validate.mockResolvedValue(validated);

    await expect(
      useCase.execute(makeContext(), { id: PLAN_ID }),
    ).resolves.toEqual(validated);

    expect(repo.findById).toHaveBeenCalledWith(
      expect.objectContaining({ userId: VALIDATOR_ID }),
      PLAN_ID,
    );
    expect(repo.validate).toHaveBeenCalledWith(
      expect.objectContaining({ userId: VALIDATOR_ID }),
      PLAN_ID,
      VALIDATOR_ID,
    );
    expect(repo.auditValidation).toHaveBeenCalledWith(
      expect.objectContaining({ userId: VALIDATOR_ID }),
      PLAN_ID,
      VALIDATOR_ID,
      expect.any(String),
    );
  });

  it('distingue un plan supprimé pendant la transition', async () => {
    repo.findById.mockResolvedValueOnce(makePlan()).mockResolvedValueOnce(null);
    repo.validate.mockResolvedValue(null);

    await expect(
      useCase.execute(makeContext(), { id: PLAN_ID }),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'account_plans.not_found' },
    });
  });

  it('conserve le succès de validation si l’audit secondaire échoue', async () => {
    const warning = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const validated = makePlan({
      status: 'validated',
      validatedBy: VALIDATOR_ID,
    });
    repo.findById.mockResolvedValue(makePlan());
    repo.validate.mockResolvedValue(validated);
    repo.auditValidation.mockRejectedValue(new Error('audit indisponible'));

    await expect(
      useCase.execute(makeContext(), { id: PLAN_ID }),
    ).resolves.toEqual(validated);
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('Audit ledger.account_plan_validated ignoré'),
    );
    warning.mockRestore();
  });
});

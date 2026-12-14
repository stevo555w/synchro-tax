/**
 * Spécification unitaire de `JournalsService`.
 *
 * Règles d'application couvertes :
 *   - extraction stricte du tenant courant et refus avant repository si le
 *     contexte de guard est incomplet;
 *   - mapping des lignes SQL et des pages en réponses HTTP;
 *   - obligation d'un plan comptable validé avant création, modification et
 *     suppression;
 *   - création et mise à jour réussies avec événement d'audit portant
 *     l'action, la ressource et les métadonnées attendues;
 *   - distinction entre journal inexistant (404) et type immuable après
 *     première écriture (409);
 *   - distinction entre journal inexistant et journal encore utilisé lors
 *     d'une suppression;
 *   - échec d'audit signalé au logger, sans annuler ni masquer la mutation
 *     primaire, conformément à la politique best-effort du service;
 *   - propagation des erreurs de repository sans fallback de succès.
 *
 * Collaborateurs :
 *   - `JournalsRepository`, remplacé par des `vi.fn()`;
 *   - `TenantContextRunner`, remplacé par un faux runner d'audit;
 *   - logger Nest espionné uniquement pour confirmer le signalement d'un
 *     échec d'audit best-effort.
 *
 * Ces tests n'exécutent pas de SQL, de guards, de pipes HTTP ou de contraintes
 * PostgreSQL. La validation Zod relève des contrats DTO; les requêtes et
 * filtres tenant-scoped sont testés au repository.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Migration liée au modèle : `0017_treasury_ledger`.
 */
import {
  ConflictException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContextRunner } from '../../../database/tenant-context';
import type { JournalsRepository, JournalsRow } from './journals.repository';
import { JournalsService } from './journals.service';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const journalId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const corrId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ctx = {
  organizationId,
  organizationIds: [organizationId],
  userId,
  correlationId: corrId,
} as RequestContext;

function journalRow(overrides: Partial<JournalsRow> = {}): JournalsRow {
  return {
    id: journalId,
    organizationId,
    code: 'OD',
    label: 'Opérations diverses',
    kind: 'general',
    isActive: true,
    ...overrides,
  };
}

function createService() {
  const repo = {
    list: vi.fn<JournalsRepository['list']>(),
    findById: vi.fn<JournalsRepository['findById']>(),
    hasValidatedPlan: vi.fn<JournalsRepository['hasValidatedPlan']>(),
    create: vi.fn<JournalsRepository['create']>(),
    update: vi.fn<JournalsRepository['update']>(),
    deleteIfUnused: vi.fn<JournalsRepository['deleteIfUnused']>(),
  };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(
      async (
        _ctx: unknown,
        callback: (queryContext: {
          query: typeof auditQuery;
        }) => Promise<unknown>,
      ) => callback({ query: auditQuery }),
    ),
  };
  return {
    service: new JournalsService(
      repo as unknown as JournalsRepository,
      runner as unknown as TenantContextRunner,
    ),
    repo,
    runner,
    auditQuery,
  };
}

describe('JournalsService', () => {
  it('mappe une page et transmet le tenant ainsi que les filtres', async () => {
    const { service, repo } = createService();
    const query = { limit: 25, isActive: 'false' as const };
    vi.mocked(repo.list).mockResolvedValue({
      rows: [journalRow({ isActive: false })],
      nextCursor: 'next',
    });

    await expect(service.list(ctx, query)).resolves.toEqual({
      items: [
        {
          id: journalId,
          organizationId,
          code: 'OD',
          label: 'Opérations diverses',
          kind: 'general',
          isActive: false,
        },
      ],
      nextCursor: 'next',
    });
    expect(repo.list).toHaveBeenCalledWith(ctx, organizationId, query);
  });

  it('refuse toute lecture si le contexte ne porte pas d’organisation', async () => {
    const { service, repo } = createService();

    await expect(
      service.findById({ ...ctx, organizationId: null }, journalId),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it('retourne le journal dans la portée du tenant courant', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.findById).mockResolvedValue(journalRow());

    await expect(service.findById(ctx, journalId)).resolves.toMatchObject({
      id: journalId,
      organizationId,
      kind: 'general',
    });
    expect(repo.findById).toHaveBeenCalledWith(ctx, organizationId, journalId);
  });

  it('traduit un journal absent ou hors organisation en 404', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.findById).mockResolvedValue(null);

    await expect(service.findById(ctx, journalId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('exige un plan validé avant la création', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(false);

    await expect(
      service.create(ctx, {
        code: 'OD',
        label: 'Opérations diverses',
        kind: 'general',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repo.hasValidatedPlan).toHaveBeenCalledWith(ctx, organizationId);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('crée le journal puis émet l’audit correspondant', async () => {
    const { service, repo, runner, auditQuery } = createService();
    const input = {
      code: 'OD',
      label: 'Opérations diverses',
      kind: 'general' as const,
    };
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(true);
    vi.mocked(repo.create).mockResolvedValue(journalRow());

    await expect(service.create(ctx, input)).resolves.toMatchObject({
      id: journalId,
      code: 'OD',
    });
    expect(repo.create).toHaveBeenCalledWith(ctx, organizationId, input);
    expect(runner.run).toHaveBeenCalledOnce();
    expect(auditQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO audit_events'),
      [
        userId,
        organizationId,
        'ledger.journal_created',
        journalId,
        corrId,
        JSON.stringify({ code: 'OD', kind: 'general' }),
      ],
    );
  });

  it('signale explicitement un INSERT sans ligne de retour', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(true);
    vi.mocked(repo.create).mockResolvedValue(null);

    await expect(
      service.create(ctx, {
        code: 'OD',
        label: 'Opérations diverses',
        kind: 'general',
      }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('ne fait pas échouer la création si l’audit best-effort échoue, mais le journalise', async () => {
    const { service, repo, auditQuery } = createService();
    const warning = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(true);
    vi.mocked(repo.create).mockResolvedValue(journalRow());
    auditQuery.mockRejectedValue(new Error('audit indisponible'));

    await expect(
      service.create(ctx, {
        code: 'OD',
        label: 'Opérations diverses',
        kind: 'general',
      }),
    ).resolves.toMatchObject({ id: journalId });
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('audit indisponible'),
    );
    warning.mockRestore();
  });

  it('met à jour et journalise uniquement les champs transmis', async () => {
    const { service, repo, auditQuery } = createService();
    const input = { label: 'Opérations diverses modifiées' };
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(true);
    vi.mocked(repo.update).mockResolvedValue(
      journalRow({ label: input.label }),
    );

    await expect(service.update(ctx, journalId, input)).resolves.toMatchObject({
      label: input.label,
    });
    expect(repo.update).toHaveBeenCalledWith(
      ctx,
      journalId,
      organizationId,
      input,
    );
    expect(auditQuery.mock.calls[0]?.[1]).toContain(
      JSON.stringify({ changedFields: ['label'] }),
    );
  });

  it('distingue l’absence d’un journal d’un type devenu immuable', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(true);
    vi.mocked(repo.update).mockResolvedValue(null);
    vi.mocked(repo.findById).mockResolvedValue(null);

    await expect(
      service.update(ctx, journalId, { kind: 'bank' }),
    ).rejects.toBeInstanceOf(NotFoundException);

    vi.mocked(repo.findById).mockResolvedValue(journalRow());
    await expect(
      service.update(ctx, journalId, { kind: 'bank' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('exige le plan avant toute modification', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(false);

    await expect(
      service.update(ctx, journalId, { label: 'Nouveau libellé' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('supprime un journal inutilisé puis tente son audit', async () => {
    const { service, repo, auditQuery } = createService();
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(true);
    vi.mocked(repo.deleteIfUnused).mockResolvedValue(true);

    await expect(service.delete(ctx, journalId)).resolves.toBeUndefined();
    expect(repo.deleteIfUnused).toHaveBeenCalledWith(
      ctx,
      journalId,
      organizationId,
    );
    expect(auditQuery.mock.calls[0]?.[1]).toContain('ledger.journal_deleted');
  });

  it('distingue un journal introuvable d’un journal encore référencé', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(true);
    vi.mocked(repo.deleteIfUnused).mockResolvedValue(false);
    vi.mocked(repo.findById).mockResolvedValue(null);

    await expect(service.delete(ctx, journalId)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    vi.mocked(repo.findById).mockResolvedValue(journalRow());
    await expect(service.delete(ctx, journalId)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('n’appelle pas la suppression sans plan validé', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.hasValidatedPlan).mockResolvedValue(false);

    await expect(service.delete(ctx, journalId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(repo.deleteIfUnused).not.toHaveBeenCalled();
  });

  it('propage les erreurs du repository sans les transformer en réponse réussie', async () => {
    const { service, repo } = createService();
    const failure = new Error('requête SQL échouée');
    vi.mocked(repo.list).mockRejectedValue(failure);

    await expect(service.list(ctx, { limit: 50 })).rejects.toBe(failure);
  });
});

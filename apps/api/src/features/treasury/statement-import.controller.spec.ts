/**
 * Spécification unitaire du contrat HTTP de `StatementImportController`.
 *
 * Scénarios couverts :
 * - préfixe du contrôleur et métadonnées de la route POST;
 * - permission d'écriture déclarée sur le handler;
 * - propagation du contexte, du DTO validé, de la corrélation et de la clé
 *   d'idempotence au use-case;
 * - refus d'une organisation active absente avant la délégation.
 *
 * Limites :
 * - le contrôleur est instancié directement, sans démarrer Nest ni exécuter
 *   les guards, pipes ou l'intercepteur d'idempotence;
 * - le use-case est simulé; parsing, persistance et erreurs du service externe
 *   sont couverts par leurs propres tests;
 * - aucun appel réseau ni accès SQL n'est effectué.
 *
 * Dépendances :
 * - `StatementImportController` pour les métadonnées et le handler;
 * - `ImportStatementUseCase` remplacé par une fonction espionnée;
 * - `RequestContext` et `ParseStatementImportDto` synthétiques;
 * - `TREASURY_PERMISSIONS` et `RequirePermission` pour le contrat d'accès.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Migration liée au modèle persisté : `0017_treasury_ledger`.
 */
import { ForbiddenException, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../common/decorators/require-permission.decorator';
import type { ParseStatementImportDto } from './statement-import.dto';
import { StatementImportController } from './statement-import.controller';
import { TREASURY_PERMISSIONS } from './treasury.permissions';
import type { ImportStatementUseCase } from './use-cases/import-statement.use-case';

/**
 * Contexte de requête simulant un acteur authentifié dans l'organisation
 * active; les guards réels ne sont pas exécutés par cette suite.
 */
const context: RequestContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
  permissions: new Set(['accounting.write']),
  user: null,
  sessionId: 'session-id',
  membershipId: 'membership-id',
  correlationId: 'correlation-id',
  rateLimitPolicy: null,
};

/**
 * Corps d'import représentatif, supposé déjà validé par le pipe Zod HTTP.
 *
 * Le test du contrôleur vérifie sa propagation et non la validation du base64,
 * du MIME ou de l'identifiant du compte.
 */
const request: ParseStatementImportDto = {
  financialAccountId: 'account-id',
  filename: 'statement.csv',
  mimeType: 'text/csv',
  contentBase64: 'YQ==',
};

describe('StatementImportController', () => {
  it('déclare le préfixe, la méthode, le chemin et la permission de la route', () => {
    expect(Reflect.getMetadata(PATH_METADATA, StatementImportController)).toBe(
      'treasury/imports',
    );
    const handler = Object.getOwnPropertyDescriptor(
      StatementImportController.prototype,
      'execute',
    )?.value;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('bank-statements');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PERMISSION_METADATA_KEY, handler)).toEqual([
      TREASURY_PERMISSIONS.WRITE,
    ]);
  });

  it('transmet au use-case le contexte et les données de la requête', async () => {
    const result = { batch: { id: 'batch-id' } };
    const importStatement = { execute: vi.fn().mockResolvedValue(result) };
    const controller = new StatementImportController(
      importStatement as unknown as ImportStatementUseCase,
    );

    await expect(
      controller.execute(context, 'idempotency-key', request),
    ).resolves.toBe(result);
    expect(importStatement.execute).toHaveBeenCalledWith(context, {
      request,
      correlationId: context.correlationId,
      idempotencyKey: 'idempotency-key',
    });
  });

  it('refuse l’import sans organisation active dans le contexte', () => {
    const importStatement = { execute: vi.fn() };
    const controller = new StatementImportController(
      importStatement as unknown as ImportStatementUseCase,
    );

    expect(() =>
      controller.execute(
        { ...context, organizationId: null, membershipId: null },
        'idempotency-key',
        request,
      ),
    ).toThrow(ForbiddenException);
    expect(importStatement.execute).not.toHaveBeenCalled();
  });
});

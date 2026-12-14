/**
 * Contrôleur HTTP de soumission des relevés bancaires à l'import.
 *
 * Route exposée (préfixe global `/v1` défini dans `main.ts`) :
 *
 * | Verbe | Route | Permission | Résultat |
 * | --- | --- | --- | --- |
 * | POST | `/v1/treasury/imports/bank-statements` | `accounting.write` | Analyse le relevé et crée un lot de propositions non appliquées. |
 *
 * Portée et sécurité :
 * - les guards vérifient la session, l'organisation active et les permissions;
 * - `requireTreasuryContext` refuse une organisation absente avant l'orchestration;
 * - le tenant et l'utilisateur proviennent du contexte authentifié, jamais du
 *   corps ou de l'URL;
 * - l'intercepteur global exige et applique `Idempotency-Key` aux mutations.
 *
 * Validation et documentation :
 * - `ParseStatementImportSchema` valide strictement le compte, le nom et le
 *   type de fichier, le contenu base64 et l'ordre de date facultatif;
 * - les DTO décorés documentent le corps et la réponse dans OpenAPI;
 * - le contrôleur ne parse pas le fichier et ne persiste aucune ligne lui-même.
 *
 * L'orchestration est déléguée à `ImportStatementUseCase`, qui vérifie le
 * compte, appelle `document-intelligence`, puis persiste le lot et ses
 * propositions. Aucun mouvement de trésorerie n'est créé par cette route.
 *
 * Dépendances : `ImportStatementUseCase`, `statement-import.dto.ts`,
 * `TREASURY_PERMISSIONS`, `CurrentContext`, `RequirePermission`,
 * `ZodValidationPipe` et les guards de session/organisation/permissions.
 * Ressources DB touchées indirectement : `financial_accounts`,
 * `import_batches`, `import_rows`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */

import { Body, Controller, Headers, Post, UseGuards } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OrganizationGuard } from '../../common/guards/organization.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { SessionGuard } from '../../common/guards/session.guard';
import { TREASURY_PERMISSIONS } from './treasury.permissions';
import { requireTreasuryContext } from './treasury.types';
import {
  ParseStatementImportBodyDto,
  ParseStatementImportResponseDto,
  ParseStatementImportSchema,
  type ParseStatementImportDto,
} from './statement-import.dto';
import { ImportStatementUseCase } from './use-cases/import-statement.use-case';

@ApiTags('treasury/imports')
@ApiCookieAuth('sessionCookie')
@Controller('treasury/imports')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class StatementImportController {
  /**
   * Construit le contrôleur de soumission de relevé.
   *
   * @param importStatement Use-case responsable de vérifier le compte,
   *   d'appeler le parseur externe et de créer le lot.
   */
  constructor(private readonly importStatement: ImportStatementUseCase) {}

  /**
   * Analyse un relevé et enregistre ses propositions sans créer de mouvements.
   *
   * La devise est déterminée par le compte Treasury; le fichier encodé est
   * transmis au parseur externe et n'est pas persisté. Les lignes reconnues
   * sont enregistrées dans un lot à revoir avant toute application.
   *
   * @param ctx Contexte de requête enrichi par les guards. L'organisation et
   *   l'acteur servent à borner l'accès et à attribuer l'audit de création.
   * @param idempotencyKey Clé stable issue de `Idempotency-Key`; elle est
   *   appliquée par l'intercepteur HTTP et propagée au parseur externe.
   * @param body DTO validé par `ParseStatementImportSchema`.
   * @returns Le lot créé à l'état `uploaded`, son format détecté, le nombre de
   *   propositions et les avertissements de parsing.
   * @throws BadRequestException si le corps ou l'en-tête d'idempotence est
   *   invalide, ou si la devise détectée ne correspond pas au compte.
   * @throws UnauthorizedException si la session n'est pas valide.
   * @throws ForbiddenException si l'organisation active ou la permission
   *   d'écriture est absente.
   * @throws NotFoundException si le compte financier n'appartient pas au tenant.
   * @throws ConflictException si le compte est clôturé ou si une clé
   *   idempotente est réutilisée avec un corps différent.
   * @throws BadGatewayException si le parseur refuse la demande ou retourne
   *   une réponse incompatible avec son contrat.
   * @throws ServiceUnavailableException si le parseur est inaccessible ou
   *   répond avec une erreur temporaire.
   */
  @Post('bank-statements')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé stable de déduplication du parsing et de la création du lot.',
  })
  @ApiOperation({
    summary: 'Analyse un relevé bancaire et crée des propositions à vérifier',
    description:
      'Transmet le fichier au parseur, puis crée un lot de propositions à examiner. Aucun mouvement n’est comptabilisé avant l’application explicite du lot.',
  })
  @ApiBody({ type: ParseStatementImportBodyDto })
  @ApiResponse({
    status: 201,
    type: ParseStatementImportResponseDto,
    description: 'Lot uploadé et propositions prêtes à être vérifiées.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Corps ou clé Idempotency-Key invalide, ou devise incompatible avec le compte',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Compte de trésorerie introuvable' })
  @ApiResponse({
    status: 409,
    description:
      'Compte clôturé ou clé Idempotency-Key réutilisée avec un contenu différent',
  })
  @ApiResponse({
    status: 502,
    description:
      'Le parseur refuse la demande ou retourne une réponse incompatible avec son contrat',
  })
  @ApiResponse({
    status: 503,
    description: 'Service document-intelligence indisponible',
  })
  execute(
    @CurrentContext() ctx: RequestContext,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body(new ZodValidationPipe(ParseStatementImportSchema))
    body: ParseStatementImportDto,
  ): Promise<ParseStatementImportResponseDto> {
    requireTreasuryContext(ctx);
    return this.importStatement.execute(ctx, {
      request: body,
      correlationId: ctx.correlationId,
      idempotencyKey,
    });
  }
}

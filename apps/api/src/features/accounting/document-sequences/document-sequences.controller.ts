/**
 * Rôle : Contrôleur HTTP des séquences de numérotation — sous
 * `/v1/accounting/document-sequences`. Le préfixe `v1` est posé par
 * `main.ts`.
 *
 * ⚠️ **Un SEUL endpoint exposé** : `GET /peek`. Aucun POST/PATCH/DELETE.
 *    L'incrément (`nextValue`) est **strictement internal** (appelé
 *    par les use-cases, jamais par une route HTTP).
 *
 * ⚠️ **Route org-scoped sans `:organizationId` dans le path** — le
 *    contexte org est posé par `SessionGuard` (depuis
 *    `user_sessions.organization_id`).
 *
 * ⚠️ **`GET /peek` = prévisualisation, PAS de garantie** — la valeur
 *    retournée est le prochain numéro qui SERA alloué si `nextValue()`
 *    est appelé maintenant. Entre deux appels, un autre utilisateur
 *    peut consommer le numéro. Le client NE DOIT PAS persister cette
 *    valeur. Documenté dans la JSDoc du DTO `DocumentSequencePeekResponse`.
 *
 * ⚠️ **Pourquoi `@Get('peek')` et pas `@Get()` ?** — un `GET /` (root
 *    du controller) serait ambigu (le controller s'appelle
 *    `document-sequences` — un GET racine devrait logiquement lister
 *    les séquences, pas faire un peek). La sous-route `/peek` est
 *    explicite et laisse la place à un futur `GET /` liste. Le DTO
 *    (`PeekSequenceQuerySchema`) documente déjà le path
 *    `/v1/accounting/document-sequences/peek`.
 *
 * ⚠️ **`nextValue()` NON exposée** — l'incrément est strictement
 *    internal. Exposer un `POST /next` (ou similaire) créerait des
 *    numéros orphelins (alloués mais jamais utilisés par une
 *    écriture/facture) et casserait la garantie « jamais de trou »
 *    (chaque numéro consommé est immédiatement utilisé par le
 *    use-case qui l'a demandé — dans la même transaction ou une
 *    transaction adjacente). Les use-cases (`RecordEntryUseCase`,
 *    `CorrectEntryUseCase`, futurs `CreateInvoiceUseCase`) appellent
 *    `DocumentSequencesRepository.nextValue()` **directement**.
 *
 * ⚠️ **Permission `accounting.read`** — pas de `accounting.write`
 *    nécessaire. `peek` est une lecture pure (SELECT sans UPDATE).
 *
 * ⚠️ **Aucune route statique / dynamique multiple** — pas de
 *    `:id`, pas de `:key` en path. Les paramètres `key` et `year`
 *    passent en query string (`?key=entry_number&year=2026`).
 *    Ordre des routes sans impact.
 *
 * ⚠️ **OpenAPI exhaustif** — `@ApiQuery` inline pour les 2 paramètres
 *    (key, year), `@ApiResponse` par code HTTP (200/400/401/403/500),
 *    `@ApiCookieAuth('sessionCookie')` au niveau classe. La
 *    génération de types (openapi-typescript) préserve ces
 *    descriptions comme JSDoc côté frontend.
 *
 * Dépend de :
 *   - `./document-sequences.service.ts`
 *   - `./document-sequences.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../accounting.permissions.ts` (`ACCOUNTING_PERMISSIONS`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `document_sequences` (SELECT via service → repo).
 *
 * Migrations d'origine :
 *   - `0001_foundations`
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ACCOUNTING_PERMISSIONS } from '../accounting.permissions';
import {
  DocumentSequencePeekResponse,
  PeekSequenceQuerySchema,
  type PeekSequenceQuery,
} from './document-sequences.dto';
import { DocumentSequencesService } from './document-sequences.service';

/**
 * Contrôleur HTTP des séquences de numérotation.
 *
 * Routes (une seule) :
 *   - GET /v1/accounting/document-sequences/peek — prochain numéro prévu
 *
 * ⚠️ **Aucune route de mutation** — `nextValue()` reste internal
 *    (use-cases).
 */
@ApiTags('accounting/document-sequences')
@ApiCookieAuth('sessionCookie')
@Controller('accounting/document-sequences')
export class DocumentSequencesController {
  constructor(private readonly svc: DocumentSequencesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/document-sequences/peek — prochain numéro prévu
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Prévisualise le **prochain numéro qui SERA alloué** par
   * `nextValue()` pour le triplet `(org, key, year)` de la query.
   *
   * ⚠️ **Prévisualisation, PAS de garantie** — entre deux appels, un
   *    autre utilisateur peut consommer le numéro. Ne pas persister.
   *
   * ⚠️ **`"1"` pour la première allocation** — aucune ligne
   *    `document_sequences` pour ce triplet → le prochain
   *    `nextValue()` créera la ligne avec `last_value = 1`.
   *
   * ⚠️ **`N → N+1` (BigInt)** — si `last_value = "42"`, retourne
   *    `"43"`. Précision préservée au-delà de 2^53.
   *
   * ⚠️ **Aucun 404 possible** — une clé inexistante retourne `"1"`
   *    (prévisualisation optimiste).
   *
   * @throws UnauthorizedException (401) si pas de session
   * @throws ForbiddenException (403) si `accounting.read` absent
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug de câblage)
   */
  @Get('peek')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Prévisualiser le prochain numéro d’une séquence',
    description:
      'Retourne le prochain numéro qui SERA alloué par `nextValue()` ' +
      'pour ce triplet `(org, key, year)`. `"1"` pour la première ' +
      'allocation, `"N+1"` sinon (BigInt préservé). **Prévisualisation** ' +
      '— pas d’engagement : entre deux appels, un autre utilisateur peut ' +
      'consommer le numéro. Ne pas persister.',
  })
  @ApiQuery({
    name: 'key',
    type: String,
    required: true,
    pattern: '^[a-z_]+$',
    maxLength: 40,
    example: 'entry_number',
    description:
      'Clé de séquence (`snake_case` minuscule). Exemples : ' +
      '`entry_number`, `invoice`, `quote`, `credit_note`, ' +
      '`declaration`, `payment_receipt`, `import_batch`.',
  })
  @ApiQuery({
    name: 'year',
    type: Number,
    required: true,
    minimum: 2000,
    maximum: 9999,
    example: 2026,
    description:
      'Année de la séquence (2000–9999). Chaque année démarre un ' +
      'compteur indépendant (TRX-2026-0042 vs TRX-2027-0001).',
  })
  @ApiResponse({ status: 200, type: DocumentSequencePeekResponse })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  @ApiResponse({
    status: 500,
    description:
      'Bug de câblage (`SessionGuard` manquant — `ctx.organizationId` nul)',
  })
  async peek(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(PeekSequenceQuerySchema))
    query: PeekSequenceQuery,
  ): Promise<DocumentSequencePeekResponse> {
    return this.svc.peek(ctx, query);
  }
}

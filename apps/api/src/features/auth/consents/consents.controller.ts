/**
 * Rôle : Contrôleur self-service `/v1/me/consents` — gestion par
 * l’utilisateur de ses propres consentements (CGU, RGPD).
 *
 * ⚠️ Ce contrôleur n’expose **AUCUN** endpoint `DELETE` ni `PATCH` :
 * la table `user_consents` est append-only (trigger
 * `user_consents_append_only`). Le retrait RGPD passe par
 * `POST /v1/platform/users/:id/anonymize` (UsersController).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/consents/consents.service.ts`
 *   - `apps/api/src/features/auth/consents/consents.dto.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *   - `apps/api/src/common/guards/session.guard.ts` (global, via APP_GUARD)
 *
 * Ressources DB touchées : `user_consents` (via le service).
 *
 * À implémenter :
 *   - `GET  /` → liste agrégée (1 item par type + historique + statut)
 *   - `POST /` → enregistrement idempotent
 *
 * À respecter :
 *   - **Aucun `@Public()`** — toutes les routes exigent une session.
 *   - Pas de `OrganizationGuard` ni `PermissionsGuard` : self-service.
 *   - `ctx.userId` toujours non-null (garanti par SessionGuard).
 *   - `POST /` retourne **201** pour une nouvelle acceptation, **200**
 *     pour une acceptation déjà enregistrée (idempotence). Géré
 *     dynamiquement via `@Res({ passthrough: true })`.
 *   - OpenAPI : `@ApiCookieAuth('sessionCookie')`, `@ApiOperation`,
 *     `@ApiResponse`, `@ApiBody`.
 *
 * Migration d’origine : 0002_identity
 */

import { Body, Controller, Get, HttpStatus, Post, Res } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  ListConsentsResponseDto,
  RecordConsentRequest,
  RecordConsentResponseDto,
  RecordConsentSchema,
  type RecordConsentDto,
} from './consents.dto';
import { UserConsentsService } from './consents.service';

@ApiTags('me/consents')
@ApiCookieAuth('sessionCookie')
@Controller('me/consents')
export class UserConsentsController {
  constructor(private readonly consents: UserConsentsService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LISTE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les consentements de l’utilisateur courant, agrégés par type.
   *
   * Retourne un item par type connu (`terms_of_use`,
   * `personal_data_processing`), même si l’utilisateur n’a jamais
   * accepté (status `never_accepted`).
   *
   * Chaque item contient :
   *   - `currentVersion` : version attendue par l’application
   *   - `latestAcceptedVersion` : dernière version acceptée (nullable)
   *   - `status` : `up_to_date` | `pending_renewal` | `never_accepted`
   *   - `history` : toutes les acceptations (audit trail user-facing)
   */
  @Get()
  @ApiOperation({
    summary: 'Liste des consentements (CGU, RGPD)',
    description:
      'Retourne un item par type de consentement avec la version ' +
      'attendue, la dernière version acceptée, le statut calculé et ' +
      'l’historique complet des acceptations.',
  })
  @ApiResponse({ status: 200, type: ListConsentsResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
  ): Promise<ListConsentsResponseDto> {
    const items = await this.consents.listConsents(ctx, ctx.userId!);
    return { items };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENREGISTREMENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enregistre l’acceptation d’une version précise.
   *
   * **Idempotent** :
   *   - 1ʳᵉ fois → `201 Created`, `idempotent: false`
   *   - re-poster la même paire → `200 OK`, `idempotent: true`
   *
   * Aucune erreur 409 : l’utilisateur peut re-cliquer sur « J’accepte »
   * sans conséquence (double-clic, refresh, réseau instable).
   */
  @Post()
  @ApiOperation({
    summary: 'Enregistrer une acceptation',
    description:
      'Enregistre l’acceptation d’une version précise d’un document ' +
      'contractuel. Idempotent : re-poster la même paire retourne ' +
      'l’acceptation existante (`200 OK` avec `idempotent: true`).',
  })
  @ApiBody({ type: RecordConsentRequest })
  @ApiResponse({
    status: 201,
    type: RecordConsentResponseDto,
    description: 'Nouvelle acceptation créée.',
  })
  @ApiResponse({
    status: 200,
    type: RecordConsentResponseDto,
    description: 'Acceptation déjà enregistrée (`idempotent: true`).',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async record(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(RecordConsentSchema)) body: RecordConsentDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RecordConsentResponseDto> {
    const result = await this.consents.recordConsent(ctx, ctx.userId!, body);
    res.status(result.idempotent ? HttpStatus.OK : HttpStatus.CREATED);
    return result;
  }
}

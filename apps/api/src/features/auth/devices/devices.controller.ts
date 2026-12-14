/**
 * Rôle : Contrôleur self-service `/v1/me/devices` — gestion par
 * l’utilisateur de ses propres appareils.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/devices/devices.service.ts`
 *   - `apps/api/src/features/auth/devices/devices.dto.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *   - `apps/api/src/common/guards/session.guard.ts` (global, via APP_GUARD)
 *
 * Ressources DB touchées : `devices`, `user_sessions` (via service).
 *
 * À implémenter :
 *   - `GET    /`              → liste enrichie (isCurrent, activeSessionsCount)
 *   - `POST   /`              → enregistrement (limite DEVICE_LIMIT_PER_USER)
 *   - `PATCH  /:id`           → mise à jour config (NE bump PAS last_seen_at)
 *   - `POST   /:id/heartbeat` → heartbeat (bump last_seen_at)
 *   - `DELETE /:id`           → révocation + cascade sessions
 *   - `DELETE /`              → bulk « tout sauf courant »
 *
 * À respecter :
 *   - **Aucun `@Public()`** — toutes les routes exigent une session.
 *   - Pas de `OrganizationGuard` ni `PermissionsGuard` : self-service.
 *   - `ctx.userId` toujours non-null (garanti par SessionGuard).
 *   - **`pushTokenReference` jamais renvoyé** — DTO expose `pushEnabled`.
 *   - **`platform` immuable** — non exposé dans le body PATCH.
 *   - **`DELETE /` (bulk)** exige que la session courante ait un
 *     `device_id` associé (400 sinon — cf. service).
 *   - OpenAPI : `@ApiCookieAuth('sessionCookie')`, `@ApiOperation`,
 *     `@ApiResponse`, `@ApiParam`, `@ApiBody`.
 *
 * Migration d’origine : 0002_identity, 0019_channels_security
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  DeviceResponseDto,
  HeartbeatDeviceRequest,
  HeartbeatDeviceSchema,
  ListDevicesQuerySchema,
  RegisterDeviceRequest,
  RegisterDeviceSchema,
  RevokeAllExceptCurrentRequest,
  RevokeAllExceptCurrentSchema,
  RevokeAllResponseDto,
  RevokeDeviceRequest,
  RevokeDeviceSchema,
  UpdateDeviceRequest,
  UpdateDeviceSchema,
  type HeartbeatDeviceDto,
  type ListDevicesQuery,
  type RegisterDeviceDto,
  type RevokeAllExceptCurrentDto,
  type RevokeDeviceDto,
  type UpdateDeviceDto,
  ListDevicesQueryDto,
} from './devices.dto';
import { DevicesService } from './devices.service';

@ApiTags('me/devices')
@ApiCookieAuth('sessionCookie')
@Controller('me/devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LISTE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les appareils de l’utilisateur courant, enrichis.
   *
   * Chaque device inclut `isCurrent`, `activeSessionsCount`, `ageInDays`,
   * `pushEnabled` (jamais la référence push elle-même) et le User-Agent de
   * la session la plus récemment active associée, à titre indicatif.
   */
  @Get()
  @ApiOperation({
    summary: 'Liste des appareils',
    description:
      'Retourne les appareils de l’utilisateur (actifs par défaut, ou ' +
      'tous avec `includeRevoked=true`, filtrés par `platform` si ' +
      'fourni). Chaque device est enrichi : `isCurrent` (session ' +
      'courante), `activeSessionsCount`, `ageInDays`, `pushEnabled` et le ' +
      'User-Agent de sa session la plus récente, fourni à titre indicatif.',
  })
  @ApiQuery({ type: ListDevicesQueryDto })
  @ApiResponse({
    status: 200,
    type: DeviceResponseDto,
    isArray: true,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListDevicesQuerySchema))
    query: ListDevicesQuery,
  ): Promise<DeviceResponseDto[]> {
    return this.devices.listForUser(ctx, ctx.userId!, query, ctx.sessionId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENREGISTREMENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enregistre un nouvel appareil.
   *
   * Refuse avec 409 `auth.device_limit_reached` si l’utilisateur a déjà
   * `DEVICE_LIMIT_PER_USER` appareils actifs. `platform` est immuable.
   */
  @Post()
  @ApiOperation({
    summary: 'Enregistrer un appareil',
    description:
      'Crée un nouvel appareil (limite `DEVICE_LIMIT_PER_USER`). ' +
      '`platform` est immuable. Le `pushTokenReference` est une ' +
      'référence opaque (vault key) — jamais renvoyé par l’API.',
  })
  @ApiBody({ type: RegisterDeviceRequest })
  @ApiResponse({ status: 201, type: DeviceResponseDto })
  @ApiResponse({ status: 400, description: 'Payload invalide' })
  @ApiResponse({
    status: 409,
    description: 'Limite DEVICE_LIMIT_PER_USER atteinte',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async register(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(RegisterDeviceSchema))
    body: RegisterDeviceDto,
  ): Promise<DeviceResponseDto> {
    return this.devices.register(ctx, ctx.userId!, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MISE À JOUR (config — ne bump PAS last_seen_at)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement un appareil (label, appVersion, pushTokenReference).
   *
   * ⚠️ **NE bump PAS `last_seen_at`** — utiliser `POST /:id/heartbeat`
   *    pour signaler une activité.
   */
  @Patch(':id')
  @ApiOperation({
    summary: 'Mise à jour partielle (config)',
    description:
      'Met à jour `label`, `appVersion` ou `pushTokenReference`. ' +
      '`null` efface le champ. **NE bump PAS** `last_seen_at` — ' +
      'utiliser `POST /:id/heartbeat` pour l’activité.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateDeviceRequest })
  @ApiResponse({ status: 200, type: DeviceResponseDto })
  @ApiResponse({ status: 404, description: 'Appareil introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateDeviceSchema))
    body: UpdateDeviceDto,
  ): Promise<DeviceResponseDto> {
    return this.devices.update(ctx, ctx.userId!, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HEARTBEAT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Heartbeat — met à jour `last_seen_at` (throttlé 1 min) et
   * `app_version` si fourni.
   */
  @Post(':id/heartbeat')
  @ApiOperation({
    summary: 'Heartbeat',
    description:
      'Met à jour `last_seen_at` (throttlé à 1 min) et `app_version` ' +
      'si fourni. Retourne l’état actualisé du device.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: HeartbeatDeviceRequest, required: false })
  @ApiResponse({ status: 200, type: DeviceResponseDto })
  @ApiResponse({ status: 404, description: 'Appareil introuvable' })
  async heartbeat(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(HeartbeatDeviceSchema))
    body: HeartbeatDeviceDto,
  ): Promise<DeviceResponseDto> {
    return this.devices.heartbeat(ctx, ctx.userId!, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RÉVOCATION CIBLÉE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque un appareil.
   *
   * Cascade atomique sur ses sessions actives
   * (`revocation_reason='device_revoked'`). Utile après perte/vol.
   */
  @Delete(':id')
  @ApiOperation({
    summary: 'Révoquer un appareil',
    description:
      'Révoque l’appareil ET ses sessions actives (cascade atomique). ' +
      'Utile après perte ou vol.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RevokeDeviceRequest, required: false })
  @ApiResponse({ status: 200, type: DeviceResponseDto })
  @ApiResponse({ status: 404, description: 'Appareil introuvable' })
  async revoke(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(RevokeDeviceSchema))
    body: RevokeDeviceDto,
  ): Promise<DeviceResponseDto> {
    return this.devices.revoke(ctx, ctx.userId!, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RÉVOCATION BULK
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque tous les appareils **sauf celui de la session courante**.
   *
   * Requiert que la session courante ait un `device_id` associé
   * (400 `auth.device_current_unknown` sinon — impossible de deviner
   * quoi exclure).
   */
  @Delete()
  @ApiOperation({
    summary: 'Révoquer tous les autres appareils',
    description:
      'Révoque tous les devices sauf celui de la session courante, ' +
      'avec cascade sur les sessions. Requiert que la session courante ' +
      'ait un device associé.',
  })
  @ApiBody({ type: RevokeAllExceptCurrentRequest, required: false })
  @ApiResponse({ status: 200, type: RevokeAllResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Appareil courant inconnu (session sans device_id)',
  })
  async revokeAllExceptCurrent(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(RevokeAllExceptCurrentSchema))
    body: RevokeAllExceptCurrentDto,
  ): Promise<RevokeAllResponseDto> {
    return this.devices.revokeAllExceptCurrent(
      ctx,
      ctx.userId!,
      ctx.sessionId,
      body,
    );
  }
}

/**
 * Rôle : callback interne du scanner documentaire FastAPI, séparé des routes
 * utilisateur et protégé par HMAC-SHA256 partagé.
 *
 * Route exposée :
 *
 * | Verbe | Route | Permission | Résultat |
 * |---|---|---|---|
 * | POST | `/v1/documents/:documentId/scan-result` | Signature HMAC interne | Résultat antivirus appliqué/idempotent |
 *
 * La requête est vérifiée sur les octets bruts (`rawBody: true` dans
 * `main.ts`) et son horodatage est borné à 300 secondes. Le callback public
 * au sens des guards Nest ne l'est donc pas au sens sécurité : une signature
 * de service valide est obligatoire avant tout accès SQL.
 *
 * Dépend de :
 *   - `ScanResultUseCase`;
 *   - `fastapi.hmacSecret` (`SERVICE_HMAC_SECRET`);
 *   - `internal-service-signature.ts`;
 *   - `ZodValidationPipe`, `@Public()` et `RequestContext` middleware.
 *
 * Ressources DB touchées indirectement : `documents`.
 * Triggers/contraintes : `documents_guard`, `documents_scanned_has_date`.
 *
 * @module features/documents/internal.controller
 */

import {
  Body,
  Controller,
  Headers,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { RawBodyRequest } from '@nestjs/common';
import { z } from 'zod';

import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AppConfiguration } from '../../config/configuration';
import { ScanResultUseCase } from './use-cases/scan-result.use-case';
import { verifyInternalServiceSignature } from './services/internal-service-signature';

/** Contrat strict du callback de scan, lié au document indiqué dans l'URL. */
export const ScanResultCallbackSchema = z
  .object({
    organizationId: z.string().uuid(),
    documentId: z.string().uuid(),
    status: z.enum(['clean', 'infected', 'failed']),
    scannedAt: z.iso.datetime().transform((value) => new Date(value)),
  })
  .strict();

/** Corps du callback après validation Zod. */
export type ScanResultCallback = z.infer<typeof ScanResultCallbackSchema>;

/**
 * Contrôleur réservé au service interne de traitement documentaire.
 */
@ApiTags('documents/internal')
@Controller('documents')
export class InternalDocumentsController {
  private readonly logger = new Logger(InternalDocumentsController.name);
  private readonly hmacSecret: string;

  /**
   * Capture le secret HMAC validé dans la configuration de l'API.
   *
   * @param config Configuration FastAPI/HMAC.
   * @param scanResult Cas d'usage qui écrit le résultat final.
   */
  constructor(
    config: ConfigService<AppConfiguration, true>,
    private readonly scanResult: ScanResultUseCase,
  ) {
    this.hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
    if (this.hmacSecret.length < 32) {
      throw new Error(
        '[documents.internal] SERVICE_HMAC_SECRET doit contenir au moins 32 caractères.',
      );
    }
  }

  /**
   * Vérifie la signature de service puis applique le résultat antivirus.
   *
   * @param documentId UUID du document tiré de la route.
   * @param body Callback strictement validé.
   * @param req Requête Express avec les octets exacts utilisés pour HMAC.
   * @param timestamp Horodatage Unix fourni par le service.
   * @param signature Signature HMAC hexadécimale fournie par le service.
   * @returns État antivirus terminal.
   * @throws UnauthorizedException si la signature est absente, expirée ou
   *   invalide, ou si le corps brut n'est pas disponible.
   */
  @Post(':documentId/scan-result')
  @Public()
  @ApiOperation({
    summary: 'Recevoir un résultat de scan antivirus signé',
    description:
      'Route interservice. Le corps brut est vérifié par HMAC-SHA256 avant d’appliquer le résultat.',
  })
  @ApiHeader({ name: 'X-Service-Timestamp', required: true })
  @ApiHeader({ name: 'X-Signature', required: true })
  @ApiHeader({ name: 'X-Correlation-Id', required: false })
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Résultat antivirus appliqué.' })
  @ApiResponse({ status: 401, description: 'Signature interne invalide.' })
  @ApiResponse({ status: 404, description: 'Document absent ou supprimé.' })
  @ApiResponse({ status: 409, description: 'Résultat contradictoire.' })
  async receiveScanResult(
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-service-timestamp') timestamp: string | undefined,
    @Headers('x-signature') signature: string | undefined,
    @Body(new ZodValidationPipe(ScanResultCallbackSchema))
    body: ScanResultCallback,
  ) {
    const rawBody = req.rawBody;
    const pathname = req.originalUrl.split('?')[0] ?? '';
    const valid = verifyInternalServiceSignature({
      secret: this.hmacSecret,
      timestamp,
      pathname,
      rawBody,
      signature,
    });
    if (!valid) {
      const correlationHeader = req.headers['x-correlation-id'];
      const correlationId = Array.isArray(correlationHeader)
        ? correlationHeader[0]
        : correlationHeader;
      this.logger.warn(
        `Callback de scan rejeté (document=${documentId}, correlation=${correlationId ?? 'missing'}).`,
      );
      throw new UnauthorizedException(
        'Signature du service de traitement invalide ou expirée.',
      );
    }
    if (body.documentId !== documentId) {
      throw new UnauthorizedException(
        'Le document signé ne correspond pas à la route.',
      );
    }

    return this.scanResult.execute({
      organizationId: body.organizationId,
      documentId,
      status: body.status,
      scannedAt: body.scannedAt,
    });
  }
}

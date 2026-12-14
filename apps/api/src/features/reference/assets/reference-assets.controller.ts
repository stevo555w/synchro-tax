/**
 * @module features/reference/reference-assets.controller
 *
 * @description Endpoints multipart de gestion des images de référentiels.
 * Les routes sont protégées par le rôle plateforme et la permission
 * `platform.manage_references`; les noms de buckets et les clés Storage
 * restent exclusivement côté serveur.
 *
 * @depends `ReferenceAssetsService`, `PlatformRoleGuard`,
 * `CurrentContext`, `RequirePermission` et Multer.
 * @touches Supabase Storage via le service, sans accès SQL.
 * @usedBy `apps/web/features/reference/assets/api.ts`.
 */

import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import {
  parseReferenceAssetResource,
  ReferenceAssetsService,
  type ReferenceImageFile,
} from './reference-assets.service';

/** Maximum multipart image size enforced before the service receives bytes. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Shape returned to `ImageInput` callers. */
class ReferenceAssetResponseDto {
  /** UUID used by the resource-scoped DELETE endpoint. */
  id!: string;
  /** Safe display name from the multipart filename. */
  name!: string;
  /** File size in bytes. */
  size!: number;
  /** MIME type confirmed from the file signature. */
  mimeType!: string;
  /** Public URL stored in the owning reference entity. */
  url!: string;
}

/**
 * HTTP controller for platform-managed reference image assets.
 *
 * @param service Resource-scoped Storage orchestration.
 */
@ApiTags('reference/assets')
@ApiCookieAuth('sessionCookie')
@Controller('reference/assets')
export class ReferenceAssetsController {
  constructor(private readonly service: ReferenceAssetsService) {}

  /**
   * Create a new immutable image asset in the resource-specific public bucket.
   *
   * @param ctx Authenticated platform administrator.
   * @param resource Resource segment for a supported reference image bucket.
   * @param file PNG, JPEG or WebP multipart file, up to 5 MiB.
   * @returns Asset metadata and public storage URL.
   */
  @Post(':resource')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiParam({
    name: 'resource',
    enum: [
      'countries',
      'locales',
      'tax-authorities',
      'tax-obligation-types',
      'product-categories',
    ],
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary: 'Téléverser un logo de référentiel',
    description:
      'Stocke une image PNG, JPEG ou WebP dans le bucket public dédié ' +
      'au type de ressource. L’URL stable retournée peut être enregistrée ' +
      'dans le champ imageUrl ou logoUrl de l’entité.',
  })
  @ApiResponse({ status: 201, type: ReferenceAssetResponseDto })
  @ApiResponse({ status: 400, description: 'Ressource ou image invalide.' })
  @ApiResponse({ status: 403, description: 'Permission plateforme absente.' })
  @ApiResponse({ status: 413, description: 'Image supérieure à 5 Mo.' })
  async upload(
    @CurrentContext() ctx: RequestContext,
    @Param('resource') resourceName: string,
    @UploadedFile() file: ReferenceImageFile | undefined,
  ): Promise<ReferenceAssetResponseDto> {
    return this.service.upload(
      ctx,
      parseReferenceAssetResource(resourceName),
      file,
    );
  }

  /**
   * Remove an asset from its resource-specific bucket.
   *
   * @param ctx Authenticated platform administrator.
   * @param resource Resource segment owning the asset.
   * @param assetId UUID returned by `POST /reference/assets/:resource`.
   */
  @Delete(':resource/:assetId')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({
    name: 'resource',
    enum: [
      'countries',
      'locales',
      'tax-authorities',
      'tax-obligation-types',
      'product-categories',
    ],
  })
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiOperation({ summary: 'Supprimer un logo de référentiel temporaire' })
  @ApiResponse({ status: 204, description: 'Image supprimée.' })
  @ApiResponse({
    status: 400,
    description: 'Ressource ou identifiant invalide.',
  })
  @ApiResponse({ status: 403, description: 'Permission plateforme absente.' })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('resource') resourceName: string,
    @Param('assetId') assetId: string,
  ): Promise<void> {
    await this.service.delete(
      ctx,
      parseReferenceAssetResource(resourceName),
      assetId,
    );
  }
}

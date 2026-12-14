/**
 * @module features/reference/reference-assets.service
 *
 * @description Upload et suppression des images publiques appartenant aux
 * référentiels plateforme. Chaque ressource possède son bucket dédié afin
 * qu'un logo de pays, de locale ou d'administration fiscale ne soit jamais
 * envoyé dans l'espace de stockage des organisations.
 *
 * **Portée du stockage**
 * - Pays : `guc-country-assets/reference-assets/countries/{assetId}`
 * - Locales : `guc-locale-assets/reference-assets/locales/{assetId}`
 * - Administrations fiscales :
 *   `guc-tax-authority-assets/reference-assets/tax-authorities/{assetId}`
 * - Catégories Marketplace :
 *   `guc-product-category-assets/reference-assets/product-categories/{assetId}`
 *
 * Les images sont téléversées avant l'enregistrement de leur URL dans
 * l'entité. Les suppressions sont réservées aux administrateurs plateforme;
 * le client ne fournit jamais de bucket ni de clé de stockage.
 *
 * @depends `StorageService` pour les opérations Storage;
 * `RequestContext` pour la session plateforme.
 * @touches Supabase Storage seulement; aucune table SQL.
 * @usedBy `ReferenceAssetsController`.
 * @throws `BadRequestException` pour un type de ressource, UUID, fichier,
 * ou contenu image invalide; `UnauthorizedException` si le contexte est
 * dépourvu d'utilisateur; erreurs Storage propagées par `StorageService`.
 */

import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import {
  GUC_COUNTRY_ASSETS_BUCKET,
  GUC_IDENTIFIER_SCHEME_ASSETS_BUCKET,
  GUC_LOCALE_ASSETS_BUCKET,
  GUC_PRODUCT_CATEGORY_ASSETS_BUCKET,
  GUC_TAX_AUTHORITY_ASSETS_BUCKET,
  GUC_TAX_OBLIGATION_TYPE_ASSETS_BUCKET,
  StorageService,
  type PublicAssetBucket,
} from '../../../supabase/storage.service';

/** Ressources de référence ayant un champ d'image téléversable. */
export const REFERENCE_ASSET_RESOURCES = [
  'countries',
  'locales',
  'tax-authorities',
  'identifier-schemes',
  'tax-obligation-types',
  'product-categories',
] as const;

/** Identifiant de ressource accepté par les endpoints d'assets. */
export type ReferenceAssetResource = (typeof REFERENCE_ASSET_RESOURCES)[number];

/** Fichier image multipart en mémoire (fourni par Multer). */
export interface ReferenceImageFile {
  /** Nom original, nettoyé avant d'être renvoyé au client. */
  originalname: string;
  /** MIME annoncé par le navigateur, vérifié contre la signature binaire. */
  mimetype: string;
  /** Buffer du contenu multipart. */
  buffer: Buffer;
  /** Taille transmise par Multer, revalidée contre le buffer. */
  size: number;
}

/** Métadonnées légères conformes au contrat `UploadedFile` du frontend. */
export interface ReferenceAssetResponse {
  /** UUID utilisé pour retirer l'asset dans son bucket ressource. */
  id: string;
  /** Nom d'affichage sans chemin ni caractères de contrôle. */
  name: string;
  /** Taille du fichier en octets. */
  size: number;
  /** Type MIME validé à partir de la signature réelle. */
  mimeType: string;
  /** URL publique durable à enregistrer dans le champ image de l'entité. */
  url: string;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const IMAGE_SIGNATURES: ReadonlyArray<{
  mimeType: string;
  matches: (buffer: Buffer) => boolean;
}> = [
  {
    mimeType: 'image/png',
    matches: (buffer) =>
      buffer.length >= 8 &&
      buffer
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  },
  {
    mimeType: 'image/jpeg',
    matches: (buffer) =>
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff,
  },
  {
    mimeType: 'image/webp',
    matches: (buffer) =>
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP',
  },
];

const BUCKET_BY_RESOURCE: Record<ReferenceAssetResource, PublicAssetBucket> = {
  countries: GUC_COUNTRY_ASSETS_BUCKET,
  locales: GUC_LOCALE_ASSETS_BUCKET,
  'tax-authorities': GUC_TAX_AUTHORITY_ASSETS_BUCKET,
  'identifier-schemes': GUC_IDENTIFIER_SCHEME_ASSETS_BUCKET,
  'tax-obligation-types': GUC_TAX_OBLIGATION_TYPE_ASSETS_BUCKET,
  'product-categories': GUC_PRODUCT_CATEGORY_ASSETS_BUCKET,
};

/** Convertit un segment de route vers l'union contrôlée des ressources. */
export function parseReferenceAssetResource(
  value: string,
): ReferenceAssetResource {
  switch (value) {
    case 'countries':
    case 'locales':
    case 'tax-authorities':
    case 'identifier-schemes':
    case 'tax-obligation-types':
    case 'product-categories':
      return value;
    default:
      throw new BadRequestException('Type de ressource image invalide.');
  }
}

/**
 * Orchestration de stockage des images des référentiels.
 *
 * @param storage Port Storage Supabase partagé.
 */
@Injectable()
export class ReferenceAssetsService {
  constructor(private readonly storage: StorageService) {}

  /**
   * Téléverse une image dans le bucket fixe correspondant à la ressource.
   *
   * @param ctx Contexte de la session plateforme courante.
   * @param resource Type de ressource validé par le contrôleur.
   * @param file Image multipart à valider et téléverser.
   * @returns Métadonnées et URL publique stable de l'image créée.
   */
  async upload(
    ctx: RequestContext,
    resource: ReferenceAssetResource,
    file: ReferenceImageFile | undefined,
  ): Promise<ReferenceAssetResponse> {
    if (!ctx.userId) {
      throw new UnauthorizedException('Une session valide est requise.');
    }

    const { image, mimeType } = this.validateImage(file);
    const id = randomUUID();
    const bucket = BUCKET_BY_RESOURCE[resource];
    const key = StorageService.buildKey('reference-assets', resource, id);

    await this.storage.upload(key, Readable.from([image.buffer]), {
      bucket,
      contentType: mimeType,
      cacheControl: '31536000',
    });

    return {
      id,
      name: this.safeOriginalName(image.originalname),
      size: image.size,
      mimeType,
      url: this.storage.publicUrl(key, bucket),
    };
  }

  /**
   * Supprime un asset dans le bucket déduit de la ressource, jamais du client.
   *
   * @param ctx Contexte d'une session plateforme valide.
   * @param resource Type de ressource propriétaire.
   * @param assetId UUID opaque retourné par `upload`.
   */
  async delete(
    ctx: RequestContext,
    resource: ReferenceAssetResource,
    assetId: string,
  ): Promise<void> {
    if (!ctx.userId) {
      throw new UnauthorizedException('Une session valide est requise.');
    }
    if (!UUID_PATTERN.test(assetId)) {
      throw new BadRequestException('Identifiant d’image invalide.');
    }

    const bucket = BUCKET_BY_RESOURCE[resource];
    const key = StorageService.buildKey(
      'reference-assets',
      resource,
      assetId.toLowerCase(),
    );
    await this.storage.delete(key, bucket);
  }

  private validateImage(file: ReferenceImageFile | undefined): {
    image: ReferenceImageFile;
    mimeType: string;
  } {
    if (
      !file ||
      !Buffer.isBuffer(file.buffer) ||
      !Number.isFinite(file.size) ||
      file.size <= 0 ||
      file.size !== file.buffer.length ||
      file.size > MAX_IMAGE_BYTES
    ) {
      throw new BadRequestException('Choisissez une image de 5 Mo maximum.');
    }

    const detectedType = IMAGE_SIGNATURES.find(({ matches }) =>
      matches(file.buffer),
    )?.mimeType;
    const suppliedType =
      file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype;
    if (!detectedType || detectedType !== suppliedType) {
      throw new BadRequestException(
        'Seules les images PNG, JPEG, JPG et WebP valides sont acceptées.',
      );
    }
    return { image: file, mimeType: detectedType };
  }

  private safeOriginalName(originalName: string): string {
    const basename = originalName.split(/[\\/]/).pop() ?? 'image';
    const sanitized = Array.from(basename)
      .filter((character) => {
        const codePoint = character.codePointAt(0);
        return (
          codePoint !== undefined && codePoint >= 0x20 && codePoint !== 0x7f
        );
      })
      .join('')
      .trim();
    return sanitized.slice(0, 255) || 'image';
  }
}

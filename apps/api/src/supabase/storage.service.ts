/**
 * Rôle : primitives de stockage génériques pour les documents métier
 * privés (`guc-documents`) et les images d'organisation publiques
 * (`guc-organization-assets`). Chaque feature conserve la responsabilité
 * de ses règles d'accès et de rétention.
 *
 * Dépend de :
 *   - apps/api/src/supabase/supabase.client.ts (token SUPABASE_CLIENT)
 *   - apps/api/src/config/configuration.ts (namespace `storage`)
 *
 * Ressources DB touchées : documents (via use-cases, pas directement ici)
 *
 * À respecter :
 *   - Jamais le nom original comme clé — chaque feature construit une clé
 *     opaque à partir d'identifiants techniques.
 *   - TTL max 10 minutes (600 s).
 *   - Vérifier `scan_status = 'clean'` AVANT de servir l'URL (fait par le
 *     use-case `signed-download-url`, pas ici — séparation des responsabilités).
 *   - Le service ne fait AUCUN accès SQL. Il ne connaît que Storage.
 *   - Le TTL par défaut et le TTL max viennent de la configuration
 *     (namespace `storage`), plus de constantes en dur.
 *
 * Migrations d'origine : 0004_accounting
 */

import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'node:stream';

import type { AppConfiguration } from '../config/configuration';
import { type GucSupabaseClient, SUPABASE_CLIENT } from './supabase.client';

/**
 * Nom du bucket privé. Constante unique pour éviter les fautes de frappe.
 * Ce bucket n'est jamais public : tout accès passe par une URL signée.
 *
 * ⚠️ Le nom du bucket est une constante de code (pas de config) car
 * il est lié au provisioning Supabase (migration d'infrastructure).
 */
export const GUC_DOCUMENTS_BUCKET = 'guc-documents' as const;
export const GUC_ORGANIZATION_ASSETS_BUCKET =
  'guc-organization-assets' as const;
export const GUC_COUNTRY_ASSETS_BUCKET = 'guc-country-assets' as const;
export const GUC_LOCALE_ASSETS_BUCKET = 'guc-locale-assets' as const;
export const GUC_TAX_AUTHORITY_ASSETS_BUCKET =
  'guc-tax-authority-assets' as const;
export const GUC_TAX_OBLIGATION_TYPE_ASSETS_BUCKET =
  'guc-tax-obligation-type-assets' as const;
export const GUC_PRODUCT_CATEGORY_ASSETS_BUCKET =
  'guc-product-category-assets' as const;
export const GUC_IDENTIFIER_SCHEME_ASSETS_BUCKET =
  'guc-identifier-scheme-assets' as const;

export type PublicAssetBucket =
  | typeof GUC_ORGANIZATION_ASSETS_BUCKET
  | typeof GUC_COUNTRY_ASSETS_BUCKET
  | typeof GUC_LOCALE_ASSETS_BUCKET
  | typeof GUC_TAX_AUTHORITY_ASSETS_BUCKET
  | typeof GUC_TAX_OBLIGATION_TYPE_ASSETS_BUCKET
  | typeof GUC_IDENTIFIER_SCHEME_ASSETS_BUCKET
  | typeof GUC_PRODUCT_CATEGORY_ASSETS_BUCKET;

type StorageBucket = typeof GUC_DOCUMENTS_BUCKET | PublicAssetBucket;

/**
 * Options d'upload.
 */
export interface UploadOptions {
  /** Bucket cible ; les documents restent dans le bucket privé par défaut. */
  bucket?: StorageBucket;
  /**
   * Type MIME du fichier (ex. `application/pdf`, `image/jpeg`).
   * Doit correspondre au `mime_type` stocké en base — le use-case le fournit.
   */
  contentType: string;

  /**
   * Écrase le fichier s'il existe déjà à cette clé.
   * ⚠️ Toujours `false` en production : la clé est un uuid v4, donc
   * une collision indique un bug. `true` réservé aux tests.
   * @default false
   */
  upsert?: boolean;

  /**
   * Durée de cache CDN en secondes (contrôlée par l'en-tête `cache-control`).
   * Pour un document privé, on garde une valeur courte.
   * @default '3600'
   */
  cacheControl?: string;

  /**
   * Métadonnées custom (max 2 Ko, clés/valeurs string).
   * ⚠️ Ne jamais y mettre de données personnelles — elles sont visibles
   * dans le dashboard Supabase Storage.
   */
  metadata?: Record<string, string>;
}

/**
 * Service générique de stockage des fichiers.
 *
 * Encapsule les buckets de stockage applicatifs :
 *   - `guc-documents` privé pour les documents métier ;
 *   - `guc-organization-assets` public pour les images de profil publiques.
 *
 * Le service fournit :
 *   - upload en streaming (mémoire constante pour les gros PDF)
 *   - URL signée à TTL borné
 *   - URL publique Supabase pour les fichiers du bucket public
 *   - suppression physique quand la feature propriétaire le permet
 *   - vérification d'existence et téléchargement (document-intelligence)
 *
 * ⚠️ Ce service n'effectue aucune requête SQL. La vérification antivirus
 * (`documents.scan_status = 'clean'`) est la responsabilité du use-case
 * qui appelle `signedUrl()`.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly bucket = GUC_DOCUMENTS_BUCKET;

  /**
   * TTL maximum autorisé pour une URL signée, lu depuis la configuration
   * (namespace `storage.maxSignedUrlTtlSeconds`, validé par Zod).
   */
  private readonly maxSignedUrlTtlSeconds: number;

  /**
   * TTL par défaut d'une URL signée, lu depuis la configuration
   * (namespace `storage.defaultSignedUrlTtlSeconds`).
   */
  private readonly defaultSignedUrlTtlSeconds: number;

  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: GucSupabaseClient,
    private readonly config: ConfigService<AppConfiguration, true>,
  ) {
    this.maxSignedUrlTtlSeconds = this.config.get(
      'storage.maxSignedUrlTtlSeconds',
      { infer: true },
    );
    this.defaultSignedUrlTtlSeconds = this.config.get(
      'storage.defaultSignedUrlTtlSeconds',
      { infer: true },
    );

    this.logger.log(
      `StorageService initialisé (bucket=${this.bucket}, ` +
        `defaultTtl=${this.defaultSignedUrlTtlSeconds}s, ` +
        `maxTtl=${this.maxSignedUrlTtlSeconds}s)`,
    );
  }

  /**
   * Envoie un fichier dans le bucket choisi en streaming.
   *
   * Le `Readable` Node.js est transmis directement au SDK Supabase
   * (`duplex: 'half'`), ce qui évite de charger tout le fichier en mémoire.
   *
   * @param key        Clé opaque (`storage_key`) — uuid v4 + hash, jamais
   *                   le nom original. Généré par le use-case `upload-document`.
   * @param stream     Flux lisible du fichier (issu du multipart ou d'un buffer).
   * @param options    Type MIME obligatoire, upsert et cache optionnels.
   * @throws ServiceUnavailableException si Supabase Storage est indisponible.
   *
   * @example
   * await storage.upload('a3f1.../e3b0...pdf', req.file.stream, {
   *   contentType: 'application/pdf',
   * });
   */
  async upload(
    key: string,
    stream: Readable,
    options: UploadOptions,
  ): Promise<void> {
    const { data, error } = await this.supabase.storage
      .from(options.bucket ?? this.bucket)
      .upload(key, stream, {
        contentType: options.contentType,
        upsert: options.upsert ?? false,
        cacheControl: options.cacheControl ?? '3600',
        metadata: options.metadata,
        // Requis par le fetch WHATWG pour les corps ReadableStream en Node.js.
        // Le SDK Supabase ≥ 2.105 forwarde cette option (correctif #2289).
        duplex: 'half',
      });

    if (error) {
      this.logger.error(
        `Upload échoué (key=${key}, mime=${options.contentType}): ${error.message}`,
        error.stack,
      );
      throw new ServiceUnavailableException(
        'Le stockage des documents est momentanément indisponible.',
      );
    }

    this.logger.debug(`Upload OK (key=${key}, path=${data.path})`);
  }

  /**
   * Télécharge un fichier privé et expose les métadonnées nécessaires au
   * contrôleur appelant pour construire une réponse en flux.
   *
   * @param key Clé opaque calculée par la feature propriétaire du fichier.
   * @returns Flux, type MIME stocké et taille exacte du fichier.
   */
  async download(
    key: string,
    bucket: StorageBucket = this.bucket,
  ): Promise<{ stream: Readable; contentType: string; contentLength: number }> {
    const { data, error } = await this.supabase.storage
      .from(bucket)
      .download(key);

    if (error) {
      if (/not found/i.test(error.message)) {
        throw new NotFoundException('Fichier introuvable.');
      }
      this.logger.error(
        `Téléchargement échoué (key=${key}): ${error.message}`,
        error.stack,
      );
      throw new ServiceUnavailableException(
        'Le téléchargement du fichier a échoué.',
      );
    }

    const buffer = Buffer.from(await data.arrayBuffer());
    return {
      stream: Readable.from(buffer),
      contentType: data.type,
      contentLength: buffer.length,
    };
  }

  /**
   * Génère une URL signée à durée limitée pour télécharger un document.
   *
   * ⚠️ Le TTL est borné à `maxSignedUrlTtlSeconds` (config, 600 s par défaut).
   * Une valeur supérieure est ramenée au maximum — jamais d'erreur silencieuse,
   * mais le use-case doit passer une valeur ≤ max.
   *
   * ⚠️ La vérification `scan_status = 'clean'` n'est PAS faite ici.
   * Le use-case `signed-download-url` doit la faire AVANT d'appeler cette
   * méthode (un document infecté ne doit jamais être servi).
   *
   * @param key         Clé opaque du document.
   * @param ttlSeconds  Durée de validité en secondes (défaut config, max config).
   * @returns URL signée HTTPS valide jusqu'à expiration.
   * @throws NotFoundException si la clé n'existe pas dans le bucket.
   * @throws ServiceUnavailableException si Supabase Storage est indisponible.
   */
  async signedUrl(
    key: string,
    ttlSeconds: number = this.defaultSignedUrlTtlSeconds,
  ): Promise<string> {
    const ttl = Math.min(
      Math.max(1, Math.floor(ttlSeconds)),
      this.maxSignedUrlTtlSeconds,
    );

    if (ttl !== ttlSeconds) {
      this.logger.warn(
        `TTL demandé ${ttlSeconds}s ramené à ${ttl}s (max=${this.maxSignedUrlTtlSeconds}s)`,
      );
    }

    const { data, error } = await this.supabase.storage
      .from(this.bucket)
      .createSignedUrl(key, ttl);

    if (error) {
      // Supabase renvoie "Object not found" en 404 — on traduit proprement.
      if (/not found/i.test(error.message)) {
        throw new NotFoundException(`Document introuvable (key=${key}).`);
      }
      this.logger.error(
        `Signature échouée (key=${key}): ${error.message}`,
        error.stack,
      );
      throw new ServiceUnavailableException(
        'La génération du lien de téléchargement a échoué.',
      );
    }

    this.logger.debug(`URL signée générée (key=${key}, ttl=${ttl}s)`);
    return data.signedUrl;
  }

  /**
   * Construit l'URL Supabase durable d'un objet du bucket public d'images.
   *
   * @param key Clé opaque reconstruite par la feature propriétaire.
   * @returns URL HTTPS directe de Supabase Storage, sans URL API locale.
   */
  publicUrl(
    key: string,
    bucket: PublicAssetBucket = GUC_ORGANIZATION_ASSETS_BUCKET,
  ): string {
    return this.supabase.storage.from(bucket).getPublicUrl(key).data.publicUrl;
  }

  /**
   * Supprime physiquement un objet du bucket.
   *
   * La politique de suppression est décidée par la feature propriétaire :
   * les pièces comptables peuvent rester en suppression logique, tandis que
   * les fichiers temporaires de création ou un upload compensatoire peuvent
   * être supprimés physiquement.
   *
   * Idempotent : supprimer une clé inexistante ne lève pas d'erreur.
   *
   * @param key Clé opaque à supprimer.
   * @throws ServiceUnavailableException si Supabase Storage est indisponible.
   */
  async delete(
    key: string,
    bucket: StorageBucket = this.bucket,
  ): Promise<void> {
    const { error } = await this.supabase.storage.from(bucket).remove([key]);

    if (error) {
      // Supabase ne renvoie pas d'erreur pour une clé absente ; toute
      // erreur ici est une vraie panne (réseau, permissions, quota).
      this.logger.error(
        `Suppression physique échouée (key=${key}): ${error.message}`,
        error.stack,
      );
      throw new ServiceUnavailableException(
        'La suppression du document a échoué.',
      );
    }

    this.logger.debug(`Suppression physique OK (key=${key})`);
  }

  /**
   * Vérifie l'existence d'un objet sans le télécharger.
   *
   * Utile pour l'idempotence de l'upload : si la clé existe déjà avec le
   * même `sha256`, on ne ré-uploade pas.
   *
   * @param key Clé opaque à vérifier.
   * @returns `true` si l'objet existe dans le bucket.
   */
  async exists(
    key: string,
    bucket: StorageBucket = this.bucket,
  ): Promise<boolean> {
    const lastSlash = key.lastIndexOf('/');
    const prefix = lastSlash >= 0 ? key.slice(0, lastSlash) : '';
    const filename = lastSlash >= 0 ? key.slice(lastSlash + 1) : key;

    const { data, error } = await this.supabase.storage
      .from(bucket)
      .list(prefix, { search: filename, limit: 1 });

    if (error) {
      this.logger.error(
        `Vérification d'existence échouée (key=${key}): ${error.message}`,
        error.stack,
      );
      throw new ServiceUnavailableException(
        'La vérification du stockage a échoué.',
      );
    }

    return (data ?? []).some((obj) => obj.name === filename);
  }

  /**
   * Assemble une clé de stockage à partir de segments techniques validés.
   *
   * Les segments sont volontairement restreints afin d'interdire les
   * séparateurs, les segments de remontée (`..`) et toute clé contrôlée par
   * l'utilisateur. La feature appelante reste responsable de reconstruire
   * exactement le même chemin lors d'une lecture ou d'une suppression.
   *
   * @param segments Parties opaques du chemin.
   * @returns Clé relative au bucket choisi par la feature appelante.
   * @throws Error si un segment est vide ou contient un caractère interdit.
   */
  static buildKey(...segments: string[]): string {
    if (
      segments.length === 0 ||
      segments.some(
        (segment) =>
          !segment ||
          segment === '.' ||
          segment === '..' ||
          !/^[a-zA-Z0-9._-]+$/.test(segment),
      )
    ) {
      throw new Error('Invalid storage key segment.');
    }
    return segments.join('/');
  }
}

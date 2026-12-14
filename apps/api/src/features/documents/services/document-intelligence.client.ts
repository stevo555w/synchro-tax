/**
 * Rôle : client NestJS vers le service FastAPI `document-intelligence`.
 *
 * Le service FastAPI correspondant est `apps/services/document-intelligence`.
 * Il implémente les routes de ce contrat avec OCR local Tesseract, file ARQ/
 * Redis, lecture Supabase Storage, ClamAV et TSA RFC 3161 configurable.
 * L'activation des traitements exige les variables opérationnelles décrites
 * dans le README du service; les dépendances absentes échouent explicitement.
 *
 * Routes consommées :
 *   - `POST /v1/documents/scan` : accepte un travail antivirus asynchrone;
 *   - `POST /v1/extract-receipt` : retourne des propositions OCR, sans écrire
 *     en base;
 *   - `POST /v1/parse-statement` : retourne des propositions de lignes bancaires,
 *     sans écrire en base;
 *   - `POST /v1/documents/timestamp` : demande un jeton TSA RFC 3161;
 *   - `POST /v1/documents/timestamp/verify` : vérifie un jeton existant.
 *
 * Tous les appels signent les octets exacts du corps par HMAC-SHA256, incluent
 * un identifiant de corrélation et une clé d'idempotence stable, appliquent
 * un timeout et ne réessaient que les requêtes idempotentes sur les erreurs
 * transitoires. Les contenus de fichiers, clés de stockage, secrets et
 * réponses d'extraction ne sont jamais journalisés.
 *
 * Dépend de :
 *   - `ConfigService<AppConfiguration>` (`fastapi.documentIntelligence`,
 *     `fastapi.hmacSecret`);
 *   - `node:crypto` pour les signatures;
 *   - Zod pour valider les réponses FastAPI à la frontière réseau.
 *
 * Ressources DB touchées : aucune; NestJS demeure l'unique écrivain métier.
 * Outil : `fetch` natif Node.js.
 *
 * @module features/documents/services/document-intelligence.client
 */

import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

import type { AppConfiguration } from '../../../config/configuration';
import { createInternalServiceSignature } from './internal-service-signature';

/** Time-out réseau maximal d'un appel inter-service, en millisecondes. */
export const DOCUMENT_INTELLIGENCE_TIMEOUT_MS = 10_000;

/** Nombre maximal de tentatives pour une soumission idempotente. */
const MAX_ATTEMPTS = 2;

/** Réponse positive d'acceptation d'un travail asynchrone de scan. */
const ScanAcceptedSchema = z.object({
  accepted: z.literal(true),
  jobId: z.string().min(1).optional(),
});

/** Ligne OCR proposée; les montants demeurent des chaînes décimales exactes. */
const ExtractedReceiptLineSchema = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z
    .string()
    .regex(/^\d+(?:\.\d+)?$/)
    .nullable()
    .optional(),
  unitPrice: z
    .string()
    .regex(/^\d+(?:\.\d+)?$/)
    .nullable()
    .optional(),
  amount: z
    .string()
    .regex(/^\d+(?:\.\d+)?$/)
    .nullable()
    .optional(),
  taxRate: z
    .string()
    .regex(/^\d+(?:\.\d+)?$/)
    .nullable()
    .optional(),
});

/**
 * Contrat structuré des propositions OCR d'un reçu ou d'une facture.
 *
 * Ces valeurs sont des suggestions destinées à préremplir un formulaire; elles
 * ne sont jamais persistées comme écriture comptable sans validation humaine.
 */
export const ExtractedReceiptSchema = z.object({
  documentId: z.string().uuid().optional(),
  amount: z
    .string()
    .regex(/^\d+(?:\.\d+)?$/)
    .nullable()
    .optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .optional(),
  date: z.iso.date().nullable().optional(),
  supplierName: z.string().trim().max(255).nullable().optional(),
  supplierNiu: z.string().trim().max(100).nullable().optional(),
  lines: z.array(ExtractedReceiptLineSchema).max(500).default([]),
  confidence: z.number().min(0).max(1).nullable().optional(),
  warnings: z.array(z.string().max(500)).max(100).default([]),
});

/** Résultat validé de l'extraction OCR de reçus et factures. */
export type ExtractedReceipt = z.infer<typeof ExtractedReceiptSchema>;

const StatementProposalSchema = z.object({
  date: z.iso.date(),
  label: z.string().trim().min(1).max(500),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/),
  direction: z.enum(['in', 'out']),
  fingerprint: z.string().regex(/^sha256:[0-9a-f]{64}$/),
});

export const ParsedStatementSchema = z.object({
  detectedFormat: z.enum(['csv', 'xlsx', 'pdf']),
  columns: z.array(z.string().max(255)).max(100).default([]),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .optional(),
  proposals: z.array(StatementProposalSchema).max(5000).default([]),
  warnings: z.array(z.string().max(500)).max(100).default([]),
});

export type ParsedStatement = z.infer<typeof ParsedStatementSchema>;

/** Réponse du service pour un jeton d'horodatage qualifié. */
const TimestampTokenSchema = z.object({
  authority: z.string().trim().min(1).max(255),
  hashAlgorithm: z.literal('sha256'),
  tokenBase64: z.string().min(4).max(90_000),
  stampedAt: z.iso.datetime(),
});

/** Contrat validé du jeton TSA retourné par FastAPI. */
export type TimestampToken = z.infer<typeof TimestampTokenSchema>;

/** Réponse validée de l'opération de vérification TSA. */
const TimestampVerificationSchema = z.object({
  valid: z.boolean(),
  verifiedAt: z.iso.datetime().optional(),
});

/** Résultat cryptographique de vérification d'un jeton. */
export type TimestampVerification = z.infer<typeof TimestampVerificationSchema>;

/** Informations minimales communes à la traçabilité interne. */
interface InternalRequestContext {
  /** UUID de corrélation propagé depuis la requête HTTP entrante. */
  correlationId: string;
  /** Clé stable pour une même opération logique et ses éventuelles reprises. */
  idempotencyKey: string;
}

/** Corps envoyé au service pour planifier l'analyse antivirus. */
export interface ScanDocumentRequest extends InternalRequestContext {
  documentId: string;
  organizationId: string;
  storageKey: string;
  mimeType: string;
  sha256: string;
  kind: string;
}

/** Corps destiné au parseur OCR; les octets sont encodés en base64. */
export interface ExtractReceiptRequest extends InternalRequestContext {
  documentId: string;
  mimeType: string;
  kind: string;
  contentBase64: string;
}

/** Corps envoyé au parseur de relevés bancaires. */
export interface ParseStatementRequest extends InternalRequestContext {
  contentBase64: string;
  filename: string;
  mimeType: string;
  currency?: string;
  dateFormat?: 'DMY' | 'MDY' | 'YMD';
}

/** Corps de demande d'un nouveau jeton d'horodatage. */
export interface RequestTimestampRequest extends InternalRequestContext {
  documentId: string;
  sha256: string;
  hashAlgorithm: 'sha256';
}

/** Corps envoyé pour vérifier un jeton TSA préexistant. */
export interface VerifyTimestampRequest extends InternalRequestContext {
  documentId: string;
  sha256: string;
  authority: string;
  tokenBase64: string;
}

/**
 * Client HTTP signé vers le service d'intelligence documentaire.
 *
 * @throws Error au démarrage si l'URL ou le secret requis sont absents.
 */
@Injectable()
export class DocumentIntelligenceClient {
  private readonly logger = new Logger(DocumentIntelligenceClient.name);
  private readonly baseUrl: string;
  private readonly hmacSecret: string;

  /**
   * Capture l'URL FastAPI et le secret HMAC validés par la configuration.
   *
   * @param config Configuration applicative typée.
   * @throws Error si une valeur de sécurité requise n'est pas disponible.
   */
  constructor(config: ConfigService<AppConfiguration, true>) {
    const baseUrl = config.get('fastapi.documentIntelligence', {
      infer: true,
    });
    const hmacSecret = config.get('fastapi.hmacSecret', { infer: true });

    if (!baseUrl || !/^https?:\/\//.test(baseUrl)) {
      throw new Error(
        '[document-intelligence] DOCUMENT_INTELLIGENCE_URL invalide.',
      );
    }
    if (hmacSecret.length < 32) {
      throw new Error(
        '[document-intelligence] SERVICE_HMAC_SECRET doit contenir au moins 32 caractères.',
      );
    }

    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.hmacSecret = hmacSecret;
  }

  /**
   * Soumet le scan antivirus et retourne dès que le service accepte le travail.
   *
   * La tâche elle-même reste asynchrone; le worker appelle ensuite le
   * contrôleur Nest de résultat signé. L'identifiant du document est la clé
   * d'idempotence afin qu'une reprise réseau ne crée pas deux scans.
   *
   * @param input UUID, organisation, clé opaque, MIME, empreinte et catégorie.
   * @returns Identifiant de job éventuel attribué par FastAPI.
   * @throws ServiceUnavailableException si le service ne peut pas accepter
   *   la tâche.
   * @throws BadGatewayException si sa réponse est invalide.
   */
  async scanDocument(
    input: ScanDocumentRequest,
  ): Promise<{ accepted: true; jobId?: string }> {
    const { idempotencyKey, correlationId, ...body } = input;
    return this.postJson(
      '/v1/documents/scan',
      body,
      idempotencyKey,
      correlationId,
      (value) => ScanAcceptedSchema.parse(value),
    );
  }

  /**
   * Demande l'extraction des champs d'un reçu ou d'une facture.
   *
   * Le résultat est une proposition structurée, jamais une écriture validée.
   *
   * @param input Identité technique du document et octets base64.
   * @returns Champs OCR validés par le schéma de contrat.
   * @throws ServiceUnavailableException en cas d'indisponibilité réseau.
   * @throws BadGatewayException si la réponse ne respecte pas le contrat.
   */
  async extractReceipt(
    input: ExtractReceiptRequest,
  ): Promise<ExtractedReceipt> {
    const { idempotencyKey, correlationId, ...body } = input;
    return this.postJson(
      '/v1/extract-receipt',
      body,
      idempotencyKey,
      correlationId,
      (value) => ExtractedReceiptSchema.parse(value),
    );
  }

  /**
   * Normalise un relevé bancaire en propositions à examiner par l'utilisateur.
   * Cette méthode n'écrit jamais dans la base de données.
   */
  async parseStatement(input: ParseStatementRequest): Promise<ParsedStatement> {
    const { idempotencyKey, correlationId, ...body } = input;
    return this.postJson(
      '/v1/parse-statement',
      body,
      idempotencyKey,
      correlationId,
      (value) => ParsedStatementSchema.parse(value),
    );
  }

  /**
   * Demande au service le jeton TSA signé d'une empreinte SHA-256.
   *
   * La clé d'idempotence empêche un retry HTTP de produire une seconde preuve
   * pour la même opération logique.
   *
   * @param input UUID du document, empreinte et corrélation.
   * @returns Réponse TSA contrôlée : autorité, jeton base64 et date signée.
   * @throws ServiceUnavailableException si le service TSA n'est pas joignable.
   * @throws BadGatewayException si le jeton retourné est invalide.
   */
  async requestTimestamp(
    input: RequestTimestampRequest,
  ): Promise<TimestampToken> {
    const { idempotencyKey, correlationId, ...body } = input;
    return this.postJson(
      '/v1/documents/timestamp',
      body,
      idempotencyKey,
      correlationId,
      (value) => TimestampTokenSchema.parse(value),
    );
  }

  /**
   * Vérifie cryptographiquement un jeton TSA auprès du service.
   *
   * @param input Document, empreinte, autorité et jeton base64.
   * @returns Indicateur de validité et date de vérification éventuelle.
   * @throws ServiceUnavailableException si le service ne répond pas.
   * @throws BadGatewayException si sa réponse ne respecte pas le contrat.
   */
  async verifyTimestamp(
    input: VerifyTimestampRequest,
  ): Promise<TimestampVerification> {
    const { idempotencyKey, correlationId, ...body } = input;
    return this.postJson(
      '/v1/documents/timestamp/verify',
      body,
      idempotencyKey,
      correlationId,
      (value) => TimestampVerificationSchema.parse(value),
    );
  }

  /**
   * Exécute une requête JSON signée avec timeout et retry borné.
   *
   * Les retries ne concernent que les POST identifiés par une clé
   * d'idempotence. Les corps de requête et réponses d'erreur ne sont jamais
   * inscrits dans les logs.
   *
   * @param pathname Chemin relatif exact signé et appelé.
   * @param payload Corps JSON transmis octet pour octet après sérialisation.
   * @param idempotencyKey Identifiant stable de l'action métier.
   * @param correlationId Identifiant de traçabilité de bout en bout.
   * @param parse Réducteur/validateur du corps de réponse.
   * @returns Résultat typé produit par le validateur.
   * @throws ServiceUnavailableException après épuisement des reprises réseau.
   * @throws BadGatewayException pour erreur HTTP non récupérable ou contrat
   *   de réponse invalide.
   */
  private async postJson<T>(
    pathname: string,
    payload: unknown,
    idempotencyKey: string,
    correlationId: string,
    parse: (value: unknown) => T,
  ): Promise<T> {
    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
    let lastFailure: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const signature = createInternalServiceSignature(
        this.hmacSecret,
        timestamp,
        pathname,
        rawBody,
      );

      let response: Response;
      try {
        response = await fetch(`${this.baseUrl}${pathname}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Service-Timestamp': timestamp,
            'X-Signature': signature,
            'X-Correlation-Id': correlationId,
            'Idempotency-Key': idempotencyKey,
          },
          body: rawBody,
          signal: AbortSignal.timeout(DOCUMENT_INTELLIGENCE_TIMEOUT_MS),
        });
      } catch (error) {
        lastFailure = error;
        if (attempt < MAX_ATTEMPTS) continue;

        const cause = error instanceof Error ? error.name : 'UnknownError';
        this.logger.error(
          `FastAPI document-intelligence unreachable (path=${pathname}, correlation=${correlationId}, cause=${cause}).`,
        );
        throw new ServiceUnavailableException(
          'Le service de traitement documentaire est temporairement indisponible.',
        );
      }

      if (!response.ok) {
        if (response.status >= 500 && attempt < MAX_ATTEMPTS) continue;
        this.logger.warn(
          `FastAPI document-intelligence rejected request (path=${pathname}, status=${response.status}, correlation=${correlationId}).`,
        );
        if (response.status === 503 || response.status === 504) {
          throw new ServiceUnavailableException(
            'Le service de traitement documentaire ou un de ses fournisseurs est temporairement indisponible.',
          );
        }
        throw new BadGatewayException(
          'Le service de traitement documentaire a refusé la requête.',
        );
      }

      let responseBody: unknown;
      try {
        responseBody = await response.json();
      } catch {
        this.logger.error(
          `FastAPI document-intelligence returned invalid JSON (path=${pathname}, correlation=${correlationId}).`,
        );
        throw new BadGatewayException(
          'Le service de traitement documentaire a retourné une réponse invalide.',
        );
      }

      try {
        return parse(responseBody);
      } catch (error) {
        this.logger.error(
          `FastAPI document-intelligence response failed contract validation (path=${pathname}, correlation=${correlationId}, cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
        );
        throw new BadGatewayException(
          'Le service de traitement documentaire a retourné une réponse incompatible.',
        );
      }
    }

    const cause =
      lastFailure instanceof Error ? lastFailure.name : 'UnknownError';
    this.logger.error(
      `FastAPI document-intelligence retries exhausted (path=${pathname}, correlation=${correlationId}, cause=${cause}).`,
    );
    throw new ServiceUnavailableException(
      'Le service de traitement documentaire est temporairement indisponible.',
    );
  }
}

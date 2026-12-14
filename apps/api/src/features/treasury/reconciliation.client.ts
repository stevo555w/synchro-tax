/**
 * Rôle : frontière HTTP NestJS vers le moteur FastAPI `reconciliation`.
 *
 * Ce client ne sélectionne aucun candidat et ne modifie aucun état Treasury.
 * Il transmet uniquement l'entrée déjà filtrée par
 * `AccountTransactionsRepository`, signe le corps exact en HMAC-SHA256,
 * propage les identifiants de corrélation/idempotence, applique un délai
 * maximal de 10 secondes et valide la réponse avec le schéma situé dans
 * `reconciliation.types.ts`.
 *
 * Mapping des erreurs :
 * - échec réseau ou réponse distante 5xx : `ServiceUnavailableException`;
 * - refus distant non-5xx ou réponse JSON incompatible :
 *   `BadGatewayException`.
 *
 * Dépendances : `ConfigService<AppConfiguration>`,
 * `createInternalServiceSignature`, `ReconciliationMatchInput` et
 * `ReconciliationMatchResponseSchema`.
 * Ressources DB touchées : aucune; la sélection des données est faite en
 * amont et ce client ne persiste rien.
 * Outil réseau : `fetch` natif Node.js.
 *
 * @module features/treasury/reconciliation.client
 */
import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../config/configuration';
import { createInternalServiceSignature } from '../documents/services/internal-service-signature';
import {
  ReconciliationMatchResponseSchema,
  type ReconciliationMatchInput,
  type ReconciliationMatchResponse,
} from './reconciliation.types';

/**
 * Client HTTP signé vers le service FastAPI de classement comptable.
 *
 * Le corps du `POST /v1/match` représente une demande de suggestion. Une
 * réponse réussie est validée avant d'être retournée; elle ne confirme ni ne
 * réserve aucune écriture candidate.
 */
@Injectable()
export class ReconciliationClient {
  /**
   * Journal des échecs réseau et de validation, sans contenu métier ni secret.
   */
  private readonly logger = new Logger(ReconciliationClient.name);

  /** URL de base HTTP(S) du service FastAPI, normalisée sans slash final. */
  private readonly baseUrl: string;

  /**
   * Secret HMAC partagé, conservé uniquement en mémoire et utilisé pour signer
   * les octets exacts de chaque corps envoyé.
   */
  private readonly hmacSecret: string;

  /**
   * Construit le client depuis la configuration applicative validée.
   *
   * @param config Configuration applicative validée donnant l'URL de base du
   *   moteur et le secret partagé de signature.
   * @throws Error si l'URL n'est pas une URL HTTP(S) ou si le secret HMAC
   *   comporte moins de 32 caractères.
   */
  constructor(config: ConfigService<AppConfiguration, true>) {
    const baseUrl = config.get('fastapi.reconciliation', { infer: true });
    const hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
    if (!baseUrl || !/^https?:\/\//.test(baseUrl)) {
      throw new Error('[reconciliation] RECONCILIATION_URL invalide.');
    }
    if (hmacSecret.length < 32) {
      throw new Error(
        '[reconciliation] SERVICE_HMAC_SECRET doit contenir au moins 32 caractères.',
      );
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.hmacSecret = hmacSecret;
  }

  /**
   * Demande au service le classement consultatif des écritures candidates.
   *
   * Sérialise le contrat en JSON, signe les octets envoyés en HMAC-SHA256 et
   * transmet les métadonnées internes dans les en-têtes HTTP. Le corps et les
   * réponses métier ne sont jamais journalisés.
   *
   * @param input Mouvement `unmatched`, candidats validés déjà filtrés et
   *   nombre maximal de propositions souhaité.
   * @param correlationId Identifiant de traçabilité transmis dans
   *   `X-Correlation-Id`.
   * @param idempotencyKey Clé stable transmise dans `Idempotency-Key` au
   *   service externe.
   * @returns Réponse de classement analysée et validée par
   *   `ReconciliationMatchResponseSchema`.
   * @throws ServiceUnavailableException si `fetch` échoue ou si le serveur
   *   distant répond avec un statut 5xx.
   * @throws BadGatewayException si le service refuse la demande avec un statut
   *   non-5xx ou si sa réponse ne respecte pas le contrat.
   */
  async suggestMatches(
    input: ReconciliationMatchInput,
    correlationId: string,
    idempotencyKey: string,
  ): Promise<ReconciliationMatchResponse> {
    const pathname = '/v1/match';
    const rawBody = Buffer.from(JSON.stringify(input), 'utf8');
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
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      this.logger.warn(
        `FastAPI reconciliation unavailable (correlation=${correlationId}, cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
      );
      throw new ServiceUnavailableException(
        'Le service de rapprochement est temporairement indisponible.',
      );
    }

    if (!response.ok) {
      this.logger.warn(
        `FastAPI reconciliation rejected request (status=${response.status}, correlation=${correlationId}).`,
      );
      if (response.status >= 500) {
        throw new ServiceUnavailableException(
          'Le service de rapprochement est temporairement indisponible.',
        );
      }
      throw new BadGatewayException(
        'Le service de rapprochement a refusé la requête.',
      );
    }

    try {
      return ReconciliationMatchResponseSchema.parse(await response.json());
    } catch (error) {
      this.logger.error(
        `FastAPI reconciliation returned an invalid response (correlation=${correlationId}, cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
      );
      throw new BadGatewayException(
        'Le service de rapprochement a retourné une réponse incompatible.',
      );
    }
  }
}

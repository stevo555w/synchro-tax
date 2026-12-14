/**
 * Rôle : client interne signé entre NestJS et FastAPI `tax-engine`.
 *
 * Il ne lit ni n'écrit de données métier : il transmet une règle structurée
 * et un lot de scénarios de validation, puis valide strictement le résultat.
 * La décision de publier, la persistance du statut et les contrôles
 * d'autorisation restent sous la responsabilité de NestJS.
 *
 * Chaque requête utilise le chemin `/v1/run-test-cases`, les octets JSON
 * exacts sont signés avec le helper HMAC partagé, et les en-têtes de
 * corrélation/idempotence sont propagés. Les corps, entrées, formules,
 * réponses distantes et secrets ne sont jamais journalisés.
 *
 * Dépend de `ConfigService<AppConfiguration>`, du contrat
 * `createInternalServiceSignature`, de Zod et du `fetch` natif Node.js.
 * Configuration utilisée : `fastapi.taxEngine`, `fastapi.hmacSecret`.
 *
 * Ressources DB touchées : aucune.
 * Service distant : `apps/services/tax-engine`.
 */
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import type { AppConfiguration } from '../../config/configuration';
import { createInternalServiceSignature } from '../documents/services/internal-service-signature';
import { EXPECTED_TAX_AMOUNT_KEYS } from './rule-test-cases/expected-tax-amount';

/** Limite réseau documentée par le service FastAPI, en octets. */
export const TAX_ENGINE_MAX_REQUEST_BYTES = 512 * 1024;
/** Durée maximale d'un lot synchrone de scénarios de validation. */
export const TAX_ENGINE_TIMEOUT_MS = 20_000;

/** Entrée JSON strictement compatible avec les schémas de calcul du moteur. */
const TaxEngineTestCaseInputSchema = z
  .object({
    name: z.string().min(1).max(120),
    inputs: z.record(z.string(), z.unknown()),
    expected: z
      .object({
        amount: z.string().regex(/^-?\d+(?:\.\d+)?$/),
        _primaryAmountKey: z.enum(EXPECTED_TAX_AMOUNT_KEYS).optional(),
      })
      .passthrough(),
  })
  .strict();

/** Requête transmise au moteur; aucune propriété supplémentaire n'est admise. */
export const RunTaxRuleTestCasesRequestSchema = z
  .object({
    ruleVersion: z.number().int().min(1),
    formula: z.record(z.string(), z.unknown()),
    testCases: z.array(TaxEngineTestCaseInputSchema).min(1).max(100),
  })
  .strict();

/** Entrée vérifiée côté NestJS avant signature et appel HTTP. */
export type RunTaxRuleTestCasesRequest = z.infer<
  typeof RunTaxRuleTestCasesRequestSchema
>;

/** Entrées numériques prises en charge pour un calcul déterministe. */
const TaxEngineCalculationInputsSchema = z
  .record(
    z.string().min(1).max(128),
    z.union([
      z.string().regex(/^-?\d+(?:\.\d+)?$/),
      z.string().regex(/^[A-Z]{2}$/),
      z.number().finite(),
    ]),
  )
  .superRefine((inputs, context) => {
    for (const [key, value] of Object.entries(inputs)) {
      if (key === 'country_code') {
        if (typeof value !== 'string' || !/^[A-Z]{2}$/.test(value)) {
          context.addIssue({
            code: 'custom',
            message: 'country_code doit être un code ISO alpha-2 majuscule.',
            path: [key],
          });
        }
      } else if (
        typeof value === 'string' &&
        !/^-?\d+(?:\.\d+)?$/.test(value)
      ) {
        context.addIssue({
          code: 'custom',
          message: `L'entrée ${key} doit être un nombre décimal.`,
          path: [key],
        });
      }
    }
  });

/** Requête stricte du point de terminaison `/v1/calculate`. */
export const CalculateTaxRequestSchema = z
  .object({
    ruleVersion: z.number().int().min(1),
    formula: z.record(z.string(), z.unknown()),
    inputs: TaxEngineCalculationInputsSchema,
  })
  .strict();

/** Entrée validée avant signature et transmission à tax-engine. */
export type CalculateTaxRequest = z.infer<typeof CalculateTaxRequestSchema>;

/** Contrat strict de la proposition calculée par le moteur. */
export const CalculateTaxResponseSchema = z
  .object({
    amount: z.string().regex(/^\d{1,16}\.\d{2}$/),
    outputs: z.record(z.string(), z.string().regex(/^-?\d+(?:\.\d+)?$/)),
    explanation: z.array(z.record(z.string(), z.string())).max(256),
    ruleVersion: z.number().int().min(1),
  })
  .strict();

/** Résultat d'un calcul déterministe, validé avant de revenir au use-case. */
export type CalculateTaxResponse = z.infer<typeof CalculateTaxResponseSchema>;

/** Résultat individuel renvoyé par le moteur FastAPI. */
const TaxEngineTestCaseResultSchema = z
  .object({
    name: z.string(),
    passed: z.boolean(),
    expectedAmount: z.string().regex(/^-?\d+(?:\.\d+)?$/),
    actualAmount: z.string().regex(/^-?\d+(?:\.\d+)?$/),
    actualOutputs: z.record(z.string(), z.string().regex(/^-?\d+(?:\.\d+)?$/)),
    explanation: z.array(z.record(z.string(), z.string())),
  })
  .strict();

/** Contrat de réponse du moteur, validé à la frontière réseau. */
export const RunTaxRuleTestCasesResponseSchema = z
  .object({
    ruleVersion: z.number().int().min(1),
    total: z.number().int().min(1).max(100),
    passed: z.number().int().min(0).max(100),
    results: z.array(TaxEngineTestCaseResultSchema).max(100),
  })
  .strict()
  .superRefine((response, context) => {
    if (response.results.length !== response.total) {
      context.addIssue({
        code: 'custom',
        message: 'Le nombre de résultats ne correspond pas au total.',
        path: ['results'],
      });
    }
    if (
      response.results.filter((result) => result.passed).length !==
      response.passed
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Le nombre de scénarios réussis est incohérent.',
        path: ['passed'],
      });
    }
  });

/** Résultat validé des scénarios exécutés par tax-engine. */
export type RunTaxRuleTestCasesResponse = z.infer<
  typeof RunTaxRuleTestCasesResponseSchema
>;

/** Client NestJS injectable vers l'évaluateur fiscal stateless. */
@Injectable()
export class TaxEngineClient {
  private readonly logger = new Logger(TaxEngineClient.name);
  private readonly baseUrl: string;
  private readonly hmacSecret: string;

  /**
   * Construit le client depuis la configuration applicative validée.
   *
   * @param config URL de base de tax-engine et secret HMAC partagé.
   * @throws Error si l'URL n'est pas HTTP(S) ou si le secret est trop court.
   */
  constructor(config: ConfigService<AppConfiguration, true>) {
    const baseUrl = config.get('fastapi.taxEngine', { infer: true });
    const hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
    if (!baseUrl || !/^https?:\/\//.test(baseUrl)) {
      throw new Error('[tax-engine] TAX_ENGINE_URL invalide.');
    }
    if (hmacSecret.length < 32) {
      throw new Error(
        '[tax-engine] SERVICE_HMAC_SECRET doit contenir au moins 32 caractères.',
      );
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.hmacSecret = hmacSecret;
  }

  /**
   * Exécute un lot de tests sans effet de bord dans le service distant.
   *
   * Les tailles maximales et la forme des montants sont validées avant tout
   * accès réseau. Une réponse de tax-engine n'est jamais considérée valide
   * avant d'avoir passé le schéma strict et ses invariants de comptage.
   *
   * @param input Version, formule et scénarios persistés dans NestJS.
   * @param correlationId UUID de traçabilité transmis à FastAPI.
   * @param idempotencyKey Clé stable de l'action de validation; une valeur
   *   UUID est générée si l'appelant n'en fournit pas.
   * @returns La réponse entièrement validée du moteur.
   * @throws BadRequestException si l'entrée n'est pas conforme au contrat.
   * @throws PayloadTooLargeException si le JSON dépasse 512 KiB.
   * @throws ServiceUnavailableException en cas d'échec réseau, timeout ou 5xx.
   * @throws UnprocessableEntityException si le moteur ne peut évaluer la
   *   formule ou ses entrées.
   * @throws BadGatewayException en cas de refus distant inattendu ou de
   *   réponse incompatible.
   */
  async runTestCases(
    input: RunTaxRuleTestCasesRequest,
    correlationId: string,
    idempotencyKey: string = randomUUID(),
  ): Promise<RunTaxRuleTestCasesResponse> {
    const validatedInput = RunTaxRuleTestCasesRequestSchema.safeParse(input);
    if (!validatedInput.success) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/tax-engine-request-invalid',
        title: 'Demande de validation fiscale invalide',
        status: 400,
        code: 'tax_engine.request_invalid',
      });
    }
    if (idempotencyKey.length < 8 || idempotencyKey.length > 120) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/tax-engine-idempotency-key-invalid',
        title: 'Clé d’idempotence invalide',
        status: 400,
        code: 'tax_engine.idempotency_key_invalid',
      });
    }

    const pathname = '/v1/run-test-cases';
    const rawBody = Buffer.from(JSON.stringify(validatedInput.data), 'utf8');
    if (rawBody.byteLength > TAX_ENGINE_MAX_REQUEST_BYTES) {
      throw new PayloadTooLargeException({
        type: 'https://guc.cm/errors/tax-engine-request-too-large',
        title: 'Lot de tests trop volumineux',
        status: 413,
        detail: 'Le lot dépasse la limite de taille documentée par tax-engine.',
        code: 'tax_engine.request_too_large',
      });
    }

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
        signal: AbortSignal.timeout(TAX_ENGINE_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        `FastAPI tax-engine unavailable (correlation=${correlationId}, cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
      );
      throw new ServiceUnavailableException(
        'Le moteur de validation fiscale est temporairement indisponible.',
      );
    }

    if (!response.ok) {
      this.logger.warn(
        `FastAPI tax-engine rejected request (status=${response.status}, correlation=${correlationId}).`,
      );
      if (response.status >= 500) {
        throw new ServiceUnavailableException(
          'Le moteur de validation fiscale est temporairement indisponible.',
        );
      }
      if (response.status === 422) {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/tax-engine-rule-invalid',
          title: 'Règle ou scénarios non évaluables',
          status: 422,
          detail:
            'Le moteur refuse la formule ou les entrées de ce jeu de règles.',
          code: 'tax_engine.rule_invalid',
        });
      }
      throw new BadGatewayException(
        'Le moteur de validation fiscale a refusé la requête.',
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      this.logger.error(
        `FastAPI tax-engine returned invalid JSON (correlation=${correlationId}, cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
      );
      throw this.invalidResponse();
    }

    const parsed = RunTaxRuleTestCasesResponseSchema.safeParse(body);
    if (
      !parsed.success ||
      parsed.data.ruleVersion !== validatedInput.data.ruleVersion ||
      parsed.data.total !== validatedInput.data.testCases.length ||
      parsed.data.results.some((result) => {
        const expected = validatedInput.data.testCases.find(
          (testCase) => testCase.name === result.name,
        );
        return !expected || expected.expected.amount !== result.expectedAmount;
      }) ||
      new Set(parsed.data.results.map((result) => result.name)).size !==
        parsed.data.results.length
    ) {
      this.logger.error(
        `FastAPI tax-engine returned an incompatible response (correlation=${correlationId}).`,
      );
      throw this.invalidResponse();
    }
    return parsed.data;
  }

  /**
   * Évalue une formule fiscale structurée sans effet de bord distant.
   *
   * Le JSON exact est signé en HMAC-SHA256, limité à la taille maximale
   * documentée et transmis avec les clés de corrélation et d'idempotence.
   * Les résultats sont validés strictement avant d'être remis au UseCase;
   * ils ne sont ni officiels ni persistés par tax-engine.
   *
   * @param input Version de règle, formule publiée et entrées numériques
   * validées.
   * @param correlationId Identifiant de traçabilité de la requête.
   * @param idempotencyKey Clé stable de l'action; un UUID est généré par
   * défaut si elle n'est pas fournie.
   * @returns Montant arrondi à deux décimales et explication ordonnée.
   * @throws BadRequestException si l'entrée ou la clé est invalide.
   * @throws PayloadTooLargeException si le JSON dépasse 512 KiB.
   * @throws ServiceUnavailableException si la requête réseau échoue, expire
   * ou si tax-engine répond 5xx.
   * @throws UnprocessableEntityException si la formule ou les entrées ne
   * peuvent être évaluées.
   * @throws BadGatewayException si le service refuse autrement ou retourne
   * un corps incompatible.
   */
  async calculate(
    input: CalculateTaxRequest,
    correlationId: string,
    idempotencyKey: string = randomUUID(),
  ): Promise<CalculateTaxResponse> {
    const validatedInput = CalculateTaxRequestSchema.safeParse(input);
    if (!validatedInput.success) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/tax-engine-request-invalid',
        title: 'Demande de calcul fiscal invalide',
        status: 400,
        code: 'tax_engine.request_invalid',
      });
    }
    if (idempotencyKey.length < 8 || idempotencyKey.length > 120) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/tax-engine-idempotency-key-invalid',
        title: 'Clé d’idempotence invalide',
        status: 400,
        code: 'tax_engine.idempotency_key_invalid',
      });
    }

    const pathname = '/v1/calculate';
    const rawBody = Buffer.from(JSON.stringify(validatedInput.data), 'utf8');
    if (rawBody.byteLength > TAX_ENGINE_MAX_REQUEST_BYTES) {
      throw new PayloadTooLargeException({
        type: 'https://guc.cm/errors/tax-engine-request-too-large',
        title: 'Demande de calcul trop volumineuse',
        status: 413,
        detail:
          'La demande dépasse la limite de taille documentée par tax-engine.',
        code: 'tax_engine.request_too_large',
      });
    }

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
        signal: AbortSignal.timeout(TAX_ENGINE_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        `FastAPI tax-engine unavailable (correlation=${correlationId}, cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
      );
      throw new ServiceUnavailableException(
        'Le moteur de calcul fiscal est temporairement indisponible.',
      );
    }

    if (!response.ok) {
      this.logger.warn(
        `FastAPI tax-engine rejected calculation (status=${response.status}, correlation=${correlationId}).`,
      );
      if (response.status >= 500) {
        throw new ServiceUnavailableException(
          'Le moteur de calcul fiscal est temporairement indisponible.',
        );
      }
      if (response.status === 422) {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/tax-engine-input-invalid',
          title: 'Formule ou entrées de calcul invalides',
          status: 422,
          detail: 'Le moteur ne peut pas évaluer cette formule et ses entrées.',
          code: 'tax_engine.calculation_invalid',
        });
      }
      throw new BadGatewayException(
        'Le moteur de calcul fiscal a refusé la requête.',
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      this.logger.error(
        `FastAPI tax-engine returned invalid calculation JSON (correlation=${correlationId}, cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
      );
      throw this.invalidResponse();
    }

    const parsed = CalculateTaxResponseSchema.safeParse(body);
    if (
      !parsed.success ||
      parsed.data.ruleVersion !== validatedInput.data.ruleVersion
    ) {
      this.logger.error(
        `FastAPI tax-engine returned an incompatible calculation (correlation=${correlationId}).`,
      );
      throw this.invalidResponse();
    }
    return parsed.data;
  }

  private invalidResponse(): BadGatewayException {
    return new BadGatewayException({
      type: 'https://guc.cm/errors/tax-engine-response-invalid',
      title: 'Réponse de validation fiscale incompatible',
      status: 502,
      detail:
        'La réponse du moteur ne respecte pas le contrat attendu; aucune publication n’a été effectuée.',
      code: 'tax_engine.response_invalid',
    });
  }
}

/**
 * Rôle : Trois adaptateurs d'intégration SMS transactionnel
 * (`messaging.sms.send`). Chacun implémente le contrat
 * `IntegrationAdapter` (collect, status, verifySignature) et est
 * enregistré dans le token `INTEGRATION_ADAPTERS` (fourni par
 * `SmsGatewayModule`).
 *
 * ⚠️ **Trois classes, un fichier** — convention `{slug}.client.ts` du
 *    projet (cf. `fx-rates-provider.client.ts`,
 *    `email-gateway.client.ts`).
 *
 * ⚠️ **V1 = AT + Twilio actifs, Orange SMS stub** — Africa's Talking
 *    et Twilio sont pleinement fonctionnels. Orange SMS retourne
 *    `rejected/unsupported_provider` (provider non seedé en DB).
 *
 * ⚠️ **Séparation mapper/client** — toute transformation de payload
 *    est dans `sms-gateway.mapper.ts` (`toAfricasTalkingForm`,
 *    `toTwilioForm`, `fromAfricasTalkingEvent`, `fromTwilioEvent`,
 *    `mapInboundEvent`, `normalizeHttpStatus`,
 *    `extractIntegrationError`). Ce fichier ne fait que :
 *      - construire les URLs (`buildUrl`) ;
 *      - parser les secrets (`parseSecretReference`) ;
 *      - valider la forme du payload GUC (`isGucSmsPayload`) ;
 *      - exécuter les requêtes HTTP (`fetchText`) ;
 *      - implémenter les méthodes du contrat `IntegrationAdapter`.
 *
 * ⚠️ **Différence avec email — webhook signature** :
 *      - **Africa's Talking** : AUCUNE signature standardisée.
 *        `verifySignature` retourne TOUJOURS `true`. Le webhook
 *        controller DOIT filtrer les IP source contre les ranges
 *        publiés par AT (`52.15.0.0/16`, `18.132.0.0/14`,
 *        `35.176.0.0/13` — voir status page). Aucune alternative
 *        cryptographique — c'est le modèle AT.
 *      - **Twilio** : HMAC-SHA1 signé. `verifySignature` lit
 *        `headers['x-webhook-url']` (clé **synthétique** injectée par
 *        le controller) + le body form-urlencoded parsé + `authToken`
 *        → HMAC-SHA1 → base64 → compare au `X-Twilio-Signature`.
 *        Le controller DOIT injecter l'URL avant l'appel (voir
 *        JSDoc Twilio plus bas).
 *
 * ⚠️ **`status()` fonctionne pour Twilio** — contrairement à
 *    SendGrid email, Twilio expose `GET /Messages/{sid}.json` qui
 *    retourne le statut actuel. Utilisé par le worker
 *    `sms-reconciler` pour rattraper les webhooks perdus.
 *    Africa's Talking n'a PAS d'endpoint équivalent — `status()`
 *    retourne `rejected/not_supported`.
 *
 * ⚠️ **Provider Reference** :
 *      - AT → `messageId` (`ATXid_xxx`, retourné par `collect`) ;
 *      - Twilio → `sid` (`SMxxx`, retourné par `collect`).
 *    Le webhook controller stocke cette référence et peut rappeler
 *    `status()` (Twilio) ou chercher l'événement de delivery (AT).
 *
 * Dépend de :
 *   - `../integration-adapter.js` (types du contrat)
 *   - `./sms-gateway.mapper.js` (toAfricasTalkingForm,
 *     toTwilioForm, type GucSmsPayload)
 *   - `@nestjs/common` (`Injectable`, `Logger`)
 *   - `node:crypto` (`createHmac`, `timingSafeEqual` pour Twilio)
 *   - Native `fetch` (Node 18+)
 *
 * Ressources DB touchées : AUCUNE (les adaptateurs ne font que HTTP).
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (tables integration_*)
 *   - `0023_integration_addons` (plans/subscriptions)
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

import {
  SECRET_RESOLVER,
  type SecretResolver,
} from '../../common/secrets/secret-resolver.js';
import {
  IntegrationTimeoutError,
  type CollectInput,
  type IntegrationAdapter,
  type IntegrationCapability,
  type IntegrationResult,
  type StatusInput,
} from '../integration-adapter.js';
import {
  toAfricasTalkingForm,
  toTwilioForm,
  type GucSmsPayload,
} from './sms-gateway.mapper.js';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS DE TRANSPORT
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Construit une URL absolue à partir du `baseUrl` de la connexion.
 *
 * @throws Error si `baseUrl` est `null` (config manquante — bug admin)
 */
function buildUrl(baseUrl: string | null, path: string): string {
  if (!baseUrl) {
    throw new Error(
      'integration_connections.base_url is required for SMS providers',
    );
  }
  return baseUrl.replace(/\/+$/, '') + path;
}

/**
 * Garde de type runtime — vérifie qu'un `unknown` est un
 * `GucSmsPayload` suffisamment formé.
 *
 * ⚠️ **Validation légère** — vérifie `to` (format E.164) et `message`
 *    (non vide). Les autres champs sont optionnels. La validation
 *    complète est côté use-case (`SendSmsUseCase` — Zod schema).
 */
function isGucSmsPayload(raw: unknown): raw is GucSmsPayload {
  if (typeof raw !== 'object' || raw === null) return false;
  const p = raw as Record<string, unknown>;
  if (typeof p.to !== 'string') return false;
  if (!/^\+[1-9][0-9]{7,14}$/.test(p.to)) return false;
  if (typeof p.message !== 'string' || p.message.length === 0) return false;
  return true;
}

/**
 * Parse le `secretReference` d'une connexion SMS — chaîne JSON `{ ... }`
 * avec des champs variant par provider.
 *
 * ⚠️ **Format attendu** — chaîne JSON valide :
 *    - **AT** : `{ "apiKey": "...", "username": "...", "senderId": "GUC" }` ;
 *    - **Twilio** : `{ "accountSid": "AC...", "authToken": "...", "fromNumber": "+237..." }`.
 *
 * ⚠️ **Fallback legacy** — si la chaîne n'est pas du JSON, on la traite
 *    comme `apiKey` brute (pour AT legacy). Twilio ne peut pas
 *    fonctionner sans le JSON (besoin de `accountSid` + `authToken`).
 *
 * @returns Objet partiel — clés absentes = `null`.
 */
function parseSecretReference(raw: string | null): {
  apiKey: string | null;
  username: string | null;
  accountSid: string | null;
  authToken: string | null;
  senderId: string | null;
  fromNumber: string | null;
} {
  const empty = {
    apiKey: null,
    username: null,
    accountSid: null,
    authToken: null,
    senderId: null,
    fromNumber: null,
  };
  if (!raw) return empty;

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return empty;
    const p = parsed as Record<string, unknown>;
    return {
      apiKey: typeof p.apiKey === 'string' ? p.apiKey : null,
      username: typeof p.username === 'string' ? p.username : null,
      accountSid: typeof p.accountSid === 'string' ? p.accountSid : null,
      authToken: typeof p.authToken === 'string' ? p.authToken : null,
      senderId: typeof p.senderId === 'string' ? p.senderId : null,
      fromNumber: typeof p.fromNumber === 'string' ? p.fromNumber : null,
    };
  } catch {
    // Fallback legacy — string brute = apiKey (AT uniquement).
    return { ...empty, apiKey: raw };
  }
}

/**
 * Envoie une requête HTTP (GET ou POST) et respecte strictement
 * l'`AbortSignal`.
 *
 * ⚠️ **Discriminated union STRICTE sur `ok`** — le retour est soit
 *    `{ ok: true; httpStatus; body }`, soit
 *    `{ ok: false; httpStatus; error }`. Le champ `error` **n'existe
 *    pas** sur le succès, et `body` **n'existe pas** sur l'échec.
 *    TypeScript narrow correctement après `if (!fetched.ok) return`,
 *    donc les callers peuvent accéder à `fetched.body` en toute
 *    sécurité.
 *
 * ⚠️ **Pourquoi pas `ok: boolean` dans un objet unique** — un
 *    retour `{ ok: response.status >= 200 && ... }` produit
 *    `ok: boolean`, ce qui n'est PAS assignable à
 *    `{ ok: true } | { ok: false }`. Le narrowing TS nécessite un
 *    **literal** (`true`/`false`) sur chaque branche — donc on
 *    doit séparer les 2 `return` via un `if`.
 *
 * ⚠️ **`error` inclut un slice du body (500 chars max)** — les
 *    providers SMS renvoient souvent l'erreur précise dans le body
 *    (ex. Twilio `{ code: 21610, message: 'Attempt to send to
 *    unsubscribed recipient' }`). Sans ce slice, l'erreur loggée
 *    serait juste `HTTP 400` — inutile pour le debug.
 *    Limité à 500 chars pour éviter le log spam (un body 5xx peut
 *    contenir une stack trace de 50 Ko).
 *
 * ⚠️ **`AbortError` → `IntegrationTimeoutError`** — conversion
 *    explicite pour que `RouteExecutor` classe correctement en
 *    `timeout` (au lieu de `network_error`). Cohérent avec email.
 *
 * ⚠️ **Timeout hard 30 s** — les providers SMS sont généralement
 *    rapides (< 2 s). 30 s est une borne haute pour les réseaux
 *    instables (mobile, 3G).
 */
async function fetchText(
  url: string,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body: string | null,
  signal: AbortSignal,
  providerCode: string,
): Promise<
  | { ok: true; httpStatus: number; body: string }
  | { ok: false; httpStatus: number; error: string }
> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new IntegrationTimeoutError(providerCode, 0);
    }
    return {
      ok: false,
      httpStatus: 0,
      error: (err as Error).message,
    };
  }

  const text = await response.text();

  // ⚠️ **2 returns distincts** — indispensable pour que TS narrow
  //    `ok` à `true` | `false` (literal types). Un retour unique
  //    avec `ok: boolean` casserait toute la discriminated union.
  if (response.status >= 200 && response.status < 300) {
    return {
      ok: true,
      httpStatus: response.status,
      body: text,
    };
  }

  return {
    ok: false,
    httpStatus: response.status,
    error: `HTTP ${response.status}: ${text.slice(0, 500)}`,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// AFRICA'S TALKING — V1 (actif)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur Africa's Talking.
 *
 * Source : `POST {baseUrl}/version1/messaging`
 * Auth : `apiKey` header + `username` body (form-urlencoded).
 * Format : JSON (response).
 * Webhook : form-urlencoded, NON signé → IP whitelist obligatoire.
 */
@Injectable()
export class AfricasTalkingAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(AfricasTalkingAdapter.name);

  constructor(
    @Inject(SECRET_RESOLVER)
    private readonly secretResolver: SecretResolver,
  ) {}

  readonly providerCode = 'africas_talking';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'messaging.sms.send', mode: 'live' },
  ];

  /**
   * Envoie un SMS via `POST /version1/messaging`.
   *
   * ⚠️ **Form-urlencoded** — obligatoire côté AT (pas JSON).
   *
   * ⚠️ **Réponse HTTP 201** avec body JSON :
   *    ```json
   *    {
   *      "SMSMessageData": {
   *        "Message": "Sent to 1/1 Total Cost: XAF 25",
   *        "Recipients": [{
   *          "statusCode": 101,
   *          "status": "Success",
   *          "number": "+237655000000",
   *          "cost": "XAF 25",
   *          "messageId": "ATXid_abc123"
   *        }]
   *      }
   *    }
   *    ```
   *
   * ⚠️ **Status codes AT** :
   *      - `100` = Processed (queued) ;
   *      - `101` = Sent (accepté par l'opérateur) ;
   *      - `102` = Queued (nouveau format) ;
   *      - `4xx` = Invalid → `rejected` ;
   *      - `5xx` = Provider error → `failed` (retry).
   *
   * ⚠️ **`providerReference` = `messageId`** — corrélation avec les
   *    delivery reports webhook (champ `id`).
   */
  async collect(input: CollectInput): Promise<IntegrationResult> {
    const secretReference = input.context.connection.secretReference;
    const secret = parseSecretReference(
      secretReference
        ? await this.secretResolver.resolve(secretReference)
        : null,
    );

    if (!secret.apiKey) {
      this.logger.warn("Africa's Talking — API key absente");
      return {
        status: 'rejected',
        error: {
          code: 'missing_api_key',
          message: "Africa's Talking requires apiKey in secret_reference",
        },
      };
    }
    if (!secret.username) {
      this.logger.warn("Africa's Talking — username absent");
      return {
        status: 'rejected',
        error: {
          code: 'missing_username',
          message: "Africa's Talking requires username in secret_reference",
        },
      };
    }

    if (!isGucSmsPayload(input.payload)) {
      this.logger.warn("Africa's Talking — payload non conforme");
      return {
        status: 'rejected',
        error: {
          code: 'invalid_payload',
          message: 'Payload must include valid `to` (E.164) and `message`',
        },
      };
    }

    const form = toAfricasTalkingForm(
      input.payload,
      secret.username,
      secret.senderId,
    );
    const formBody = new URLSearchParams(form).toString();
    const url = buildUrl(
      input.context.connection.baseUrl,
      '/version1/messaging',
    );

    const fetched = await fetchText(
      url,
      'POST',
      {
        apiKey: secret.apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      formBody,
      input.signal,
      this.providerCode,
    );

    if (!fetched.ok) {
      const isClientError =
        fetched.httpStatus >= 400 && fetched.httpStatus < 500;
      this.logger.warn(
        `Africa's Talking rejeté (status=${fetched.httpStatus}): ${fetched.error}`,
      );
      return {
        status: isClientError ? 'rejected' : 'failed',
        error: {
          code: isClientError ? 'provider_rejected' : 'network_or_server_error',
          message: fetched.error,
          httpStatus: fetched.httpStatus,
        },
      };
    }

    let json: {
      SMSMessageData?: {
        Message?: string;
        Recipients?: Array<{
          statusCode?: number;
          status?: string;
          number?: string;
          cost?: string;
          messageId?: string;
        }>;
      };
    };
    try {
      json = JSON.parse(fetched.body);
    } catch {
      this.logger.warn("Africa's Talking — JSON response invalide");
      return {
        status: 'rejected',
        error: {
          code: 'malformed_response',
          message: "Africa's Talking returned invalid JSON",
        },
      };
    }

    const recipient = json.SMSMessageData?.Recipients?.[0];
    if (!recipient) {
      this.logger.warn("Africa's Talking — réponse sans recipients");
      return {
        status: 'rejected',
        error: {
          code: 'empty_recipients',
          message: "Africa's Talking response contains no recipients",
        },
      };
    }

    const statusCode = recipient.statusCode ?? 0;
    const messageId = recipient.messageId;

    if ([100, 101, 102].includes(statusCode) && messageId) {
      this.logger.log(
        `Africa's Talking accepté (message_id=${messageId}, to=${input.payload.to})`,
      );
      return {
        status: 'confirmed',
        providerReference: messageId,
        metadata: {
          atStatusCode: statusCode,
          atStatus: recipient.status || null,
          cost: recipient.cost || null,
        },
      };
    }

    this.logger.warn(
      `Africa's Talking rejeté (status_code=${statusCode}, status=${recipient.status})`,
    );
    return {
      status: 'rejected',
      error: {
        code: 'provider_rejected',
        message: recipient.status || `Status code ${statusCode}`,
      },
    };
  }

  /**
   * Africa's Talking n'a PAS d'endpoint « statut par messageId ».
   * Le statut est asynchrone (delivery reports webhook).
   *
   * ⚠️ **Limitation** — le worker `sms-reconciler` ne peut PAS
   *    rattraper les webhooks perdus pour AT. En cas de doute, le
   *    use-case peut envoyer un SMS de test, ou vérifier via le
   *    dashboard AT.
   */
  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message:
          "Africa's Talking has no message status endpoint — delivery reports arrive via webhook",
      },
    };
  }

  /**
   * Africa's Talking ne signe PAS ses webhooks.
   *
   * ⚠️ **Retourne TOUJOURS `true`** — le webhook controller DOIT
   *    vérifier l'IP source contre les ranges AT publiés :
   *      - `52.15.0.0/16`
   *      - `18.132.0.0/14` (US-East)
   *      - `35.176.0.0/13` (EU-West)
   *    Voir https://status.africastalking.com/ pour la liste à jour.
   *
   * ⚠️ **Pattern obligatoire dans le controller** :
   *    ```typescript
   *    // 1. Vérifier l'IP source
   *    if (!isInATRanges(req.ip)) {
   *      throw new UnauthorizedException({ code: 'sms.webhook.ip_not_whitelisted' });
   *    }
   *    // 2. Appeler verifySignature (retourne toujours true pour AT)
   *    const valid = adapter.verifySignature(rawBody, req.headers, 'unused');
   *    ```
   *
   * ⚠️ **Si AT ajoute un range** — mettre à jour la liste dans le
   *    controller. Documenté dans l'observabilité (log les IP non
   *    whitelistées pour identifier les ranges manquants).
   */
  verifySignature(
    _payload: string | Buffer,
    _headers: Readonly<Record<string, string | string[] | undefined>>,
    _secret: string,
  ): boolean {
    // Africa's Talking ne signe pas. IP whitelist côté controller.
    return true;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// TWILIO — V1 (actif)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur Twilio.
 *
 * Source : `POST {baseUrl}/2010-04-01/Accounts/{AccountSid}/Messages.json`
 * Auth : Basic (`base64(AccountSid:AuthToken)`).
 * Format : JSON.
 * Webhook : form-urlencoded + `X-Twilio-Signature` HMAC-SHA1.
 */
@Injectable()
export class TwilioAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(TwilioAdapter.name);

  constructor(
    @Inject(SECRET_RESOLVER)
    private readonly secretResolver: SecretResolver,
  ) {}

  readonly providerCode = 'twilio';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'messaging.sms.send', mode: 'live' },
  ];

  /**
   * Envoie un SMS via `POST /2010-04-01/Accounts/{Sid}/Messages.json`.
   *
   * ⚠️ **Content-Type** — Twilio exige `application/x-www-form-urlencoded`.
   *
   * ⚠️ **Réponse HTTP 201** avec body JSON :
   *    ```json
   *    { "sid": "SMxxx", "status": "queued", ... }
   *    ```
   *
   * ⚠️ **Status `queued`** — Twilio a accepté, l'envoi réel est
   *    asynchrone. Les statuts réels (`sent`, `delivered`, `failed`)
   *    arrivent par webhook `StatusCallback`.
   *
   * ⚠️ **`providerReference` = `sid`** — utilisé par le webhook
   *    controller (champ `MessageSid`) et par `status(sid)`.
   */
  async collect(input: CollectInput): Promise<IntegrationResult> {
    const secretReference = input.context.connection.secretReference;
    const secret = parseSecretReference(
      secretReference
        ? await this.secretResolver.resolve(secretReference)
        : null,
    );

    if (!secret.accountSid || !secret.authToken) {
      this.logger.warn('Twilio — accountSid ou authToken absent');
      return {
        status: 'rejected',
        error: {
          code: 'missing_credentials',
          message: 'Twilio requires accountSid + authToken in secret_reference',
        },
      };
    }

    if (!secret.fromNumber) {
      this.logger.warn('Twilio — fromNumber absent');
      return {
        status: 'rejected',
        error: {
          code: 'missing_from_number',
          message: 'Twilio requires fromNumber in secret_reference',
        },
      };
    }

    if (!isGucSmsPayload(input.payload)) {
      this.logger.warn('Twilio — payload non conforme');
      return {
        status: 'rejected',
        error: {
          code: 'invalid_payload',
          message: 'Payload must include valid `to` (E.164) and `message`',
        },
      };
    }

    const form = toTwilioForm(input.payload, secret.fromNumber);
    const formBody = new URLSearchParams(form).toString();
    const url = buildUrl(
      input.context.connection.baseUrl,
      `/2010-04-01/Accounts/${secret.accountSid}/Messages.json`,
    );
    const basicAuth = Buffer.from(
      `${secret.accountSid}:${secret.authToken}`,
      'utf8',
    ).toString('base64');

    const fetched = await fetchText(
      url,
      'POST',
      {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      formBody,
      input.signal,
      this.providerCode,
    );

    if (!fetched.ok) {
      const isClientError =
        fetched.httpStatus >= 400 && fetched.httpStatus < 500;
      this.logger.warn(
        `Twilio rejeté (status=${fetched.httpStatus}): ${fetched.error}`,
      );
      return {
        status: isClientError ? 'rejected' : 'failed',
        error: {
          code: isClientError ? 'provider_rejected' : 'network_or_server_error',
          message: fetched.error,
          httpStatus: fetched.httpStatus,
        },
      };
    }

    let json: {
      sid?: string;
      status?: string;
      error_code?: number | null;
      error_message?: string | null;
    };
    try {
      json = JSON.parse(fetched.body);
    } catch {
      this.logger.warn('Twilio — JSON response invalide');
      return {
        status: 'rejected',
        error: {
          code: 'malformed_response',
          message: 'Twilio returned invalid JSON',
        },
      };
    }

    const sid = json.sid;
    const status = json.status;

    if (!sid) {
      return {
        status: 'rejected',
        error: {
          code: 'missing_sid',
          message: 'Twilio response is missing `sid`',
        },
      };
    }

    if (status === 'queued' || status === 'accepted') {
      this.logger.log(`Twilio accepté (sid=${sid}, to=${input.payload.to})`);
      return {
        status: 'confirmed',
        providerReference: sid,
        metadata: { twilioStatus: status },
      };
    }

    this.logger.warn(
      `Twilio rejeté (status=${status}, error_code=${json.error_code ?? 'none'})`,
    );
    return {
      status: 'rejected',
      error: {
        code: json.error_code
          ? `twilio_${json.error_code}`
          : 'provider_rejected',
        message: json.error_message || `Status: ${status}`,
      },
    };
  }

  /**
   * Récupère le statut courant d'un message via
   * `GET /2010-04-01/Accounts/{Sid}/Messages/{MessageSid}.json`.
   *
   * ⚠️ **Utile pour le worker `sms-reconciler`** — rattraper les
   *    webhooks perdus. AT ne permet pas ça, Twilio oui.
   *
   * ⚠️ **Mapping statuts Twilio → `IntegrationStatus`** :
   *      - `queued` / `accepted` / `sending` / `sent` → `pending` ;
   *      - `delivered` → `confirmed` ;
   *      - `undelivered` / `failed` → `rejected` (pas de retry) ;
   *      - autres → `pending`.
   */
  async status(input: StatusInput): Promise<IntegrationResult> {
    const secretReference = input.context.connection.secretReference;
    const secret = parseSecretReference(
      secretReference
        ? await this.secretResolver.resolve(secretReference)
        : null,
    );

    if (!secret.accountSid || !secret.authToken) {
      return {
        status: 'rejected',
        error: {
          code: 'missing_credentials',
          message: 'Twilio requires accountSid + authToken',
        },
      };
    }

    const url = buildUrl(
      input.context.connection.baseUrl,
      `/2010-04-01/Accounts/${secret.accountSid}/Messages/${input.providerReference}.json`,
    );
    const basicAuth = Buffer.from(
      `${secret.accountSid}:${secret.authToken}`,
      'utf8',
    ).toString('base64');

    const fetched = await fetchText(
      url,
      'GET',
      {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json',
      },
      null,
      input.signal,
      this.providerCode,
    );

    if (!fetched.ok) {
      return {
        status: 'failed',
        error: {
          code: 'status_fetch_failed',
          message: `HTTP ${fetched.httpStatus} from Twilio status endpoint`,
          httpStatus: fetched.httpStatus,
        },
      };
    }

    let json: { status?: string };
    try {
      json = JSON.parse(fetched.body);
    } catch {
      return {
        status: 'failed',
        error: {
          code: 'malformed_response',
          message: 'Twilio status response is invalid JSON',
        },
      };
    }

    const status = json.status ?? 'unknown';
    if (status === 'delivered') {
      return { status: 'confirmed', metadata: { twilioStatus: status } };
    }
    if (status === 'undelivered' || status === 'failed') {
      return {
        status: 'rejected',
        error: { code: 'delivery_failed', message: `Twilio: ${status}` },
      };
    }
    return { status: 'pending', metadata: { twilioStatus: status } };
  }

  /**
   * Vérifie la signature HMAC-SHA1 d'un webhook Twilio.
   *
   * **Algorithme** (Twilio standard) :
   *   1. Récupérer `X-Twilio-Signature` (header, base64).
   *   2. Récupérer `x-webhook-url` (header synthétique injecté par
   *      le controller avec l'URL absolue du POST).
   *   3. Parser `payload` (form-urlencoded) en objet `{ key: value }`.
   *   4. Construire `signedString = url + sortedKeys.map(k => k + val).join('')`.
   *   5. HMAC-SHA1 (`authToken`), base64.
   *   6. Comparer (constant-time) avec `X-Twilio-Signature`.
   *
   * ⚠️ **`secret` = `authToken`** — Twilio utilise la même clé pour
   *    Basic Auth ET webhook signature.
   *
   * ⚠️ **`x-webhook-url` OBLIGATOIRE** — le controller DOIT l'injecter
   *    avant d'appeler `verifySignature` :
   *    ```typescript
   *    const fullUrl = `${config.get('http.publicUrl')}${req.originalUrl}`;
   *    const headersWithUrl = { ...req.headers, 'x-webhook-url': fullUrl };
   *    const valid = adapter.verifySignature(req.rawBody, headersWithUrl, authToken);
   *    ```
   *
   * ⚠️ **Constant-time** — `timingSafeEqual` sur les buffers. Pas de
   *    timing leak sur HMAC.
   */
  verifySignature(
    payload: string | Buffer,
    headers: Readonly<Record<string, string | string[] | undefined>>,
    secret: string,
  ): boolean {
    try {
      if (!secret) return false;

      const signatureHeader = headers['x-twilio-signature'];
      const urlHeader = headers['x-webhook-url'];

      const signature =
        typeof signatureHeader === 'string'
          ? signatureHeader
          : Array.isArray(signatureHeader)
            ? signatureHeader[0]
            : undefined;
      const url =
        typeof urlHeader === 'string'
          ? urlHeader
          : Array.isArray(urlHeader)
            ? urlHeader[0]
            : undefined;

      if (!signature || !url) {
        this.logger.warn(
          'Twilio webhook — signature ou x-webhook-url manquant',
        );
        return false;
      }

      const payloadStr =
        typeof payload === 'string' ? payload : payload.toString('utf8');
      const params = new URLSearchParams(payloadStr);
      const sortedKeys = Array.from(params.keys()).sort();

      let signedString = url;
      for (const key of sortedKeys) {
        signedString += key + (params.get(key) ?? '');
      }

      const expectedSignature = createHmac('sha1', secret)
        .update(signedString, 'utf8')
        .digest('base64');

      const providedBuf = Buffer.from(signature, 'utf8');
      const expectedBuf = Buffer.from(expectedSignature, 'utf8');

      if (providedBuf.length !== expectedBuf.length) return false;

      const valid = timingSafeEqual(providedBuf, expectedBuf);

      if (!valid) {
        this.logger.warn('Twilio webhook — signature invalide');
      }
      return valid;
    } catch (err) {
      this.logger.warn(
        `Twilio signature verification error: ${(err as Error).message}`,
      );
      return false;
    }
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// ORANGE SMS — V2 (stub V1)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur Orange SMS API (V2 — stub V1).
 *
 * ⚠️ **V1 — non implémenté** — pas de provider seedé dans
 *    `integration_providers`. Le stub existe pour que la route soit
 *    résolvable si un admin l'ajoute en DB, et pour que le sync
 *    loggue `rejected/unsupported_provider` proprement.
 *
 * ⚠️ **V2 — implémentation** — Orange SMS API utilise OAuth2
 *    `client_credentials` (token `Bearer`), endpoint
 *    `POST /smsmessaging/v1/outbound/{senderAddress}/requests`.
 */
@Injectable()
export class OrangeSmsAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(OrangeSmsAdapter.name);

  readonly providerCode = 'orange_sms';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'messaging.sms.send', mode: 'live' },
  ];

  async collect(_input: CollectInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'unsupported_provider',
        message:
          "Orange SMS integration is not implemented in V1 — use Africa's Talking or Twilio",
      },
    };
  }

  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message: 'Orange SMS events arrive via webhook, not status polling',
      },
    };
  }

  verifySignature(
    _payload: string | Buffer,
    _headers: Readonly<Record<string, string | string[] | undefined>>,
    _secret: string,
  ): boolean {
    return false;
  }
}

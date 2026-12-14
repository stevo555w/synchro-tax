/**
 * Rôle : Trois adaptateurs d'intégration email transactionnel
 * (`messaging.email.send`). Chacun implémente le contrat
 * `IntegrationAdapter` (collect, status, verifySignature) et est
 * enregistré dans le token `INTEGRATION_ADAPTERS` (fourni par
 * `EmailGatewayModule`).
 *
 * ⚠️ **Trois classes, un fichier** — convention `{slug}.client.ts` du
 *    projet (cf. `fx-rates-provider.client.ts` → 3 classes). Pas
 *    d'éclatement : les trois partagent le mapper
 *    (`email-gateway.mapper.ts`) et la même capacité.
 *
 * ⚠️ **V1 = SendGrid + Mailgun actifs, Resend stub** — SendGrid est
 *    pleinement fonctionnel (POST `/v3/mail/send` + webhook ECDSA
 *    P-256). Mailgun est pleinement fonctionnel en **production** :
 *    POST `/v3/{domain}/messages` (form-urlencoded OU multipart pour
 *    les pièces jointes) + webhook HMAC-SHA256. Resend reste un
 *    stub (`rejected/unsupported_provider`) pour la V2.
 *
 * ⚠️ **URL source = `context.connection.baseUrl`** — JAMAIS d'URL
 *    hardcodée. L'admin configure le base URL dans
 *    `integration_connections.base_url` (ex.
 *    `https://api.sendgrid.com`, `https://api.mailgun.net`).
 *    L'adaptateur concatène le path provider-spécifique.
 *
 * ⚠️ **API key = `context.connection.secretReference`** — cette
 *    valeur est un **JSON stringifié** contenant les credentials
 *    provider-spécifiques :
 *      - SendGrid : `{ apiKey, defaultFrom?, webhookPublicKey? }`
 *      - Mailgun  : `{ apiKey, domain, defaultFrom?, webhookSigningKey? }`
 *    Le résolveur Vault renvoie le plaintext JSON, l'adaptateur le
 *    parse et applique `defaultFrom` si le payload omet son
 *    expéditeur. Les clés webhook (`webhookPublicKey` /
 *    `webhookSigningKey`) sont consommées par le **controller
 *    webhook** (pas par l'adaptateur `collect()`).
 *
 * Le JSON du secret est d'abord résolu depuis Supabase Vault par le service
 * commun, puis parsé par l'adaptateur. Le plaintext n'est jamais persisté
 * dans `integration_connections`.
 *
 * ⚠️ **`status()` = `rejected not_supported`** — SendGrid v3 et
 *    Mailgun n'ont pas d'endpoint « statut par message-id »
 *    synchrone. Le statut est asynchrone, transmis par **webhook**.
 *    Un `collect()` réussi renvoie juste le `providerReference`
 *    (`X-Message-Id` SendGrid, `id` Mailgun). Les événements
 *    `delivered` / `bounce` / `opened` arrivent plus tard par
 *    webhook — c'est le controller
 *    `email-gateway.webhook.controller.ts` qui les traite.
 *
 * ⚠️ **`verifySignature()` — 2 algorithmes distincts** :
 *      - **SendGrid** : ECDSA P-256 (asymétrique). Clé publique PEM
 *        dans `webhookPublicKey`. Vérification via
 *        `crypto.verify('sha256', signedPayload, publicKeyPem, sig)`.
 *        `signedPayload = <timestamp><rawBody>` (aucun séparateur).
 *      - **Mailgun** : HMAC-SHA256 (symétrique). Clé secrète dans
 *        `webhookSigningKey`. Vérification via
 *        `createHmac('sha256', secret).update(timestamp + token)`.
 *        Signature dans le **body JSON** (`signature.signature`),
 *        pas dans les headers (contrairement à SendGrid).
 *
 * ⚠️ **Idempotency — ni SendGrid ni Mailgun n'en ont** —
 *    contrairement à Stripe (`Idempotency-Key`), les deux providers
 *    n'offrent PAS de mécanisme d'idempotence. Un retry
 *    `RouteExecutor` (timeout, 5xx) peut créer un DOUBLON côté
 *    provider si la 1ʳᵉ requête a en fait réussi. Mitigation :
 *    utiliser `customArgs.correlationId` (SendGrid `custom_args`,
 *    Mailgun `v:correlationId`), et déduper côté GUC via les
 *    événements webhook (`sg_event_id` / `event-data.id`).
 *    Acceptable pour les emails transactionnels (un doublon d'OTP
 *    est bénin, un doublon de facture est masqué côté client par
 *    l'idempotence métier du use-case facture).
 *
 * ⚠️ **Pièces jointes (attachments) — les deux providers les
 *    supportent** :
 *      - **SendGrid** : `attachments[]` dans le body JSON, chaque
 *        pièce jointe a `content` (base64), `filename`, `type`,
 *        `disposition` (`attachment` par défaut, `inline` pour les
 *        images embarquées avec `content_id`).
 *      - **Mailgun** : nécessite un body `multipart/form-data`.
 *        L'adaptateur bascule automatiquement en multipart dès que
 *        `payload.attachments.length > 0`. Chaque pièce jointe est
 *        envoyée dans le champ `attachment` (ou `inline` si
 *        `disposition: 'inline'`, avec `contentId` en filename).
 *    Le mode form-urlencoded reste utilisé quand il n'y a **aucune**
 *    pièce jointe (plus léger, plus rapide).
 *
 * ⚠️ **Rate limits** — SendGrid free tier : 100 emails/jour.
 *    Mailgun sandbox : 100 emails/jour, production : selon plan.
 *    Un `429 rate_limited` retourne `rejected` (pas de retry) — le
 *    `RouteExecutor` passera à la route suivante (fallback queue
 *    si configurée). Le breaker s'ouvre après 5 échecs consécutifs
 *    (voir `integration_health`).
 *
 * Dépend de :
 *   - `../../integrations/integration-adapter.js` (types)
 *   - `./email-gateway.mapper.js` (toSendGridBody, toMailgunBody,
 *     serializeMailgunBody, parseMailgunSendResponse,
 *     normalizeHttpStatus, extractIntegrationError, EmailPayload,
 *     SendGridMailBody, MailgunMessageBody)
 *   - `@nestjs/common` (`Injectable`, `Logger`)
 *   - `node:crypto` (`verify` ECDSA, `createHmac`/`timingSafeEqual`
 *     HMAC, `randomUUID` fallback)
 *   - Native `fetch` (Node 18+)
 *   - Native `FormData` + `Blob` (Node 18+) — pour Mailgun multipart
 *
 * Ressources DB touchées : AUCUNE (l'adaptateur ne fait que HTTP).
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (tables integration_*)
 *   - `0023_integration_addons` (plans/subscriptions — utilisés par
 *     RouteExecutor, pas par l'adapter)
 *   - `0025_integration_secrets_vault` (résolution Vault)
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  verify as cryptoVerify,
  createHmac,
  timingSafeEqual,
} from 'node:crypto';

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
  extractIntegrationError,
  normalizeHttpStatus,
  toSendGridBody,
  toMailgunBody,
  serializeMailgunBody,
  parseMailgunSendResponse,
  type EmailPayload,
  type SendGridMailBody,
  type MailgunMessageBody,
} from './email-gateway.mapper.js';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS PARTAGÉS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Construit une URL absolue à partir du `baseUrl` de la connexion.
 *
 * @throws Error si `baseUrl` est null (config manquante — bug admin,
 *         pas un bug de code : la route devrait être désactivée).
 * @internal
 */
function buildUrl(baseUrl: string | null, path: string): string {
  if (!baseUrl) {
    throw new Error(
      'integration_connections.base_url is required for email providers',
    );
  }
  return baseUrl.replace(/\/+$/, '') + path;
}

/**
 * Garde de type runtime — vérifie qu'un `unknown` est un
 * `EmailPayload` suffisamment formé pour être traité par
 * `toSendGridBody()` / `toMailgunBody()`.
 *
 * ⚠️ **PAS une validation complète** — les mappers valident
 *    les emails destinataire/expéditeur et lèvent si invalides.
 *    Cette garde vérifie juste les champs critiques (to, from,
 *    subject, html) avant d'appeler le mapper.
 *
 * @internal
 */
function isEmailPayload(raw: unknown): raw is EmailPayload {
  if (typeof raw !== 'object' || raw === null) return false;
  const p = raw as Record<string, unknown>;

  if (typeof p.to !== 'object' || p.to === null) return false;
  const to = p.to as Record<string, unknown>;
  if (typeof to.email !== 'string' || to.email.length === 0) return false;

  if (typeof p.from !== 'object' || p.from === null) return false;
  const from = p.from as Record<string, unknown>;
  if (typeof from.email !== 'string' || from.email.length === 0) return false;

  if (typeof p.subject !== 'string') return false;
  if (typeof p.html !== 'string') return false;

  return true;
}

/**
 * Vérifie qu'une valeur est un objet simple exploitable comme payload JSON.
 *
 * @internal
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parse le `secretReference` d'une connexion **SendGrid** comme un
 * JSON `{ apiKey, defaultFrom?, webhookPublicKey? }`.
 *
 * ⚠️ **Format attendu** — chaîne JSON valide :
 *    ```json
 *    {
 *      "apiKey": "SG.xxx.yyy",
 *      "defaultFrom": { "email": "no-reply@guc.cm", "name": "GUC" },
 *      "webhookPublicKey": "-----BEGIN PUBLIC KEY-----\n..."
 *    }
 *    ```
 *
 * ⚠️ **Accepte aussi une string simple** — si le contenu n'est pas
 *    du JSON (legacy config où `secretReference` = l'API key brute),
 *    on traite la chaîne entière comme `apiKey`. Permet une
 *    migration transparente sans changer les connexions existantes.
 *
 * @internal
 */
function parseSendGridReference(raw: string | null): {
  apiKey: string | null;
  defaultFrom: EmailPayload['from'] | null;
  webhookPublicKey: string | null;
} {
  if (!raw) {
    return { apiKey: null, defaultFrom: null, webhookPublicKey: null };
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === 'object' && parsed !== null) {
      const p = parsed as Record<string, unknown>;
      const apiKey = typeof p.apiKey === 'string' ? p.apiKey : null;
      const webhookPublicKey =
        typeof p.webhookPublicKey === 'string' ? p.webhookPublicKey : null;
      const defaultFrom =
        typeof p.defaultFrom === 'string'
          ? { email: p.defaultFrom }
          : isRecord(p.defaultFrom) && typeof p.defaultFrom.email === 'string'
            ? {
                email: p.defaultFrom.email,
                ...(typeof p.defaultFrom.name === 'string'
                  ? { name: p.defaultFrom.name }
                  : {}),
              }
            : null;
      return { apiKey: apiKey || null, defaultFrom, webhookPublicKey };
    }
  } catch {
    // Pas du JSON — fallback sur la string brute ci-dessous.
  }

  return { apiKey: raw, defaultFrom: null, webhookPublicKey: null };
}

/**
 * Parse le `secretReference` d'une connexion **Mailgun** comme un JSON
 * `{ apiKey, domain, defaultFrom?, webhookSigningKey? }`.
 *
 * ⚠️ **Format attendu** — chaîne JSON valide :
 *    ```json
 *    {
 *      "apiKey": "key-xxxx",
 *      "domain": "sandbox708ab...mailgun.org",
 *      "defaultFrom": { "email": "postmaster@sandbox...mailgun.org", "name": "GUC" },
 *      "webhookSigningKey": "xxxx"
 *    }
 *    ```
 *
 * ⚠️ **`domain` obligatoire** — Mailgun construit ses URLs
 *    `/v3/{domain}/messages`. Sans `domain` → `rejected/missing_domain`.
 *    En sandbox, utiliser le domaine `sandbox<uuid>.mailgun.org`
 *    fourni par Mailgun. En prod, un custom domain vérifié.
 *
 * ⚠️ **`webhookSigningKey`** — clé HMAC-SHA256 pour vérifier la
 *    signature des webhooks entrants (`signature.signature` dans
 *    le body). Distincte de l'API key.
 *
 * ⚠️ **Pas de fallback string brute** — contrairement à SendGrid,
 *    on REFUSE un secret non-JSON. Un Mailgun legacy sans `domain`
 *    ne peut pas fonctionner → autant échouer tôt.
 *
 * @internal
 */
function parseMailgunSecret(reference: string | null): {
  apiKey: string | null;
  domain: string | null;
  defaultFrom: EmailPayload['from'] | null;
  webhookSigningKey: string | null;
} {
  if (!reference) {
    return {
      apiKey: null,
      domain: null,
      defaultFrom: null,
      webhookSigningKey: null,
    };
  }

  try {
    const parsed = JSON.parse(reference) as unknown;
    if (typeof parsed !== 'object' || parsed === null) {
      return {
        apiKey: null,
        domain: null,
        defaultFrom: null,
        webhookSigningKey: null,
      };
    }

    const p = parsed as Record<string, unknown>;
    const apiKey = typeof p.apiKey === 'string' ? p.apiKey : null;
    const domain = typeof p.domain === 'string' ? p.domain : null;
    const webhookSigningKey =
      typeof p.webhookSigningKey === 'string' ? p.webhookSigningKey : null;

    const defaultFrom: EmailPayload['from'] | null =
      typeof p.defaultFrom === 'string'
        ? { email: p.defaultFrom }
        : isRecord(p.defaultFrom) && typeof p.defaultFrom.email === 'string'
          ? {
              email: p.defaultFrom.email,
              ...(typeof p.defaultFrom.name === 'string'
                ? { name: p.defaultFrom.name }
                : {}),
            }
          : null;

    return { apiKey, domain, defaultFrom, webhookSigningKey };
  } catch {
    return {
      apiKey: null,
      domain: null,
      defaultFrom: null,
      webhookSigningKey: null,
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HTTP — POST JSON (SendGrid)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Envoie un POST **JSON** (SendGrid) avec respect strict du
 * `AbortSignal` et capture du header `X-Message-Id`.
 *
 * ⚠️ **`AbortError` → `IntegrationTimeoutError`** — conversion
 *    explicite pour que `RouteExecutor` classe en `timeout`.
 *
 * ⚠️ **Body borné à 25 MB** — SendGrid rejette les bodies plus
 *    gros (limite serveur). Pré-vérification pour éviter un
 *    aller-retour inutile.
 *
 * @internal
 */
async function postJson(
  url: string,
  body: unknown,
  apiKey: string,
  signal: AbortSignal,
  providerCode: string,
): Promise<
  | { ok: true; httpStatus: number; messageId: string | null }
  | { ok: false; httpStatus: number; error: IntegrationResult['error'] }
> {
  const bodyStr = JSON.stringify(body);
  if (bodyStr.length > 25 * 1024 * 1024) {
    return {
      ok: false,
      httpStatus: 413,
      error: {
        code: 'payload_too_large',
        message: 'SendGrid payload exceeds 25MB hard limit',
        httpStatus: 413,
      },
    };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: bodyStr,
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new IntegrationTimeoutError(providerCode, 0);
    }
    return {
      ok: false,
      httpStatus: 0,
      error: { code: 'network_error', message: (err as Error).message },
    };
  }

  const httpStatus = response.status;
  const normalized = normalizeHttpStatus(httpStatus);

  if (normalized !== 'confirmed') {
    return {
      ok: false,
      httpStatus,
      error: extractIntegrationError(httpStatus, providerCode),
    };
  }

  const messageId = response.headers.get('x-message-id');
  return { ok: true, httpStatus, messageId: messageId ?? null };
}

// ══════════════════════════════════════════════════════════════════════════════
// HTTP — POST FORM (Mailgun) — form-urlencoded OU multipart
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Envoie un POST **form** (Mailgun) avec respect strict du
 * `AbortSignal` et parsing JSON de la réponse.
 *
 * ⚠️ **Basic auth** — Mailgun utilise `Authorization: Basic
 *    base64("api:<apiKey>")`. Le username est TOUJOURS `"api"`, le
 *    password est l'API key.
 *
 * ⚠️ **2 formats supportés** :
 *      - **`string`** → `Content-Type: application/x-www-form-urlencoded`
 *        posé manuellement. Utilisé quand `payload.attachments` est
 *        vide (plus léger, plus rapide).
 *      - **`FormData`** → `Content-Type` NON posé manuellement. `fetch`
 *        détecte automatiquement et pose
 *        `Content-Type: multipart/form-data; boundary=...`.
 *        **NE PAS poser `Content-Type` manuellement** pour un
 *        `FormData` — sinon le `boundary` manque et Mailgun rejette
 *        en 400. Utilisé quand `payload.attachments.length > 0`.
 *
 * ⚠️ **`AbortError` → `IntegrationTimeoutError`** — cohérent avec
 *    `postJson` pour que `RouteExecutor` classe en `timeout`.
 *
 * ⚠️ **Réponse 200 avec body JSON** — Mailgun renvoie
 *    `200 { id, message }`. Le body est parsé si le statut est
 *    `confirmed` ; sinon on ignore le body (inutile pour l'erreur).
 *
 * @internal
 */
async function postForm(
  url: string,
  body: string | FormData,
  apiKey: string,
  signal: AbortSignal,
  providerCode: string,
): Promise<
  | { ok: true; httpStatus: number; body: unknown }
  | { ok: false; httpStatus: number; error: IntegrationResult['error'] }
> {
  const basicAuth = Buffer.from(`api:${apiKey}`, 'utf8').toString('base64');

  const headers: Record<string, string> = {
    Authorization: `Basic ${basicAuth}`,
    Accept: 'application/json',
  };
  // ⚠️ Content-Type posé UNIQUEMENT pour form-urlencoded.
  // Pour FormData, fetch le pose lui-même avec le boundary.
  if (typeof body === 'string') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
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
      error: { code: 'network_error', message: (err as Error).message },
    };
  }

  const httpStatus = response.status;
  const normalized = normalizeHttpStatus(httpStatus);

  if (normalized !== 'confirmed') {
    return {
      ok: false,
      httpStatus,
      error: extractIntegrationError(httpStatus, providerCode),
    };
  }

  let parsedBody: unknown = null;
  try {
    parsedBody = await response.json();
  } catch {
    parsedBody = null;
  }

  return { ok: true, httpStatus, body: parsedBody };
}

// ══════════════════════════════════════════════════════════════════════════════
// MULTIPART — Construction FormData Mailgun (attachments)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Construit un `FormData` **multipart/form-data** Mailgun à partir
 * d'un `MailgunMessageBody` + des pièces jointes GUC.
 *
 * **Quand est-ce utilisé ?** — Uniquement quand
 * `payload.attachments.length > 0`. Sans pièces jointes, on utilise
 * `serializeMailgunBody()` (form-urlencoded, plus léger).
 *
 * ⚠️ **`fetch` gère le `Content-Type`** — ne PAS poser
 *    `Content-Type: multipart/form-data` manuellement. `fetch`
 *    détecte `FormData` et pose automatiquement le header avec le
 *    `boundary` généré. Un `Content-Type` manuel sans boundary
 *    casse le parsing Mailgun → 400.
 *
 * ⚠️ **Champs Mailgun identiques à `serializeMailgunBody`** —
 *    même logique de préfixes :
 *      - `v:<key>` user variables
 *      - `o:tag` tags (multi-valeurs via `append`)
 *      - `h:<Header-Name>` headers custom
 *      - `o:tracking-opens` / `o:tracking-clicks` tracking
 *
 * ⚠️ **Attachments Mailgun — 2 champs** :
 *      - **`attachment`** — pièce jointe standard (visible dans
 *        le mail comme fichier téléchargeable).
 *      - **`inline`** — image embarquée (`<img src="cid:xxx">` dans
 *        le HTML). Le `filename` du part multipart sert de
 *        **Content-ID** référencé par `cid:xxx`. On utilise
 *        `att.contentId ?? att.filename` comme filename.
 *
 * ⚠️ **`Buffer` → `Blob`** — `Buffer.from(base64, 'base64')` retourne
 *    un `Buffer` (extends `Uint8Array`, valide `BlobPart`). `new Blob([...])`
 *    accepte le buffer directement. `fetch` extrait les bytes au
 *    moment de la sérialisation multipart.
 *
 * @param body        Body Mailgun (résultat de `toMailgunBody()`)
 * @param attachments Pièces jointes GUC (non vides — l'appelant a déjà filtré)
 * @returns `FormData` prêt à être passé à `fetch`
 * @internal
 */
function buildMailgunFormData(
  body: MailgunMessageBody,
  attachments: NonNullable<EmailPayload['attachments']>,
): FormData {
  const form = new FormData();

  // ── Champs standard (identiques à serializeMailgunBody) ──────────
  form.append('from', body.from);
  form.append('to', body.to);
  form.append('subject', body.subject);
  if (body.html) form.append('html', body.html);
  if (body.text) form.append('text', body.text);
  if (body['h:Reply-To']) form.append('h:Reply-To', body['h:Reply-To']);

  // ── User variables `v:*` ────────────────────────────────────────
  for (const [key, value] of Object.entries(body.userVariables ?? {})) {
    form.append(`v:${key}`, value);
  }

  // ── Tags `o:tag` (multi-valeurs) ────────────────────────────────
  for (const tag of body.tags ?? []) {
    form.append('o:tag', tag);
  }

  // ── Custom headers `h:*` ────────────────────────────────────────
  for (const [key, value] of Object.entries(body.customHeaders ?? {})) {
    form.append(`h:${key}`, value);
  }

  // ── Tracking options ────────────────────────────────────────────
  if (body.tracking?.opens !== undefined) {
    form.append('o:tracking-opens', body.tracking.opens ? 'yes' : 'no');
  }
  if (body.tracking?.clicks !== undefined) {
    form.append('o:tracking-clicks', body.tracking.clicks ? 'yes' : 'no');
  }

  // ── Pièces jointes ──────────────────────────────────────────────
  for (const att of attachments) {
    const buffer = Buffer.from(att.content, 'base64');
    // ⚠️ `Buffer` extends `Uint8Array` (valid `BlobPart`).
    // Si TS strict râle sur le type, caster en `BlobPart` :
    //   new Blob([buffer as unknown as BlobPart], { type: att.type })
    const blob = new Blob([buffer], { type: att.type });

    if (att.disposition === 'inline') {
      // Inline : filename = Content-ID pour `<img src="cid:xxx">`
      form.append('inline', blob, att.contentId ?? att.filename);
    } else {
      form.append('attachment', blob, att.filename);
    }
  }

  return form;
}

// ══════════════════════════════════════════════════════════════════════════════
// SENDGRID — V1 (implémenté)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur SendGrid.
 *
 * Source : `POST https://api.sendgrid.com/v3/mail/send`
 * Auth : `Authorization: Bearer <apiKey>`.
 * Format : JSON (SendGrid v3 API). Attachments incluses dans
 *          `attachments[]` (base64).
 * Webhook : ECDSA P-256 (headers `X-Twilio-Email-Event-Webhook-*`).
 */
@Injectable()
export class SendGridAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(SendGridAdapter.name);

  constructor(
    @Inject(SECRET_RESOLVER)
    private readonly secretResolver: SecretResolver,
  ) {}

  readonly providerCode = 'sendgrid';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'messaging.email.send', mode: 'live' },
  ];

  /**
   * Envoie un email via `POST /v3/mail/send`.
   *
   * ⚠️ **Payload validé en 3 étapes** :
   *    1. `isEmailPayload()` — garde runtime sur les champs critiques.
   *    2. `toSendGridBody()` — mapper avec validation email stricte
   *       (throw si invalide) + transformation attachments.
   *    3. `postJson()` — pré-check taille body (25 MB) + fetch +
   *       classification HTTP.
   *
   * ⚠️ **Succès = 202 Accepted** — SendGrid retourne `202` immédiat
   *    avec `X-Message-Id` header. Le succès RÉEL arrive par webhook.
   *
   * ⚠️ **Attachments** — `payload.attachments` est transformé en
   *    `attachments[]` (base64) par `toSendGridBody()`. Le caller
   *    n'a rien à faire, c'est transparent.
   */
  async collect(input: CollectInput): Promise<IntegrationResult> {
    const secretReference = input.context.connection.secretReference;
    const { apiKey, defaultFrom } = parseSendGridReference(
      secretReference
        ? await this.secretResolver.resolve(secretReference)
        : null,
    );

    if (!apiKey) {
      this.logger.warn(
        `SendGrid appelé sans API key (secretReference=${secretReference ? 'présent mais invalide' : 'absent'})`,
      );
      return {
        status: 'rejected',
        error: {
          code: 'missing_api_key',
          message:
            'SendGrid requires an API key (integration_connections.secret_reference)',
        },
      };
    }

    const payload =
      isRecord(input.payload) &&
      (!isRecord(input.payload.from) ||
        typeof input.payload.from.email !== 'string' ||
        input.payload.from.email.length === 0) &&
      defaultFrom
        ? { ...input.payload, from: defaultFrom }
        : input.payload;

    if (!isEmailPayload(payload)) {
      this.logger.warn(
        'SendGrid appelé avec un payload non conforme (champs to/from/subject/html manquants)',
      );
      return {
        status: 'rejected',
        error: {
          code: 'invalid_payload',
          message:
            'Payload is missing required EmailPayload fields ' +
            '(to, from, subject, html)',
        },
      };
    }

    let body: SendGridMailBody;
    try {
      body = toSendGridBody(payload);
    } catch (err) {
      this.logger.warn(
        `SendGrid payload mapping failed: ${(err as Error).message}`,
      );
      return {
        status: 'rejected',
        error: { code: 'invalid_payload', message: (err as Error).message },
      };
    }

    const url = buildUrl(input.context.connection.baseUrl, '/v3/mail/send');
    const fetched = await postJson(
      url,
      body,
      apiKey,
      input.signal,
      this.providerCode,
    );

    if (!fetched.ok) {
      return {
        status:
          normalizeHttpStatus(fetched.httpStatus) === 'rejected'
            ? 'rejected'
            : 'failed',
        error: fetched.error,
      };
    }

    const providerReference = fetched.messageId ?? undefined;

    this.logger.log(
      `SendGrid accepté (message_id=${fetched.messageId ?? 'n/a'}, ` +
        `attachments=${payload.attachments?.length ?? 0})`,
    );

    return {
      status: 'confirmed',
      providerReference,
      metadata: {
        httpStatus: fetched.httpStatus,
        messageId: fetched.messageId,
        attachmentsCount: payload.attachments?.length ?? 0,
      },
    };
  }

  /**
   * SendGrid v3 n'a pas d'endpoint « statut par message-id ». Le
   * statut est asynchrone (webhooks). Retourne `rejected/not_supported`.
   */
  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message:
          'SendGrid has no message status endpoint — events arrive via webhook',
      },
    };
  }

  /**
   * Vérifie la signature ECDSA P-256 d'un webhook SendGrid.
   *
   * ⚠️ **`secret` = clé publique PEM** — SendGrid fournit la clé
   *    publique dans le dashboard. Le controller webhook extrait
   *    `webhookPublicKey` de `connection.secretReference` et la
   *    passe ici.
   *
   * ⚠️ **Constant-time** — `crypto.verify()` (OpenSSL
   *    `EVP_DigestVerify`) est constant-time par design.
   */
  verifySignature(
    payload: string | Buffer,
    headers: Readonly<Record<string, string | string[] | undefined>>,
    secret: string,
  ): boolean {
    try {
      const signatureHeader = headers['x-twilio-email-event-webhook-signature'];
      const timestampHeader = headers['x-twilio-email-event-webhook-timestamp'];

      const signature =
        typeof signatureHeader === 'string'
          ? signatureHeader
          : Array.isArray(signatureHeader)
            ? signatureHeader[0]
            : undefined;
      const timestamp =
        typeof timestampHeader === 'string'
          ? timestampHeader
          : Array.isArray(timestampHeader)
            ? timestampHeader[0]
            : undefined;

      if (!signature || !timestamp) return false;
      if (!secret) return false;

      const payloadBuffer =
        typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
      const signedPayload = Buffer.concat([
        Buffer.from(timestamp, 'utf8'),
        payloadBuffer,
      ]);

      const valid = cryptoVerify(
        'sha256',
        signedPayload,
        secret,
        Buffer.from(signature, 'base64'),
      );

      if (!valid) {
        this.logger.warn(
          'SendGrid webhook signature verification failed (invalid signature)',
        );
      }
      return valid;
    } catch (err) {
      this.logger.warn(
        `SendGrid signature verification error: ${(err as Error).message}`,
      );
      return false;
    }
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// RESEND — V2 (stub V1)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur Resend (V2 — stub V1).
 *
 * Source : `POST https://api.resend.com/emails`
 * Auth : `Authorization: Bearer <apiKey>`.
 * Webhook : HMAC-SHA256 (Svix — header `Svix-Signature`).
 *
 * ⚠️ **V1 — non implémenté** — `collect()` retourne toujours
 *    `rejected unsupported_provider`. Le stub existe pour que la
 *    route `resend` soit résolvable par `RouteExecutor` (si l'admin
 *    l'ajoute en DB), et pour que le sync loggue proprement
 *    l'absence plutôt que de crasher.
 */
@Injectable()
export class ResendAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(ResendAdapter.name);

  readonly providerCode = 'resend';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'messaging.email.send', mode: 'live' },
  ];

  async collect(_input: CollectInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'unsupported_provider',
        message:
          'Resend integration is not implemented in V1 — use SendGrid or Mailgun',
      },
    };
  }

  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message:
          'Resend has no message status endpoint — events arrive via webhook',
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

// ══════════════════════════════════════════════════════════════════════════════
// MAILGUN — V1 (production, attachments supportés)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur Mailgun — **production-ready avec attachments**.
 *
 * Source : `POST https://api.mailgun.net/v3/{domain}/messages`
 * Auth : Basic `api:<apiKey>` (username `api`, password = API key).
 * Format :
 *   - **Form-urlencoded** si `attachments.length === 0` (chemin rapide)
 *   - **Multipart/form-data** si `attachments.length > 0` (obligatoire
 *     pour les pièces jointes)
 * Réponse : `200 { id: "<...@domain>", message: "Queued. Thank you." }`
 * Webhook : HMAC-SHA256 sur `<timestamp><token>` (dans le body JSON,
 *           clé = `webhookSigningKey`).
 *
 * ⚠️ **Secrets distincts API vs Webhook** — contrairement à SendGrid
 *    qui utilise une clé ECDSA (une seule clé pour signer les
 *    webhooks), Mailgun utilise DEUX secrets distincts :
 *      - **API key** (Basic auth pour `POST /messages`)
 *      - **Webhook signing key** (HMAC-SHA256 pour vérifier les webhooks)
 *    Les deux sont dans le même JSON `secret_reference` Mailgun
 *    (champs `apiKey` et `webhookSigningKey`).
 *
 * ⚠️ **Attachments — bascule automatique multipart** — dès qu'une
 *    pièce jointe est présente, le body `application/x-www-form-urlencoded`
 *    ne fonctionne plus (Mailgun nécessite `multipart/form-data`).
 *    L'adaptateur construit un `FormData` via `buildMailgunFormData()`
 *    et laisse `fetch` poser le `Content-Type` avec le `boundary`.
 *
 * ⚠️ **`providerReference` = `id` sans chevrons** — Mailgun renvoie
 *    `<20260101...@domain>`. On retire les `<>` pour cohérence avec
 *    SendGrid. Le webhook renvoie aussi
 *    `event-data.message.headers.message-id` avec chevrons — la
 *    comparaison côté caller doit normaliser.
 *
 * ⚠️ **Pas d'idempotency Mailgun** — comme SendGrid, un retry peut
 *    créer un doublon. Mitigation : `v:correlationId` dans le body,
 *    dédoublonnage via les événements webhook (`event-data.id`).
 */
@Injectable()
export class MailgunAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(MailgunAdapter.name);

  constructor(
    @Inject(SECRET_RESOLVER)
    private readonly secretResolver: SecretResolver,
  ) {}

  readonly providerCode = 'mailgun';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'messaging.email.send', mode: 'live' },
  ];

  /**
   * Envoie un email via `POST /v3/{domain}/messages`.
   *
   * **Séquence** :
   *   1. Résout `secret_reference` → `{ apiKey, domain, defaultFrom }`.
   *   2. Rejette si `apiKey` ou `domain` manquant.
   *   3. Injecte `defaultFrom` si `payload.from` absent.
   *   4. Mappe via `toMailgunBody` (validation email basique).
   *   5. **Choisit le format HTTP** :
   *        - `payload.attachments.length > 0` → `buildMailgunFormData`
   *          (multipart)
   *        - sinon → `serializeMailgunBody` (form-urlencoded)
   *   6. POST Basic auth → 200 `{ id, message }`.
   *   7. Retourne `confirmed` + `providerReference = id` (sans `<>`).
   *
   * ⚠️ **Attachments inline vs attachment** — `disposition: 'inline'`
   *    envoie via `form.append('inline', blob, contentId)` (le
   *    `contentId` devient le Content-ID référencé par
   *    `<img src="cid:xxx">`). `disposition: 'attachment'` (défaut)
   *    envoie via `form.append('attachment', blob, filename)`.
   *
   * @throws Rien — toutes les erreurs sont retournées en
   *         `IntegrationResult` structuré.
   */
  async collect(input: CollectInput): Promise<IntegrationResult> {
    // ── 1. Résolution du secret ─────────────────────────────────────
    const secretReference = input.context.connection.secretReference;
    const secret = secretReference
      ? parseMailgunSecret(await this.secretResolver.resolve(secretReference))
      : parseMailgunSecret(null);

    if (!secret.apiKey) {
      this.logger.warn(
        `Mailgun appelé sans API key (secretReference=${secretReference ? 'présent mais invalide' : 'absent'})`,
      );
      return {
        status: 'rejected',
        error: {
          code: 'missing_api_key',
          message:
            'Mailgun requires an API key (integration_connections.secret_reference.apiKey)',
        },
      };
    }

    if (!secret.domain) {
      this.logger.warn(
        `Mailgun appelé sans domain (secretReference=${secretReference})`,
      );
      return {
        status: 'rejected',
        error: {
          code: 'missing_domain',
          message:
            'Mailgun requires a domain in secret_reference (e.g. sandbox<uuid>.mailgun.org or mg.guc.cm)',
        },
      };
    }

    // ── 2. Injection du defaultFrom si absent ───────────────────────
    const payload =
      isRecord(input.payload) &&
      (!isRecord(input.payload.from) ||
        typeof input.payload.from.email !== 'string' ||
        input.payload.from.email.length === 0) &&
      secret.defaultFrom
        ? { ...input.payload, from: secret.defaultFrom }
        : input.payload;

    // ── 3. Validation du payload GUC ────────────────────────────────
    if (!isEmailPayload(payload)) {
      this.logger.warn(
        'Mailgun appelé avec un payload non conforme (champs to/from/subject/html manquants)',
      );
      return {
        status: 'rejected',
        error: {
          code: 'invalid_payload',
          message:
            'Payload is missing required EmailPayload fields ' +
            '(to, from, subject, html)',
        },
      };
    }

    // ── 4. Mapping GUC → Mailgun ────────────────────────────────────
    let messageBody: MailgunMessageBody;
    try {
      messageBody = toMailgunBody(payload);
    } catch (err) {
      this.logger.warn(
        `Mailgun payload mapping failed: ${(err as Error).message}`,
      );
      return {
        status: 'rejected',
        error: { code: 'invalid_payload', message: (err as Error).message },
      };
    }

    // ── 5. Choix du format HTTP (multipart si attachments) ──────────
    const attachments = payload.attachments;
    const hasAttachments = attachments && attachments.length > 0;

    const requestBody: string | FormData = hasAttachments
      ? buildMailgunFormData(messageBody, attachments)
      : serializeMailgunBody(messageBody);

    // ── 6. Envoi HTTP ───────────────────────────────────────────────
    const url = buildUrl(
      input.context.connection.baseUrl,
      `/v3/${encodeURIComponent(secret.domain)}/messages`,
    );

    const fetched = await postForm(
      url,
      requestBody,
      secret.apiKey,
      input.signal,
      this.providerCode,
    );

    if (!fetched.ok) {
      return {
        status:
          normalizeHttpStatus(fetched.httpStatus) === 'rejected'
            ? 'rejected'
            : 'failed',
        error: fetched.error,
      };
    }

    // ── 7. Parsing de la réponse ────────────────────────────────────
    const parsed = parseMailgunSendResponse(fetched.body);
    if (!parsed) {
      this.logger.warn(
        'Mailgun a répondu 200 mais body invalide (attendu { id, message })',
      );
      return {
        status: 'failed',
        error: {
          code: 'invalid_response',
          message: 'Mailgun returned 200 but body did not contain a valid `id`',
        },
      };
    }

    // ── 8. Succès ───────────────────────────────────────────────────
    this.logger.log(
      `Mailgun accepté (id=${parsed.id}, domain=${secret.domain}, ` +
        `mode=${hasAttachments ? 'multipart' : 'form-urlencoded'}, ` +
        `attachments=${attachments?.length ?? 0})`,
    );

    return {
      status: 'confirmed',
      providerReference: parsed.id,
      metadata: {
        httpStatus: fetched.httpStatus,
        messageId: parsed.id,
        message: parsed.message,
        domain: secret.domain,
        attachmentsCount: attachments?.length ?? 0,
        requestMode: hasAttachments ? 'multipart' : 'form-urlencoded',
      },
    };
  }

  /**
   * Mailgun a une API `GET /v3/{domain}/events` mais elle est
   * poll-based et complexe. Le webhook est le canal officiel pour
   * les événements async.
   */
  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message:
          'Mailgun has no synchronous message-status endpoint — events arrive via webhook',
      },
    };
  }

  /**
   * Vérifie la signature **HMAC-SHA256** d'un webhook Mailgun.
   *
   * **Algorithme** (docs Mailgun "Webhooks" → Security) :
   *   1. Parse le body JSON.
   *   2. Extrait `signature: { timestamp, token, signature }`.
   *   3. Calcule `HMAC-SHA256(webhookSigningKey, timestamp + token)`
   *      encodé en hex.
   *   4. Compare avec `signature.signature` (hex) via
   *      `timingSafeEqual`.
   *
   * ⚠️ **Signature dans le BODY, pas dans les headers** — le
   *    "legacy" Mailgun (headers `X-Mailgun-Signature`) est déprécié.
   *    La version moderne (V3) met la signature dans le body JSON.
   *
   * ⚠️ **HMAC, pas ECDSA** — contrairement à SendGrid, Mailgun
   *    utilise un HMAC-SHA256 avec une clé secrète partagée
   *    (`webhookSigningKey`).
   *
   * ⚠️ **Constant-time** — comparaison binaire via `timingSafeEqual`.
   *
   * ⚠️ **Retourne `false`** si : body non-JSON, `signature` absent,
   *    champs manquants, secret vide, ou signature invalide.
   */
  verifySignature(
    payload: string | Buffer,
    _headers: Readonly<Record<string, string | string[] | undefined>>,
    secret: string,
  ): boolean {
    try {
      if (!secret) return false;

      const payloadStr =
        typeof payload === 'string' ? payload : payload.toString('utf8');
      const parsed = JSON.parse(payloadStr) as unknown;

      if (typeof parsed !== 'object' || parsed === null) return false;
      const obj = parsed as Record<string, unknown>;

      const sig = obj.signature;
      if (typeof sig !== 'object' || sig === null) return false;
      const sigObj = sig as Record<string, unknown>;

      const timestamp = sigObj.timestamp;
      const token = sigObj.token;
      const signature = sigObj.signature;

      if (
        typeof timestamp !== 'string' ||
        typeof token !== 'string' ||
        typeof signature !== 'string'
      ) {
        return false;
      }

      const hmac = createHmac('sha256', secret);
      hmac.update(timestamp + token);
      const expectedHex = hmac.digest('hex');

      let expectedBuf: Buffer;
      let providedBuf: Buffer;
      try {
        expectedBuf = Buffer.from(expectedHex, 'hex');
        providedBuf = Buffer.from(signature, 'hex');
      } catch {
        return false;
      }

      if (expectedBuf.length !== providedBuf.length) return false;
      if (expectedBuf.length === 0) return false;

      const valid = timingSafeEqual(expectedBuf, providedBuf);

      if (!valid) {
        this.logger.warn(
          'Mailgun webhook signature verification failed (invalid HMAC)',
        );
      }
      return valid;
    } catch (err) {
      this.logger.warn(
        `Mailgun signature verification error: ${(err as Error).message}`,
      );
      return false;
    }
  }
}

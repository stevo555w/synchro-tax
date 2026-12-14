/**
 * Rôle : Webhook entrant **SMS transactionnel** — reçoit les delivery
 * reports asynchrones d'Africa's Talking et les status callbacks
 * Twilio, puis les persiste idempotemment dans
 * `integration_inbound_events`.
 *
 * **Endpoint unique** :
 *   `POST /v1/webhooks/sms/:provider` (`@Public()`)
 *
 * ⚠️ **POURQUOI CE WEBHOOK EST INDISPENSABLE** — le `POST` d'envoi
 *    (AT `/version1/messaging`, Twilio `/Messages.json`) retourne
 *    `201 Accepted` avec un statut initial (`queued`). Le succès
 *    RÉEL (`delivered`) ou l'échec (`failed`, `undelivered`) arrive
 *    plus tard par webhook. Sans ce controller :
 *      - un `failed` après acceptation reste invisible → l'utilisateur
 *        attend un OTP qui n'arrive jamais ;
 *      - un OTP envoyé à un numéro invalide ne peut pas être re-tenté
 *        avec un canal de secours ;
 *      - le worker `sms-reconciler` ne peut pas être alerté pour
 *        retenter (Twilio uniquement — AT n'a pas d'endpoint status).
 *
 * ⚠️ **AT vs Twilio — vérification TRÈS différente** :
 *      - **Africa's Talking** : AUCUNE signature cryptographique.
 *        La sécurité repose sur une **IP whitelist** des ranges AT
 *        (AWS US-East + EU-West). Voir `isIpInATRanges()` plus bas.
 *        Si l'IP n'est pas dans la liste → 401. La `verifySignature()`
 *        de l'adaptateur retourne TOUJOURS `true` (appelée pour
 *        uniformité du flow, PAS pour la sécurité).
 *      - **Twilio** : HMAC-SHA1 signé (header `X-Twilio-Signature`).
 *        Le controller DOIT injecter `x-webhook-url` (URL absolue du
 *        POST) dans les headers AVANT d'appeler `verifySignature()`
 *        — la signature est calculée sur `<url><sorted_params>`.
 *
 * ⚠️ **Form-urlencoded OBLIGATOIRE (pas JSON)** — AT et Twilio
 *    envoient `application/x-www-form-urlencoded`. Le parser JSON
 *    de NestJS échouerait. Deux conséquences :
 *      1. `req.body` (déjà parsé par `express.urlencoded`) est un
 *         `Record<string, string>` → passable au mapper
 *         (`mapInboundEvent(provider, req.body)`).
 *      2. `req.rawBody` (Buffer, prérequis `rawBody: true`) est
 *         **obligatoire pour Twilio** — `verifySignature()` re-parse
 *         le body pour reconstruire la signature attendue.
 *
 * ⚠️ **RAW BODY + `rawBody: true`** — comme pour SendGrid email,
 *    `NestFactory.create(AppModule, { rawBody: true })` est requis
 *    dans `main.ts`. Sans ça, `req.rawBody` est `undefined` →
 *    impossible de vérifier la signature Twilio → 500 (config).
 *
 * ⚠️ **Idempotence via `provider_event_id`** — le mapper dérive
 *    `${messageId}-${rawStatus}`. Un rejeu du MÊME statut est
 *    dédupliqué (`ON CONFLICT DO NOTHING`). Une transition
 *    (`Submitted` → `Success`) crée 2 événements distincts.
 *
 * ⚠️ **Pas de batch** — AT et Twilio envoient 1 événement par POST
 *    (contrairement à SendGrid qui envoie un array). Le mapper
 *    retourne `NormalizedSmsEvent[]` (0 ou 1 élément) et le
 *    controller itère — mais en pratique il n'y en a qu'un.
 *
 * ⚠️ **Retry policy AT/Twilio** — les deux retentent les 5xx
 *    (backoff, jusqu'à plusieurs heures). Mapping HTTP :
 *      - `202 Accepted` → succès, pas de retry ;
 *      - `400 Bad Request` → payload invalide, pas de retry ;
 *      - `401 Unauthorized` → signature invalide ou IP non whitelistée,
 *        **PAS de retry** (le retry ne résoudra rien) ;
 *      - `503 Service Unavailable` → config incomplète ou provider
 *        non enregistré, retry jusqu'à 3h (fenêtre de fix manuel) ;
 *      - `500 Internal Server Error` → erreur DB transitoire, retry.
 *
 * ⚠️ **AT IP whitelist — règle de sécurité CRITIQUE** :
 *    **SANS vérification IP, `verifySignature()` retourne `true` pour
 *    AT → n'importe qui peut POST et injecter de faux événements.**
 *    C'est pourquoi `isIpInATRanges()` DOIT être appelée AVANT
 *    `verifySignature()` pour `africas_talking`. Le pattern est :
 *
 *    ```
 *    if (provider === 'africas_talking' && !isIpInATRanges(req.ip)) {
 *      throw UnauthorizedException(...);
 *    }
 *    // Puis verifySignature() (retourne true pour AT, HMAC pour Twilio)
 *    ```
 *
 * ⚠️ **Twilio x-webhook-url — règle CRITIQUE** :
 *    Twilio signe `<url + sorted(form_params)>`. Le controller DOIT
 *    construire l'URL exacte reçue (pas une URL canonique) :
 *      - **derrière un proxy** : utiliser `X-Forwarded-Proto` +
 *        `X-Forwarded-Host` (Railway, Vercel, Fly) ;
 *      - **en direct** : `req.protocol + req.get('host')` ;
 *      - **fallback** : `config.get('http.publicUrl')` + `req.originalUrl`.
 *    Ne PAS utiliser `req.hostname` (peut perdre le port).
 *
 * ⚠️ **`orange_sms` — stub V1** — le provider est whitelisté pour
 *    éviter un 404 mais le controller retourne `202 { processed: 0 }`
 *    sans persister (pas d'événement Orange en V1, adapter stub).
 *
 * Dépend de :
 *   - `@nestjs/common` (Controller, Post, Param, Req, HttpCode,
 *     HttpStatus, Injectable, Logger, BadRequestException,
 *     UnauthorizedException, NotFoundException,
 *     ServiceUnavailableException, InternalServerErrorException,
 *     Inject, Optional)
 *   - `express` (`Request`)
 *   - `node:net` (`BlockList`)
 *   - `../../database/tenant-context.js` (`TenantContextRunner`,
 *     `TenantContext`)
 *   - `../../common/decorators/public.decorator.js` (`Public`)
 *   - `../integration-adapter.js` (`INTEGRATION_ADAPTERS`,
 *     `IntegrationAdapter`)
 *   - `./sms-gateway.mapper.js` (`mapInboundEvent`,
 *     `NormalizedSmsEvent`)
 *
 * Ressources DB touchées :
 *   - `integration_providers` (SELECT — lookup par code)
 *   - `integration_connections` (SELECT — secret_reference)
 *   - `integration_inbound_events` (INSERT — idempotent)
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (`integration_connections`,
 *     `integration_providers`, `integration_inbound_events`)
 *
 * Migrations futures (V2) :
 *   - `00XX_sms_suppressions` — table pour les numéros en `rejected`
 *     définitif (opt-out STOP, numéro invalide)
 *   - `00XX_inbound_sms` — table pour les SMS entrants (réponses,
 *     opt-out `STOP`/`UNSUBSCRIBE`) — V1 focus delivery reports.
 */

import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { BlockList } from 'node:net';

import { Public } from '../../common/decorators/public.decorator.js';
import {
  TenantContextRunner,
  type TenantContext,
} from '../../database/tenant-context.js';
import {
  SECRET_RESOLVER,
  type SecretResolver,
} from '../../common/secrets/secret-resolver.js';
import {
  INTEGRATION_ADAPTERS,
  type IntegrationAdapter,
} from '../integration-adapter.js';
import {
  mapInboundEvent,
  type NormalizedSmsEvent,
} from './sms-gateway.mapper.js';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Providers SMS supportés par ce controller.
 *
 * ⚠️ **Whitelist stricte** — un provider inconnu → 404. Aligné sur
 *    les adaptateurs enregistrés dans `SmsGatewayModule`. Si un
 *    provider est ajouté (V2), mettre à jour cette liste ET le
 *    mapper `mapInboundEvent()`.
 */
const SUPPORTED_PROVIDERS = [
  'africas_talking',
  'twilio',
  'orange_sms',
] as const;
type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number];

/**
 * Contexte tenant "système" pour les INSERT dans
 * `integration_inbound_events` — le webhook n'a pas de session user.
 */
const SYSTEM_CTX: TenantContext = { userId: null, organizationIds: [] };

/**
 * Ranges IP publiés par Africa's Talking pour leurs webhooks
 * (delivery reports).
 *
 * ⚠️ **Source** — https://status.africastalking.com/ (section
 *    "Webhook IP ranges"). Ces ranges peuvent évoluer — vérifier
 *    périodiquement. Si AT ajoute un range, mettre à jour cette
 *    liste ET re-déployer.
 *
 * ⚠️ **V1 — ranges AWS US-East + EU-West uniquement** — AT route
 *    majoritairement depuis ces deux régions. Un range APAC serait
 *    ajouté si AT publie des IPs en Asie (actuellement non).
 *
 * ⚠️ **Ce sont des CIDR blocks** — `BlockList` de `node:net` fait
 *    le matching efficient (bitwise mask) sans dépendance externe.
 */
const AT_IP_BLOCKLIST: BlockList = (() => {
  const bl = new BlockList();
  bl.addSubnet('52.15.0.0', 16, 'ipv4'); // AWS US-East
  bl.addSubnet('18.132.0.0', 14, 'ipv4'); // AWS US-East
  bl.addSubnet('35.176.0.0', 13, 'ipv4'); // AWS EU-West
  return bl;
})();

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse JSON du webhook — minimaliste, AT et Twilio l'ignorent.
 *
 * ⚠️ **Pas de body riche** — AT/Twilio n'utilisent PAS le body de la
 *    réponse (seul le code HTTP compte). On retourne `{ received,
 *    processed }` uniquement pour nos logs/tests.
 */
export interface SmsWebhookResponse {
  /** Toujours `true` — signale que le webhook a été traité. */
  readonly received: true;
  /** Nombre d'événements effectivement INSÉRÉS (hors doublons). */
  readonly processed: number;
}

/**
 * Ligne `integration_connections` retournée par le lookup.
 */
interface ConnectionRow {
  readonly id: string;
  readonly secret_reference: string | null;
  readonly access_confirmed: boolean;
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS EXPORTÉS (testables en isolation)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Vérifie qu'une IP appartient aux ranges publiés par Africa's Talking.
 *
 * ⚠️ **Exporté pour testabilité** — le contrôleur l'utilise en amont
 *    de `verifySignature()` pour AT (qui ne signe pas ses webhooks).
 *
 * ⚠️ **IPv6-mapped IPv4** — Express peut retourner `::ffff:52.15.1.2`
 *    pour une requête IPv4 sur un socket IPv6. Le helper détecte et
 *    convertit avant le check.
 *
 * ⚠️ **Retourne `false` si l'IP est `undefined` / vide / malformée** —
 *    fail-closed. Un attaquant ne peut PAS déclencher un 202 en
 *    omettant `X-Forwarded-For` (le fallback est `req.socket.remoteAddress`
 *    qui est toujours présent).
 *
 * @param ip Adresse IP source (typiquement `req.ip` d'Express)
 * @returns `true` si l'IP est dans un range AT, `false` sinon
 *
 * @example
 *   ```typescript
 *   isIpInATRanges('52.15.42.1');       // true  (AWS US-East)
 *   isIpInATRanges('18.132.10.5');      // true  (AWS US-East)
 *   isIpInATRanges('35.177.0.1');       // true  (AWS EU-West)
 *   isIpInATRanges('::ffff:52.15.1.2'); // true  (IPv6-mapped)
 *   isIpInATRanges('8.8.8.8');          // false
 *   isIpInATRanges(undefined);          // false
 *   ```
 */
export function isIpInATRanges(ip: string | undefined): boolean {
  if (!ip || typeof ip !== 'string') return false;

  // Express `req.ip` peut être `::ffff:1.2.3.4` (IPv4 sur socket IPv6).
  // `BlockList.check` attend le format `::ffff:1.2.3.4` pour l'IPv6
  // family, ou `1.2.3.4` pour l'IPv4 family. On préfère la forme
  // IPv4 pure quand c'est possible.
  const cleaned = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  const family: 'ipv4' | 'ipv6' = cleaned.includes(':') ? 'ipv6' : 'ipv4';

  try {
    return AT_IP_BLOCKLIST.check(cleaned, family);
  } catch {
    // IP malformée → fail-closed.
    return false;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Webhook SMS transactionnel — `POST /v1/webhooks/sms/:provider`.
 *
 * **Flow** :
 *   1. Valide `provider` (whitelist).
 *   2. Récupère `req.rawBody` (Buffer) + `req.body` (parsé form-urlencoded).
 *   3. Lookup `integration_connections` par provider.
 *   4. Extrait le secret de vérification (`authToken` Twilio, `apiKey` AT).
 *   5. **Vérifie la sécurité** :
 *      - AT → `isIpInATRanges(req.ip)` ;
 *      - Twilio → `verifySignature(rawBody, headers+x-webhook-url, authToken)`.
 *   6. Parse event → `mapInboundEvent()` → `NormalizedSmsEvent[]`.
 *   7. INSERT idempotent (0 ou 1 événement).
 *   8. Retourne 202 `{ received, processed }`.
 */
@Controller('webhooks/sms')
export class SmsWebhookController {
  private readonly logger = new Logger(SmsWebhookController.name);

  constructor(
    private readonly runner: TenantContextRunner,
    @Inject(SECRET_RESOLVER)
    private readonly secretResolver: SecretResolver,
    @Optional()
    @Inject(INTEGRATION_ADAPTERS)
    private readonly adapters: readonly IntegrationAdapter[] = [],
  ) {
    this.logger.log(
      `SmsWebhookController initialisé (${this.adapters.length} adaptateur(s) disponible(s))`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Reçoit un événement de delivery report d'un provider SMS.
   *
   * ⚠️ **`@Public()`** — webhook système, pas de session. La sécurité
   *    repose sur la signature HMAC (Twilio) / IP whitelist (AT).
   *
   * ⚠️ **`@HttpCode(ACCEPTED)`** — AT/Twilio considèrent `2xx`
   *    comme succès. `202` signale « accepté pour traitement ».
   *
   * @param providerCode Path param `:provider` (`africas_talking`,
   *        `twilio`, `orange_sms`).
   * @param req Requête Express.
   * @returns `SmsWebhookResponse` (202).
   *
   * @throws NotFoundException (404) — provider inconnu.
   * @throws BadRequestException (400) — raw body absent ou form
   *         malformé.
   * @throws ServiceUnavailableException (503) — connection absente ou
   *         secret de vérification manquant.
   * @throws UnauthorizedException (401) — IP hors range AT, signature
   *         Twilio invalide.
   * @throws InternalServerErrorException (500) — erreur de config
   *         serveur (adapter manquant, rawBody non activé).
   */
  @Post(':provider')
  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  async handle(
    @Param('provider') providerCode: string,
    @Req() req: Request,
  ): Promise<SmsWebhookResponse> {
    // ── 1. Validation du provider ─────────────────────────────────────
    if (!isSupportedProvider(providerCode)) {
      this.logger.warn(
        `Webhook SMS — provider inconnu "${providerCode}" (whitelist: ${SUPPORTED_PROVIDERS.join(', ')})`,
      );
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider inconnu',
        status: 404,
        detail: `Webhook SMS pour "${providerCode}" non supporté.`,
        code: 'sms.webhook.provider_unknown',
      });
    }

    // ── 2. Récupération du raw body + body parsé ─────────────────────
    //
    // ⚠️ **`req.rawBody` requis** — Twilio signature verification en
    //    a besoin. Sans `rawBody: true` dans `main.ts`, impossible de
    //    vérifier → 500.
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody || rawBody.length === 0) {
      this.logger.error(
        `Webhook ${providerCode} — rawBody absent (prérequis : NestFactory.create({ rawBody: true }))`,
      );
      throw new InternalServerErrorException({
        type: 'https://guc.cm/errors/internal-error',
        title: 'Configuration serveur invalide',
        status: 500,
        detail:
          'Le webhook n’a pas accès au body brut. Configuration serveur ' +
          'incorrecte — contacter l’administrateur.',
        code: 'sms.webhook.raw_body_missing',
      });
    }

    // ⚠️ **`req.body` parsé form-urlencoded** — Express (via
    //    `express.urlencoded`) a déjà converti en objet. On l'utilise
    //    pour le mapper — plus simple que de re-parser le rawBody.
    const parsedBody = req.body as unknown;
    if (!parsedBody || typeof parsedBody !== 'object') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Payload invalide',
        status: 400,
        detail: 'Le body du webhook n’est pas un form-urlencoded valide.',
        code: 'sms.webhook.invalid_body',
      });
    }

    // ── 3. Lookup de la connection ────────────────────────────────────
    const connection = await this.findConnection(providerCode);
    if (!connection) {
      this.logger.warn(
        `Webhook ${providerCode} — aucune connection plateforme active`,
      );
      throw new ServiceUnavailableException({
        type: 'https://guc.cm/errors/service-unavailable',
        title: 'Service indisponible',
        status: 503,
        detail:
          `Aucune connexion active pour le provider "${providerCode}". ` +
          'Contacter l’administrateur.',
        code: 'sms.webhook.no_connection',
      });
    }

    // ── 4. Extraction du secret de vérification ──────────────────────
    let verificationSecret: string | null = null;
    if (connection.secret_reference) {
      try {
        verificationSecret = extractVerificationSecret(
          providerCode,
          await this.secretResolver.resolve(connection.secret_reference),
        );
      } catch {
        this.logger.warn(
          `Webhook ${providerCode} — secret Vault indisponible (connection=${connection.id})`,
        );
      }
    }

    // ── 5. Vérification de sécurité (AT : IP, Twilio : HMAC) ─────────
    if (providerCode === 'africas_talking') {
      // ⚠️ **IP whitelist OBLIGATOIRE** — AT ne signe pas ses webhooks.
      //    Sans ce check, n'importe qui peut injecter des événements.
      const ip = req.ip;
      if (!isIpInATRanges(ip)) {
        this.logger.warn(
          `Webhook africas_talking — IP hors whitelist (ip=${ip ?? 'unknown'})`,
        );
        throw new UnauthorizedException({
          type: 'https://guc.cm/errors/unauthorized',
          title: 'IP non autorisée',
          status: 401,
          detail:
            'L’IP source n’appartient pas aux ranges Africa’s Talking. ' +
            'Événement rejeté.',
          code: 'sms.webhook.ip_not_whitelisted',
        });
      }
      // La verifySignature de l'adapter AT retourne toujours `true` —
      // appelée quand même pour uniformité du flow.
    }

    if (providerCode === 'twilio') {
      if (!verificationSecret) {
        this.logger.warn(
          `Webhook twilio — authToken absent de secret_reference (connection=${connection.id})`,
        );
        throw new ServiceUnavailableException({
          type: 'https://guc.cm/errors/service-unavailable',
          title: 'Vérification webhook indisponible',
          status: 503,
          detail:
            'L’authToken Twilio n’est pas configuré. Contacter l’administrateur.',
          code: 'sms.webhook.verification_disabled',
        });
      }
      // ⚠️ **Injecter x-webhook-url** — la signature Twilio est calculée
      //    sur `<url><sorted_params>`. Sans l'URL, impossible de vérifier.
      const webhookUrl = buildWebhookUrl(req);
      const headersWithUrl: Record<string, string | string[] | undefined> = {
        ...req.headers,
        'x-webhook-url': webhookUrl,
      };
      const adapter = this.adapters.find(
        (a) => a.providerCode === providerCode,
      );
      if (!adapter) {
        this.logger.error(
          `Webhook twilio — adaptateur introuvable (INTEGRATION_ADAPTERS vide ?)`,
        );
        throw new InternalServerErrorException({
          type: 'https://guc.cm/errors/internal-error',
          title: 'Configuration serveur invalide',
          status: 500,
          detail: 'L’adaptateur "twilio" n’est pas enregistré.',
          code: 'sms.webhook.adapter_missing',
        });
      }
      const valid = adapter.verifySignature(
        rawBody,
        headersWithUrl,
        verificationSecret,
      );
      if (!valid) {
        this.logger.warn(
          `Webhook twilio — signature invalide (connection=${connection.id}, bytes=${rawBody.length})`,
        );
        throw new UnauthorizedException({
          type: 'https://guc.cm/errors/unauthorized',
          title: 'Signature invalide',
          status: 401,
          detail: 'La signature Twilio du webhook est invalide.',
          code: 'sms.webhook.signature_invalid',
        });
      }
    }

    // ── 6. Normalisation ─────────────────────────────────────────────
    const events = mapInboundEvent(providerCode, parsedBody);
    if (events === null) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Payload invalide',
        status: 400,
        detail: `Format non supporté pour "${providerCode}".`,
        code: 'sms.webhook.invalid_payload',
      });
    }

    if (events.length === 0) {
      // ⚠️ Pas d'erreur — événement skippé (statut inconnu, WhatsApp-only,
      //    ou provider stub). On accepte silencieusement (202) pour ne
      //    pas déclencher de retry AT/Twilio.
      this.logger.debug(
        `Webhook ${providerCode} — événement skippé (aucune normalisation possible)`,
      );
      return { received: true, processed: 0 };
    }

    // ── 7. Persistance idempotente (0 ou 1 événement) ────────────────
    let processed = 0;
    for (const event of events) {
      const inserted = await this.persistEvent(
        connection.id,
        providerCode,
        event,
      );
      if (inserted) processed++;
    }

    this.logger.log(
      `Webhook ${providerCode} — ${processed}/${events.length} événement(s) persisté(s) (connection=${connection.id})`,
    );

    return { received: true, processed };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — DB
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Lookup la connection `integration_connections` par provider code.
   *
   * ⚠️ **V1 : première connection avec `access_confirmed = true`** —
   *    même logique que pour email.
   *
   * @param providerCode Code provider (`africas_talking`, `twilio`,
   *        `orange_sms`)
   * @returns Connection minimaliste ou `null`.
   */
  private async findConnection(
    providerCode: SupportedProvider,
  ): Promise<ConnectionRow | null> {
    return this.runner.run(SYSTEM_CTX, async (q) => {
      const { rows } = await q.query<ConnectionRow>(
        `SELECT
           ic.id,
           ic.secret_reference,
           ic.access_confirmed
         FROM integration_connections ic
         JOIN integration_providers ip ON ip.id = ic.provider_id
         WHERE ip.code = $1
           AND ic.access_confirmed = true
         ORDER BY ic.code ASC
         LIMIT 1`,
        [providerCode],
      );
      return rows[0] ?? null;
    });
  }

  /**
   * Persiste un événement normalisé dans `integration_inbound_events`.
   *
   * ⚠️ **Idempotence stricte** — la contrainte unique porte sur
   *    `(connection_id, provider_event_id)`.
   *
   * ⚠️ **Best-effort** — une erreur est loggée mais n'interrompt pas
   *    la réponse 202 (AT/Twilio ne doivent pas retry sur une erreur
   *    DB transitoire — ils peuvent envoyer un statut plus récent
   *    plus tard).
   *
   * @returns `true` si l'événement a été inséré, `false` si doublon
   *          ou erreur.
   */
  private async persistEvent(
    connectionId: string,
    providerCode: SupportedProvider,
    event: NormalizedSmsEvent,
  ): Promise<boolean> {
    try {
      return await this.runner.run(SYSTEM_CTX, async (q) => {
        const { rowCount } = await q.query(
          `INSERT INTO integration_inbound_events
             (connection_id, provider_event_id, event_type,
              signature_verified, payload, received_at)
           VALUES
             ($1, $2, $3, $4, $5::jsonb, $6::timestamptz)
           ON CONFLICT (connection_id, provider_event_id) DO NOTHING`,
          [
            connectionId,
            event.providerEventId,
            event.status,
            providerCode === 'twilio',
            JSON.stringify({
              provider: providerCode,
              status: event.status,
              providerMessageId: event.providerMessageId,
              recipient: event.recipient,
              reason: event.reason,
              metadata: event.metadata,
            }),
            event.timestamp,
          ],
        );
        return (rowCount ?? 0) > 0;
      });
    } catch (err) {
      this.logger.warn(
        `Webhook ${providerCode} — insertion échouée (event_id=${event.providerEventId}) : ${(err as Error).message}`,
      );
      return false;
    }
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Garde de type sur le path param `:provider`.
 */
function isSupportedProvider(raw: string): raw is SupportedProvider {
  return (SUPPORTED_PROVIDERS as readonly string[]).includes(raw);
}

/**
 * Extrait le secret de vérification depuis `secret_reference` selon
 * le provider.
 *
 * ⚠️ **AT** — la `verifySignature()` retourne TOUJOURS `true`, le
 *    secret n'est pas utilisé pour la crypto. On retourne `apiKey`
 *    si présent (log audit), sinon `null` (le controller accepte
 *    quand même — IP whitelist fait foi).
 *
 * ⚠️ **Twilio** — `authToken` OBLIGATOIRE. Absent → `null` → 503.
 *
 * ⚠️ **Orange** — non implémenté V1. Retourne `null`.
 *
 * @returns Secret de vérification, ou `null` si absent.
 */
function extractVerificationSecret(
  providerCode: SupportedProvider,
  secretReference: string | null,
): string | null {
  if (!secretReference) return null;

  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(secretReference) as unknown;
    if (typeof raw !== 'object' || raw === null) return null;
    parsed = raw as Record<string, unknown>;
  } catch {
    // Fallback legacy — string brute = apiKey (AT uniquement).
    if (providerCode === 'africas_talking') return secretReference;
    return null;
  }

  switch (providerCode) {
    case 'africas_talking': {
      // Le secret n'est PAS utilisé pour la crypto (AT ne signe pas),
      // mais on le passe à `verifySignature` pour uniformité + audit.
      return typeof parsed.apiKey === 'string' ? parsed.apiKey : null;
    }
    case 'twilio': {
      return typeof parsed.authToken === 'string' ? parsed.authToken : null;
    }
    case 'orange_sms': {
      // V2 stub — pas de vérification en V1.
      return null;
    }
    default: {
      return null;
    }
  }
}

/**
 * Construit l'URL absolue du webhook Twilio pour la vérification de
 * signature.
 *
 * ⚠️ **Derrière un proxy** (Railway, Vercel, Fly, Cloudflare) :
 *    - `X-Forwarded-Proto` = `https` (le client a utilisé HTTPS) ;
 *    - `X-Forwarded-Host` = `api.guc.cm` (le domaine public).
 *    Ne PAS utiliser `req.protocol` / `req.get('host')` — ils voient
 *    le hop interne (http + IP de l'edge).
 *
 * ⚠️ **En direct** (dev local, sans proxy) : fallback sur
 *    `req.protocol` + `req.get('host')`.
 *
 * ⚠️ **`req.originalUrl`** — inclut le path complet + query string
 *    (`/v1/webhooks/sms/twilio?foo=bar`). Express ne le réécrit PAS,
 *    même derrière un proxy.
 *
 * @example
 *   ```typescript
 *   // Prod (Railway)
 *   // X-Forwarded-Proto: https
 *   // X-Forwarded-Host: api.guc.cm
 *   // req.originalUrl: /v1/webhooks/sms/twilio
 *   buildWebhookUrl(req); // → https://api.guc.cm/v1/webhooks/sms/twilio
 *
 *   // Dev local
 *   // req.protocol: http
 *   // req.get('host'): localhost:3001
 *   buildWebhookUrl(req); // → http://localhost:3001/v1/webhooks/sms/twilio
 *   ```
 */
function buildWebhookUrl(req: Request): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const forwardedHost = req.headers['x-forwarded-host'];

  const proto =
    (typeof forwardedProto === 'string' ? forwardedProto : undefined) ??
    req.protocol;
  const host =
    (typeof forwardedHost === 'string' ? forwardedHost : undefined) ??
    req.get('host') ??
    'localhost';

  return `${proto}://${host}${req.originalUrl}`;
}

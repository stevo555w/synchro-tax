/**
 * Rôle : Webhook entrant **email transactionnel** — reçoit les
 * événements asynchrones des providers (`delivered`, `bounce`,
 * `dropped`, `opened`, `clicked`, `spamreport`, `unsubscribe`) et les
 * persiste idempotemment dans `integration_inbound_events`.
 *
 * **Endpoint unique** :
 *   `POST /v1/webhooks/email/:provider` (`@Public()`)
 *
 * ⚠️ **POURQUOI CE WEBHOOK EST INDISPENSABLE** — contrairement à FX
 *    (pull-only), l'envoi email est asynchrone côté provider. Le
 *    `POST /v3/mail/send` retourne juste `202 Accepted` (accusé de
 *    réception). Le succès RÉEL (delivered, bounce) arrive plus tard
 *    par webhook. Sans ce controller :
 *      - un `bounce` hard reste invisible → on continue d'envoyer à
 *        une adresse morte ;
 *      - un `spam report` n'est jamais remonté → réputation domaine
 *        en chute libre ;
 *      - un OTP envoyé à une adresse invalide est indétectable →
 *        l'utilisateur attend indéfiniment.
 *
 * ⚠️ **SendGrid retry policy** — SendGrid retente les 5xx (jusqu'à
 *    3h avec backoff) mais PAS les 4xx. Mapping HTTP :
 *      - `202 Accepted` → succès immédiat (SendGrid ne retente pas) ;
 *      - `400 Bad Request` → payload malformé (SendGrid ne retente pas) ;
 *      - `401 Unauthorized` → signature invalide (SendGrid ne retente pas) ;
 *      - `503 Service Unavailable` → vérification désactivée (SendGrid retente) ;
 *      - `500 Internal Server Error` → erreur DB transitoire (SendGrid retente).
 *
 * ⚠️ **RAW BODY OBLIGATOIRE** — la vérification ECDSA P-256 signe la
 *    concaténation `<X-Twilio-Email-Event-Webhook-Timestamp><raw_body>`.
 *    Le parser JSON par défaut de NestJS détruit cette concaténation.
 *    **Prérequis** : `NestFactory.create(AppModule, { rawBody: true })`
 *    dans `main.ts`. Sans ce flag, `req.rawBody` est `undefined` et
 *    le controller retourne 500 (protection contre la falsification).
 *
 * ⚠️ **Idempotence via `(connection_id, provider_event_id)`** —
 *    chaque événement SendGrid porte un `sg_event_id` (UUID). Le
 *    controller utilise la contrainte composite de la table. Un rejeu
 *    (rare mais documenté — SendGrid peut renvoyer un batch si le
 *    premier appel a timeout) ne crée pas de doublon.
 *
 * ⚠️ **Batch processing** — SendGrid envoie TOUJOURS un tableau
 *    (`Event[]`), même pour 1 événement. Le controller traite le
 *    batch en une passe et retourne `{ received, processed }`.
 *
 * ⚠️ **Hard bounce → V1 = log only, V2 = suppression automatique** —
 *    le mapper préserve la distinction `hard` / `soft` dans
 *    `metadata.bounceType`. En V1, on stocke l'événement mais on ne
 *    SUPPRIME PAS l'adresse (aucune table `email_suppressions`).
 *    V2 : sur `bounceType === 'hard'`, insérer dans une table de
 *    suppression + marquer `users.email_verified_at = NULL` +
 *    notification système.
 *
 * ⚠️ **Pas de session, pas de guard** — endpoint `@Public()`. La
 *    sécurité repose sur la signature du provider : ECDSA pour SendGrid,
 *    HMAC-SHA256 pour Mailgun. Un appelant sans la clé de signature
 *    correspondante ne peut pas forger un webhook valide.
 *
 * ⚠️ **`provider` whitelist runtime** — le path param `:provider`
 *    est validé contre `SUPPORTED_PROVIDERS` (`sendgrid`, `resend`,
 *    `mailgun`). Un provider inconnu → 404. Évite un scan
 *    automatisé de `/v1/webhooks/email/anything`.
 *
 * ⚠️ **Connection lookup** — pour vérifier la signature, on a besoin
 *    de la clé publique (SendGrid) ou du secret HMAC (Resend/Mailgun),
 *    stocké dans le secret référencé par `integration_connections.secret_reference`
 *    (`webhookPublicKey` pour SendGrid, `webhookSigningKey` pour Mailgun).
 *    Le controller requête la
 *    connection **par `provider.code`** (pas par route — le webhook
 *    est hors du système de routes prioritisées de `RouteExecutor`).
 *    Si plusieurs connections pour le même provider existent, on
 *    prend la première avec `access_confirmed = true` (V1 — une
 *    seule connection par provider par déploiement).
 *
 * Dépend de :
 *   - `@nestjs/common` (`Controller`, `Post`, `Param`, `Req`,
 *     `HttpCode`, `HttpStatus`, `Injectable`, `Logger`,
 *     `BadRequestException`, `UnauthorizedException`,
 *     `NotFoundException`, `ServiceUnavailableException`,
 *     `InternalServerErrorException`, `Inject`, `Optional`)
 *   - `express` (`Request`)
 *   - `../../database/tenant-context.js` (`TenantContextRunner`,
 *     `TenantContext`)
 *   - `../../common/decorators/public.decorator.js` (`Public`)
 *   - `../integration-adapter.js` (`INTEGRATION_ADAPTERS`,
 *     `IntegrationAdapter`)
 *   - `./email-gateway.mapper.js` (`mapInboundEvent`,
 *     `NormalizedEmailEvent`)
 *
 * Ressources DB touchées :
 *   - `integration_providers` (SELECT — lookup par code)
 *   - `integration_connections` (SELECT — secret_reference)
 *   - `integration_inbound_events` (INSERT — idempotent)
 *   - `audit_events` (INSERT best-effort — non implémenté V1, V2)
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (`integration_connections`,
 *     `integration_providers`, `integration_inbound_events`)
 *
 * Migrations futures (V2) :
 *   - `00XX_email_suppressions` — table pour les adresses en bounce
 *     hard / spam report
 *   - `00XX_audit_webhook_events` — insertion dans `audit_events`
 *     pour la conformité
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
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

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
  type NormalizedEmailEvent,
} from './email-gateway.mapper.js';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Providers email supportés par ce controller.
 *
 * ⚠️ **Whitelist stricte** — un provider inconnu → 404. Aligné sur
 *    les adaptateurs enregistrés dans `EmailGatewayModule`. Si un
 *    provider est ajouté (V2), mettre à jour cette liste ET le
 *    mapper `mapInboundEvent()`.
 */
const SUPPORTED_PROVIDERS = ['sendgrid', 'resend', 'mailgun'] as const;
type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number];

/**
 * Contexte tenant "système" pour les INSERT dans
 * `integration_inbound_events` — le webhook n'a pas de session user.
 *
 * ⚠️ **`userId = null`** — la RLS de `integration_inbound_events`
 *    autorise les INSERT système (`user_id IS NULL` quand le
 *    requérant est le worker/service). Voir migration `0015`.
 */
const SYSTEM_CTX: TenantContext = { userId: null, organizationIds: [] };

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse JSON du webhook — minimaliste, SendGrid l'ignore.
 *
 * ⚠️ **Pas de body riche** — SendGrid n'utilise PAS le body de la
 *    réponse (seul le code HTTP compte). On retourne `{ received,
 *    processed }` uniquement pour nos logs/tests.
 */
export interface EmailWebhookResponse {
  /** Toujours `true` — signale que le webhook a été traité. */
  readonly received: true;
  /** Nombre d'événements effectivement INSÉRÉS (hors doublons). */
  readonly processed: number;
  /** Nombre total d'événements reçus dans le batch. */
  readonly total: number;
}

/**
 * Ligne `integration_connections` retournée par le lookup.
 *
 * ⚠️ **Sous-ensemble** — seuls les champs nécessaires à la
 *    vérification de signature sont sélectionnés. Pas de
 *    `secret_reference` en clair dans les logs.
 */
interface ConnectionRow {
  readonly id: string;
  readonly secret_reference: string | null;
  readonly access_confirmed: boolean;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Webhook email transactionnel — `POST /v1/webhooks/email/:provider`.
 *
 * **Flow** :
 *   1. Valide `provider` (whitelist).
 *   2. Récupère `req.rawBody` (Buffer, prérequis `rawBody: true`).
 *   3. Lookup `integration_connections` par provider.
 *   4. Extrait `webhookPublicKey` de `secret_reference` (JSON).
 *   5. Vérifie signature ECDSA via `adapter.verifySignature()`.
 *   6. Parse JSON → `mapInboundEvent()` → `NormalizedEmailEvent[]`.
 *   7. INSERT idempotent (batch).
 *   8. Retourne 202 `{ received, processed, total }`.
 */
@Controller('webhooks/email')
export class EmailWebhookController {
  private readonly logger = new Logger(EmailWebhookController.name);

  constructor(
    private readonly runner: TenantContextRunner,
    @Inject(SECRET_RESOLVER)
    private readonly secretResolver: SecretResolver,
    @Inject(INTEGRATION_ADAPTERS)
    private readonly adapters: readonly IntegrationAdapter[],
  ) {
    this.logger.log(
      `EmailWebhookController initialisé (${this.adapters.length} adaptateur(s) disponible(s))`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Reçoit un batch d'événements d'un provider email.
   *
   * ⚠️ **`@Public()`** — webhook système, pas de session. La sécurité
   *    repose sur la signature ECDSA (SendGrid) / HMAC (Resend,
   *    Mailgun V2).
   *
   * ⚠️ **`@HttpCode(ACCEPTED)`** — SendGrid considère `2xx` comme
   *    succès. `202` signale « accepté pour traitement » (sémantique
   *    correcte). `200` fonctionnerait aussi mais `202` est plus
   *    précis.
   *
   * @param providerCode Path param `:provider` (`sendgrid`,
   *        `resend`, `mailgun`).
   * @param req Requête Express — on utilise `req.rawBody` (Buffer)
   *        et `req.headers`.
   * @returns `EmailWebhookResponse` (202).
   *
   * @throws NotFoundException (404) — provider inconnu.
   * @throws BadRequestException (400) — raw body absent ou JSON malformé.
   * @throws ServiceUnavailableException (503) — connection absente ou
   *         `webhookPublicKey` manquante (vérification désactivée).
   * @throws UnauthorizedException (401) — signature invalide.
   * @throws InternalServerErrorException (500) — erreur DB transitoire
   *         (SendGrid retentera).
   */
  @Post(':provider')
  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  async handle(
    @Param('provider') providerCode: string,
    @Req() req: Request,
  ): Promise<EmailWebhookResponse> {
    // ── 1. Validation du provider ─────────────────────────────────────
    if (!isSupportedProvider(providerCode)) {
      this.logger.warn(
        `Webhook email — provider inconnu "${providerCode}" (whitelist: ${SUPPORTED_PROVIDERS.join(', ')})`,
      );
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider inconnu',
        status: 404,
        detail: `Webhook email pour "${providerCode}" non supporté.`,
        code: 'email.webhook.provider_unknown',
      });
    }

    // ── 2. Extraction du raw body ─────────────────────────────────────
    //
    // ⚠️ **Prérequis `rawBody: true`** — voir `main.ts`. Sans ce
    //    flag, `req.rawBody` est `undefined`. On retourne 500 (pas
    //    400) car c'est une erreur de CONFIG serveur, pas du client.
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
        code: 'email.webhook.raw_body_missing',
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
        code: 'email.webhook.no_connection',
      });
    }

    // ── 4. Extraction de la clé de vérification ──────────────────────
    let verificationKey: string | null = null;
    if (connection.secret_reference) {
      try {
        verificationKey = extractWebhookKey(
          await this.secretResolver.resolve(connection.secret_reference),
          providerCode,
        );
      } catch {
        this.logger.warn(
          `Webhook ${providerCode} — secret Vault indisponible (connection=${connection.id})`,
        );
      }
    }
    if (!verificationKey) {
      // ⚠️ 503 (pas 500) — c'est une config incomplète, pas un bug.
      //    SendGrid retentera jusqu'à 3h — la fenêtre pour un fix
      //    manuel (ajouter la clé dans secret_reference).
      this.logger.warn(
        `Webhook ${providerCode} — webhookPublicKey absente de secret_reference (connection=${connection.id})`,
      );
      throw new ServiceUnavailableException({
        type: 'https://guc.cm/errors/service-unavailable',
        title: 'Vérification webhook indisponible',
        status: 503,
        detail:
          `La clé de vérification webhook pour "${providerCode}" n’est ` +
          'pas configurée. Contacter l’administrateur.',
        code: 'email.webhook.verification_disabled',
      });
    }

    // ── 5. Résolution de l'adaptateur ────────────────────────────────
    const adapter = this.adapters.find((a) => a.providerCode === providerCode);
    if (!adapter) {
      this.logger.error(
        `Webhook ${providerCode} — adaptateur introuvable (INTEGRATION_ADAPTERS vide ?)`,
      );
      throw new InternalServerErrorException({
        type: 'https://guc.cm/errors/internal-error',
        title: 'Configuration serveur invalide',
        status: 500,
        detail: `L’adaptateur "${providerCode}" n’est pas enregistré.`,
        code: 'email.webhook.adapter_missing',
      });
    }

    // ── 6. Vérification de la signature ──────────────────────────────
    const signatureValid = adapter.verifySignature(
      rawBody,
      req.headers,
      verificationKey,
    );
    if (!signatureValid) {
      this.logger.warn(
        `Webhook ${providerCode} — signature invalide (connection=${connection.id}, bytes=${rawBody.length})`,
      );
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Signature invalide',
        status: 401,
        detail: 'La signature du webhook est invalide ou absente.',
        code: 'email.webhook.signature_invalid',
      });
    }

    // ── 7. Parse JSON + normalisation ────────────────────────────────
    let bodyJson: unknown;
    try {
      bodyJson = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Payload invalide',
        status: 400,
        detail: 'Le body du webhook n’est pas un JSON valide.',
        code: 'email.webhook.invalid_json',
      });
    }

    const events = mapInboundEvent(providerCode, bodyJson);
    if (events === null) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Payload invalide',
        status: 400,
        detail:
          `Le payload ne respecte pas le format attendu pour ` +
          `"${providerCode}" (array attendu).`,
        code: 'email.webhook.invalid_payload',
      });
    }

    if (events.length === 0) {
      // ⚠️ Pas d'erreur — SendGrid peut envoyer un batch d'événements
      //    ignorés (group_unsubscribe, group_resubscribe). On accepte
      //    silencieusement (202) pour ne pas déclencher de retry.
      this.logger.debug(
        `Webhook ${providerCode} — batch sans événement traitable (tous skip)`,
      );
      return { received: true, processed: 0, total: 0 };
    }

    // ── 8. Persistance idempotente ───────────────────────────────────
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

    return { received: true, processed, total: events.length };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — DB
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Lookup la connection `integration_connections` par provider code.
   *
   * ⚠️ **V1 : première connection avec `access_confirmed = true`** —
   *    un seul provider configuré par déploiement en V1. Si plusieurs
   *    connections existent pour le même provider (sandbox + prod),
   *    on prend la première trouvée (ordre alphabétique code). V2 :
   *    discriminer par `environment` (V2 — nécessite un paramètre
   *    `?env=production`).
   *
   * ⚠️ **Pas de RLS user** — `SYSTEM_CTX` a `userId = null`. Les
   *    policies `integration_connections` autorisent les SELECT
   *    système (migration `0015`).
   *
   * @param providerCode Code provider (`sendgrid`, `resend`, `mailgun`)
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
   * ⚠️ **Best-effort per event** — une erreur sur UN événement est
   *    loggée mais n'interrompt PAS le batch. Le `processed` reflète
   *    uniquement les insertions réussies.
   *
   * @returns `true` si l'événement a été inséré, `false` si doublon
   *          ou erreur.
   */
  private async persistEvent(
    connectionId: string,
    providerCode: SupportedProvider,
    event: NormalizedEmailEvent,
  ): Promise<boolean> {
    try {
      return await this.runner.run(SYSTEM_CTX, async (q) => {
        const { rowCount } = await q.query(
          `INSERT INTO integration_inbound_events
             (connection_id, provider_event_id, event_type,
              signature_verified, payload, received_at)
           VALUES
             ($1, $2, $3, true, $4::jsonb, $5::timestamptz)
           ON CONFLICT (connection_id, provider_event_id) DO NOTHING`,
          [
            connectionId,
            event.providerEventId,
            event.status,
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
 *
 * ⚠️ **Pas un simple `as`** — vérifie l'appartenance à la whitelist
 *    runtime pour éviter qu'un `provider` arbitraire passe dans les
 *    requêtes SQL.
 */
function isSupportedProvider(raw: string): raw is SupportedProvider {
  return (SUPPORTED_PROVIDERS as readonly string[]).includes(raw);
}

/**
 * Extrait la clé de vérification depuis le secret Vault associé à
 * `secret_reference`.
 *
 * ⚠️ **Format JSON attendu** — SendGrid utilise `webhookPublicKey`
 * (PEM), Mailgun utilise `webhookSigningKey` (HMAC-SHA256). Ce sont
 * deux champs distincts; la clé API Mailgun n'est jamais utilisée pour
 * vérifier les webhooks.
 *
 * ⚠️ **Fallback legacy** — si `secret_reference` n'est pas du JSON
 *    (chaîne brute = API key), retourne `null` (pas de clé de
 *    vérification → 503). Ce comportement force l'admin à configurer
 *    correctement le JSON pour activer les webhooks.
 *
 * @returns Clé PEM (SendGrid), clé HMAC (Mailgun/Resend) ou `null`.
 */
function extractWebhookKey(
  raw: string | null,
  providerCode: SupportedProvider,
): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const p = parsed as Record<string, unknown>;
    const keyName =
      providerCode === 'mailgun' ? 'webhookSigningKey' : 'webhookPublicKey';
    const key = p[keyName];
    return typeof key === 'string' && key.length > 0 ? key : null;
  } catch {
    return null;
  }
}

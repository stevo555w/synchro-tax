/**
 * Rôle : **Transformations pures** entre GUC et les providers SMS
 * transactionnel (Africa's Talking V1, Twilio V1, Orange SMS V2 stub).
 * Couvre **3 axes** :
 *
 *   1. **Outbound (send)** — GUC `GucSmsPayload` → body form-urlencoded
 *      du provider (`toAfricasTalkingForm`, `toTwilioForm`). Le client
 *      (`sms-gateway.client.ts`) construit la requête HTTP avec ces
 *      fonctions et envoie via `POST` form-urlencoded.
 *
 *   2. **Inbound (webhook)** — événements bruts du provider (delivery
 *      reports / status callbacks) → `NormalizedSmsEvent`. Le webhook
 *      controller persiste ces événements dans `integration_inbound_events`
 *      (idempotence par `providerEventId`).
 *
 *   3. **HTTP normalization** — code HTTP distant → `IntegrationStatus`
 *      + `IntegrationError`. **Duplication délibérée** avec les mappers
 *      `email-gateway` et `fx-rates` pour préserver l'autonomie de
 *      chaque provider folder.
 *
 * ⚠️ **Pure functions uniquement** — pas d'injection NestJS, pas
 *    d'appel réseau, pas d'accès DB. Testable en isolation.
 *
 * ⚠️ **PAS DE BATCH — divergence vs email** :
 *      - **SendGrid** (email) envoie `Event[]` (array) → mapper
 *        retourne `NormalizedEmailEvent[]` ;
 *      - **AT et Twilio** (SMS) envoient **un seul événement** par
 *        requête → `mapInboundEvent` retourne un tableau à 0 ou 1
 *        élément. La sémantique `null` (provider/structure invalide)
 *        reste distincte de `[]` (provider valide, événement skippé).
 *
 * ⚠️ **PAS DE TIMESTAMP NATIF — divergence vs email** :
 *      - **SendGrid** inclut `timestamp` (Unix seconds) dans chaque
 *        événement → converti en ISO 8601 par le mapper ;
 *      - **AT et Twilio** n'incluent **PAS** d'horodatage dans leur
 *        payload (uniquement des identifiants et statuts) → le mapper
 *        utilise `new Date().toISOString()` (heure de réception côté
 *        GUC). C'est **accepté** : l'important est l'ORDERING et la
 *        fraîcheur, pas la précision sub-seconde. Document cette
 *        limitation dans le use-case facture.
 *
 * ⚠️ **Idempotence dérivée** — ni AT ni Twilio ne fournissent un
 *    identifiant d'événement (comme `sg_event_id` SendGrid). Le mapper
 *    construit `providerEventId = ${providerMessageId}-${rawStatus}` :
 *      - `ATXid_abc-Success` (AT delivered) ;
 *      - `SMabc-delivered` (Twilio delivered).
 *    Conséquence : un **rejeu du même statut** (webhook retry pour une
 *    transition ratée) est **dédupliqué** par la contrainte UNIQUE sur
 *    `provider_event_id`. En revanche, une **transition de statut**
 *    (`Submitted` → `Success`) crée **2 événements distincts** — c'est
 *    correct (deux étapes du cycle de vie).
 *
 * ⚠️ **Statuts unifiés `NormalizedSmsStatus`** — sur-ensemble des 3
 *    providers, calibré pour la **décision retry** :
 *      - `queued`     : provider a accepté, pas encore soumis au carrier ;
 *      - `sent`       : soumis au carrier, en cours de transmission ;
 *      - `delivered`  : carrier confirme la livraison au handset ;
 *      - `failed`     : échec au niveau carrier (transient, retry
 *        possible côté use-case) ;
 *      - `rejected`   : échec définitif (numéro invalide, sender bloqué,
 *        crédit insuffisant, blacklist) — **pas de retry** ;
 *      - `undelivered`: statut AT/Twilio explicite (handset éteint,
 *        SIM inactive) — traité comme `failed` pour le retry, mais
 *        conservé dans `rawStatus` pour le diagnostic.
 *    Le caller (`sms-reconciler` worker) décide retry/pas-retry selon
 *    `status`, `rawStatus` et le compteur d'essais.
 *
 * ⚠️ **`hard` vs `soft` failure** — contrairement à l'email (bounce
 *    hard = email invalide), un SMS peut échouer pour des raisons
 *    **transitoires** (réseau, handset éteint) ou **définitives**
 *    (numéro invalide). Le mapper conserve la distinction via
 *    `status` (`rejected` = définitif, `failed`/`undelivered` =
 *    potentiellement transient) et `metadata.failureReason`. Ne PAS
 *    désactiver automatiquement un numéro sur `failed` — seulement
 *    sur `rejected` avec `failureReason` dans la liste des définitifs.
 *
 * ⚠️ **Pas de PII dans `metadata`** — le mapper inclut les champs
 *    utiles pour le debug (`networkCode`, `errorCode`, `failureReason`,
 *    `from`), mais **PAS le contenu du SMS** (qui pourrait contenir
 *    un OTP en clair). Le webhook controller stocke l'événement
 *    complet en DB via JSONB, mais `metadata` reste compact.
 *
 * Dépend de : AUCUN (pure functions, zéro import)
 *
 * Ressources DB touchées : AUCUNE (pure transformation)
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (tables integration_*)
 *   - `0023_integration_addons` (plans/subscriptions — gate payant)
 *
 * Migrations futures (V2 — inbound SMS) :
 *   - `00XX_inbound_sms` — table pour les SMS entrants (réponses,
 *     opt-out `STOP`). Pas implémenté en V1 (focus delivery reports).
 */

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — PAYLOAD GUC (outbound)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload interne GUC pour un envoi SMS — consommé par
 * `toAfricasTalkingForm()` et `toTwilioForm()` pour construire le
 * body form-urlencoded du provider.
 *
 * ⚠️ **`to` en E.164 obligatoire** — `+237655000000`. Le caller
 *    (use-case `SendSmsUseCase`) normalise avant d'appeler
 *    `RouteExecutor`. Le mapper ne fait PAS de normalisation —
 *    il envoie tel quel (le provider rejette si invalide).
 *
 * ⚠️ **`message` ≤ 160 chars** — un SMS long est facturé en plusieurs
 *    segments. Pour les OTP (6 chiffres) et notifications courtes,
 *    pas de problème. Pour les messages longs, prévenir le caller
 *    dans le use-case (documenter dans le template i18n).
 *
 * ⚠️ **`senderId` optionnel** — override du `SMS_DEFAULT_SENDER_ID`.
 *    Doit être enregistré chez l'opérateur (Cameroun, via AT ou
 *    Twilio). Un sender ID non enregistré → `rejected` côté provider.
 */
export interface GucSmsPayload {
  /** Numéro destinataire au format E.164 (`+237655000000`). */
  readonly to: string;

  /** Contenu du SMS (≤ 160 chars recommandé, segments au-delà). */
  readonly message: string;

  /** Override du sender ID par défaut (optionnel). */
  readonly senderId?: string;

  /**
   * Custom args — propagés dans les webhooks si le provider les
   * supporte (Twilio : `StatusCallback` peut inclure des paramètres
   * query string ; AT : non supporté). V1 : inutilisé, réservé V2.
   */
  readonly customArgs?: Readonly<Record<string, string>>;
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — STATUTS UNIFIÉS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Statut normalisé d'un SMS — sur-ensemble des providers, calibré
 * pour la **décision retry** côté use-case.
 *
 * ⚠️ **Ordre chronologique** — un SMS traverse généralement :
 *    `queued` → `sent` → `delivered`. Les branches d'échec :
 *    `failed` (retry possible), `rejected` (définitif),
 *    `undelivered` (carrier-side failure).
 *
 * ⚠️ **`failed` vs `rejected` — distinction critique** :
 *      - `failed` : retry recommandé (transient — réseau, handset
 *        éteint, SMSC congestionné) ;
 *      - `rejected` : **PAS de retry** (définitif — numéro invalide,
 *        sender bloqué, crédit épuisé, blacklist) ;
 *      - `undelivered` : traité comme `failed` pour le retry, mais
 *        conservé pour distinguer "jamais arrivé" de "erreur technique
 *        côté provider".
 */
export type NormalizedSmsStatus =
  | 'queued' // Provider a accepté, pas encore soumis au carrier
  | 'sent' // Soumis au carrier, en cours de transmission
  | 'delivered' // Carrier confirme la livraison au handset
  | 'failed' // Échec transient (retry possible)
  | 'rejected' // Échec définitif (pas de retry)
  | 'undelivered'; // Carrier-side failure explicite (handset éteint, SIM inactive)

/**
 * Événement SMS normalisé — forme unique consommée par le webhook
 * controller pour tous les providers.
 *
 * ⚠️ **Idempotence garantie par `providerEventId`** — le webhook
 *    controller fait `INSERT ... ON CONFLICT (connection_id,
 *    provider_event_id) DO NOTHING`. Un rejeu ne crée pas de doublon.
 *
 * ⚠️ **`timestamp` en ISO 8601 UTC — heure de RÉCEPTION** — ni AT
 *    ni Twilio ne fournissent d'horodatage du webhook. Le mapper
 *    utilise `new Date().toISOString()`. Ce n'est PAS l'heure
 *    d'envoi du SMS, ni l'heure de livraison côté carrier — c'est
 *    l'heure à laquelle GUC a reçu la notification. Utile pour
 *    l'ordering des événements côté DB (création d'un log), pas
 *    pour l'audit contractuel.
 *
 * ⚠️ **`metadata` JSONB-sérialisable** — champs utiles pour le
 *    debug mais VOLONTAIREMENT compacts (< 1 KB par événement).
 *    Ne JAMAIS inclure le contenu du SMS (PII potentielle — OTP).
 */
export interface NormalizedSmsEvent {
  /** ID d'événement dérivé — clé d'idempotence en DB. */
  readonly providerEventId: string;

  /** ID du message chez le provider (AT `ATXid_xxx`, Twilio `SMxxx`). */
  readonly providerMessageId: string;

  /** Numéro destinataire (E.164). */
  readonly recipient: string;

  /** Statut normalisé. */
  readonly status: NormalizedSmsStatus;

  /** Timestamp ISO 8601 UTC (heure de réception côté GUC). */
  readonly timestamp: string;

  /** Raison humaine (failureReason, ErrorMessage). */
  readonly reason?: string;

  /**
   * Métadonnées additionnelles (rawStatus, networkCode, errorCode,
   * from, retryCount). JSONB-sérialisable.
   */
  readonly metadata?: Readonly<Record<string, unknown>>;
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — WEBHOOK AFRICA'S TALKING (inbound wire format)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Événement brut Africa's Talking — forme du body form-urlencoded
 * envoyé par AT vers l'URL de webhook configurée (delivery reports).
 *
 * ⚠️ **AT utilise `application/x-www-form-urlencoded`** — le webhook
 *    controller parse le body via `querystring.parse()` avant d'appeler
 *    `fromAfricasTalkingEvent()`. Le mapper reçoit un objet parsé, PAS
 *    la string brute.
 *
 * ⚠️ **Pas de signature** — AT ne signe PAS ses webhooks. La sécurité
 *    repose sur une **IP whitelist** côté controller. Voir
 *    `AfricasTalkingAdapter.verifySignature()` (retourne toujours `true`).
 *
 * ⚠️ **AT envoie un événement par requête** — pas de batch. Le mapper
 *    retourne un tableau à 0 ou 1 élément via `mapInboundEvent`.
 *
 * Champs AT (delivery reports) :
 *   - `id` : ID du message (`ATXid_xxx`) — corrélation avec `collect` ;
 *   - `status` : statut brut AT (`Success`, `Failed`, `Rejected`,
 *     `Submitted`, `Queued`) ;
 *   - `phoneNumber` : numéro destinataire au format E.164 ;
 *   - `networkCode` : code MNO (MCC+MNC, ex. `62401` Cameroun MTN) ;
 *   - `failureReason` : raison d'échec (`InsufficientCredit`,
 *     `AbsentSubscriber`, `InvalidPhoneNumber`, …) ;
 *   - `retryCount` : nombre de retries AT déjà effectués (info).
 *
 * @see https://developers.africastalking.com/docs/sms/notifications
 */
export interface AfricasTalkingEvent {
  /** ID du message — clé de corrélation. */
  readonly id: string;
  /** Statut brut AT. */
  readonly status: string;
  /** Numéro destinataire (E.164). */
  readonly phoneNumber: string;
  /** Code MNO (MCC+MNC). */
  readonly networkCode?: string;
  /** Raison d'échec (si `status` = `Failed` ou `Rejected`). */
  readonly failureReason?: string;
  /** Nombre de retries AT déjà effectués. */
  readonly retryCount?: number;
  /** Paramètres additionnels renvoyés par AT (`linkId`, `description`). */
  readonly [key: string]: unknown;
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — WEBHOOK TWILIO (inbound wire format)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Événement brut Twilio — forme du body form-urlencoded envoyé par
 * Twilio vers l'URL de webhook `StatusCallback`.
 *
 * ⚠️ **Twilio utilise `application/x-www-form-urlencoded`** — le
 *    webhook controller parse le body avant d'appeler
 *    `fromTwilioEvent()`. Le mapper reçoit un objet parsé.
 *
 * ⚠️ **Twilio SIGNE ses webhooks** — HMAC-SHA1 (header
 *    `X-Twilio-Signature`, vérifié par
 *    `TwilioAdapter.verifySignature()`). Le controller DOIT injecter
 *    `x-webhook-url` (URL absolue du POST) dans les headers AVANT
 *    l'appel à `verifySignature`.
 *
 * ⚠️ **Twilio envoie un événement par requête** — pas de batch.
 *
 * Champs Twilio (status callbacks) :
 *   - `MessageSid` : SID Twilio du message (`SMxxx`) — corrélation ;
 *   - `MessageStatus` : statut brut Twilio (`queued`, `sent`,
 *     `delivered`, `undelivered`, `failed`) ;
 *   - `To` : numéro destinataire (E.164) ;
 *   - `From` : numéro émetteur (info) ;
 *   - `ErrorCode` : code erreur Twilio (ex. `30003` = handset unreachable) ;
 *   - `ErrorMessage` : description humaine de l'erreur ;
 *   - `SmsStatus` : alias obsolète de `MessageStatus` (backward compat).
 *
 * @see https://www.twilio.com/docs/messaging/guides/webhook-request
 */
export interface TwilioEvent {
  /** SID Twilio du message — clé de corrélation. */
  readonly MessageSid: string;
  /** Statut brut Twilio (`MessageStatus` ou `SmsStatus`). */
  readonly MessageStatus?: string;
  /** Alias obsolète — même valeur que `MessageStatus`. */
  readonly SmsStatus?: string;
  /** Numéro destinataire (E.164). */
  readonly To: string;
  /** Numéro émetteur (E.164, info). */
  readonly From?: string;
  /** Code erreur Twilio (numérique en string). */
  readonly ErrorCode?: string;
  /** Description humaine de l'erreur. */
  readonly ErrorMessage?: string;
  /** Paramètres additionnels (`AccountSid`, `ApiVersion`, …). */
  readonly [key: string]: unknown;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES — MAPPING STATUTS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Mapping Africa's Talking `status` → `NormalizedSmsStatus`.
 *
 * ⚠️ **AT utilise `Submitted` (soumis au carrier) — différent de
 *    `Queued` (en file côté AT)**. Les deux sont mappés à `sent` et
 *    `queued` respectivement, mais AT ne distingue pas toujours.
 *
 * ⚠️ **`Failed` = transient, `Rejected` = définitif** — la distinction
 *    est cruciale pour le retry. Voir `GucSmsPayload` JSDoc.
 *
 * ⚠️ **Valeurs inconnues → `null`** — si AT introduit un nouveau
 *    statut, le mapper skippe (pas de faux positif). Le caller log
 *    un WARN.
 */
const AT_STATUS_TO_NORMALIZED: Readonly<
  Record<string, NormalizedSmsStatus | null>
> = {
  // En cours (accepté par AT, pas encore soumis au carrier)
  queued: 'queued',
  // En cours (soumis au carrier, attente de livraison)
  submitted: 'sent',
  // Succès définitif
  success: 'delivered',
  // Échec transient (retry possible)
  failed: 'failed',
  // Échec définitif (blacklist, numéro invalide, crédit insuffisant)
  rejected: 'rejected',
};

/**
 * Mapping Twilio `MessageStatus` → `NormalizedSmsStatus`.
 *
 * ⚠️ **Twilio utilise `queued` ET `accepted` pour l'état initial** —
 *    `accepted` = Twilio a accepté, `queued` = en file d'envoi. Les
 *    deux sont mappés à `queued`.
 *
 * ⚠️ **`undelivered` = `failed` pour le retry** — mais conservé dans
 *    `rawStatus` (metadata) pour distinguer les causes (handset
 *    éteint vs carrier down).
 *
 * ⚠️ **`read` = WhatsApp only** — ignoré en SMS. Le mapper retourne
 *    `null` (skip) — V1 SMS ne traite pas WhatsApp.
 */
const TWILIO_STATUS_TO_NORMALIZED: Readonly<
  Record<string, NormalizedSmsStatus | null>
> = {
  // Initial
  queued: 'queued',
  accepted: 'queued',
  // En cours
  sending: 'sent',
  sent: 'sent',
  // Succès définitif
  delivered: 'delivered',
  // Échec (distinction conservée via rawStatus)
  undelivered: 'undelivered',
  failed: 'failed',
  // WhatsApp-only (ignoré pour SMS V1)
  read: null,
  receiving: null,
  received: null,
};

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Valide un numéro au format E.164 — sanity check (`+[1-9][0-9]{7,14}`).
 * Retourne `null` si invalide.
 *
 * ⚠️ **PAS une validation complète** — la vraie validation est côté
 *    backend auth (`AUTH_PHONE_E164_REGEX`). Le mapper refuse les
 *    formats clairement malformés pour éviter d'envoyer des webhooks
 *    corrompus à la DB.
 */
function normalizePhoneE164(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\+[1-9][0-9]{7,14}$/.test(trimmed)) return null;
  return trimmed;
}

// ══════════════════════════════════════════════════════════════════════════════
// OUTBOUND — GUC → Provider (form-urlencoded)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Construit les champs form-urlencoded pour `POST /version1/messaging`
 * Africa's Talking.
 *
 * ⚠️ **AT exige `username` + `apiKey`** — le `username` est inclus
 *    dans le body, l'`apiKey` dans le header `apiKey` (non inclus ici).
 *
 * ⚠️ **Sender ID** — `payload.senderId` override `secret.senderId`
 *    (qui peut être `null` → pas de `from` dans le body → AT utilise
 *    son défaut global).
 *
 * @param payload Payload GUC validé
 * @param username Username AT (`sandbox` en test, `<app>` en live)
 * @param defaultSenderId Sender ID par défaut (peut être `null`)
 * @returns Record des champs form-urlencoded — prêt à `new URLSearchParams(...).toString()`
 *
 * @example
 *   ```typescript
 *   toAfricasTalkingForm(
 *     { to: '+237655000000', message: 'Code: 482913' },
 *     'guc_app',
 *     'GUC',
 *   );
 *   // → { username: 'guc_app', to: '+237655000000', message: 'Code: 482913', from: 'GUC' }
 *   ```
 */
export function toAfricasTalkingForm(
  payload: GucSmsPayload,
  username: string,
  defaultSenderId: string | null,
): Record<string, string> {
  const form: Record<string, string> = {
    username,
    to: payload.to,
    message: payload.message,
  };
  const senderId = payload.senderId ?? defaultSenderId;
  if (senderId) form.from = senderId;
  return form;
}

/**
 * Construit les champs form-urlencoded pour `POST /2010-04-01/Accounts/{Sid}/Messages.json`
 * Twilio.
 *
 * ⚠️ **Twilio utilise des clés capitalisées** (`To`, `From`, `Body`) —
 *    contrairement à AT qui utilise lowercase (`to`, `from`, `message`).
 *    C'est une convention de l'API Twilio, ne PAS normaliser.
 *
 * ⚠️ **Sender ID** — `payload.senderId` override `fromNumber`
 *    (fromNumber est toujours fourni, jamais `null` — validé côté
 *    config).
 *
 * @param payload Payload GUC validé
 * @param fromNumber Numéro Twilio expéditeur (E.164)
 * @returns Record des champs form-urlencoded — prêt à `new URLSearchParams(...).toString()`
 *
 * @example
 *   ```typescript
 *   toTwilioForm(
 *     { to: '+237655000000', message: 'Code: 482913' },
 *     '+237650000000',
 *   );
 *   // → { To: '+237655000000', From: '+237650000000', Body: 'Code: 482913' }
 *   ```
 */
export function toTwilioForm(
  payload: GucSmsPayload,
  fromNumber: string,
): Record<string, string> {
  return {
    To: payload.to,
    From: payload.senderId ?? fromNumber,
    Body: payload.message,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// INBOUND — Africa's Talking → GUC
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Normalise UN événement Africa's Talking brut vers `NormalizedSmsEvent`.
 *
 * ⚠️ **Retourne `null` si le statut est inconnu** — si AT introduit
 *    un nouveau statut (`Expired`, `Cancelled`…), le mapper skippe.
 *    Le caller log un WARN.
 *
 * ⚠️ **Retourne `null` si champs obligatoires manquants** —
 *    `id`, `phoneNumber` sont requis pour l'idempotence et le retour
 *    au message original. Le `status` doit être reconnu.
 *
 * ⚠️ **`providerEventId = ${id}-${status}`** — un rejeu du même
 *    statut (retry webhook) ne crée pas de doublon. Une transition
 *    (`Submitted` → `Success`) crée 2 événements.
 *
 * @param raw Body parsé du webhook AT (objet `Record<string, unknown>`)
 * @returns Événement normalisé ou `null` si skippé
 */
export function fromAfricasTalkingEvent(
  raw: unknown,
): NormalizedSmsEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;

  // ── Champs obligatoires ─────────────────────────────────────────────
  const id = typeof p.id === 'string' ? p.id : null;
  if (!id) return null;

  const recipient = normalizePhoneE164(p.phoneNumber);
  if (!recipient) return null;

  const rawStatus = typeof p.status === 'string' ? p.status.toLowerCase() : '';
  if (!rawStatus) return null;

  // ── Statut normalisé (peut être null si inconnu) ────────────────────
  const status = AT_STATUS_TO_NORMALIZED[rawStatus];
  if (status === null || status === undefined) return null;

  // ── Extraction metadata ────────────────────────────────────────────
  const meta: Record<string, unknown> = { rawStatus };
  if (typeof p.networkCode === 'string') meta.networkCode = p.networkCode;
  if (typeof p.retryCount === 'number') meta.retryCount = p.retryCount;

  return {
    providerEventId: `${id}-${rawStatus}`,
    providerMessageId: id,
    recipient,
    status,
    timestamp: new Date().toISOString(),
    ...(typeof p.failureReason === 'string' && p.failureReason.length > 0
      ? { reason: p.failureReason }
      : {}),
    ...(Object.keys(meta).length > 1 ? { metadata: meta } : {}),
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// INBOUND — Twilio → GUC
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Normalise UN événement Twilio brut vers `NormalizedSmsEvent`.
 *
 * ⚠️ **Twilio envoie `MessageStatus` OU `SmsStatus`** — `MessageStatus`
 *    est le champ moderne, `SmsStatus` l'ancien (backward compat).
 *    Le mapper préfère `MessageStatus` et fallback sur `SmsStatus`.
 *
 * ⚠️ **Retourne `null` si `MessageStatus` = `received`/`receiving`/**
 *    **`read`** — ces statuts concernent les SMS **entrants** ou
 *    WhatsApp. V1 focus delivery reports sortants.
 *
 * ⚠️ **`providerEventId = ${MessageSid}-${rawStatus}`** — même logique
 *    que AT : un rejeu du même statut est dédupliqué, une transition
 *    crée un nouvel événement.
 *
 * @param raw Body parsé du webhook Twilio (objet `Record<string, unknown>`)
 * @returns Événement normalisé ou `null` si skippé
 */
export function fromTwilioEvent(raw: unknown): NormalizedSmsEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;

  // ── Champs obligatoires ─────────────────────────────────────────────
  const messageSid = typeof p.MessageSid === 'string' ? p.MessageSid : null;
  if (!messageSid) return null;

  const recipient = normalizePhoneE164(p.To);
  if (!recipient) return null;

  const rawStatus = (
    typeof p.MessageStatus === 'string'
      ? p.MessageStatus
      : typeof p.SmsStatus === 'string'
        ? p.SmsStatus
        : ''
  ).toLowerCase();
  if (!rawStatus) return null;

  // ── Statut normalisé (peut être null si WhatsApp ou inbound) ────────
  const status = TWILIO_STATUS_TO_NORMALIZED[rawStatus];
  if (status === null || status === undefined) return null;

  // ── Extraction metadata ────────────────────────────────────────────
  const meta: Record<string, unknown> = { rawStatus };
  if (typeof p.From === 'string') meta.from = p.From;
  if (typeof p.ErrorCode === 'string') meta.errorCode = p.ErrorCode;
  if (typeof p.AccountSid === 'string') meta.accountSid = p.AccountSid;

  return {
    providerEventId: `${messageSid}-${rawStatus}`,
    providerMessageId: messageSid,
    recipient,
    status,
    timestamp: new Date().toISOString(),
    ...(typeof p.ErrorMessage === 'string' && p.ErrorMessage.length > 0
      ? { reason: p.ErrorMessage }
      : {}),
    ...(Object.keys(meta).length > 1 ? { metadata: meta } : {}),
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// DISPATCHER GÉNÉRIQUE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dispatch la bonne fonction d'inbound selon le `providerCode`.
 *
 * ⚠️ **Divergence vs email — retourne `NormalizedSmsEvent[]`** (0 ou
 *    1 élément) — cohérence avec l'API du webhook controller qui
 *    attend un tableau. AT et Twilio n'envoient PAS de batch, mais le
 *    controller uniformise.
 *
 * ⚠️ **Retourne `null` pour un provider inconnu** — le controller
 *    retourne 404 `unsupported_provider`.
 *
 * ⚠️ **Retourne `[]` si provider connu mais événement skippé** — le
 *    controller log un WARN et répond 202 (pas d'erreur).
 *
 * @param providerCode Code du provider (`africas_talking`, `twilio`,
 *        `orange_sms`)
 * @param raw          Body parsé du webhook
 * @returns Tableau normalisé (0 ou 1 élément) ou `null` si provider inconnu
 */
export function mapInboundEvent(
  providerCode: string,
  raw: unknown,
): NormalizedSmsEvent[] | null {
  switch (providerCode) {
    case 'africas_talking': {
      const event = fromAfricasTalkingEvent(raw);
      return event ? [event] : [];
    }
    case 'twilio': {
      const event = fromTwilioEvent(raw);
      return event ? [event] : [];
    }
    case 'orange_sms':
      // V2 stub — pas d'événement en V1.
      return [];
    default:
      return null;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// NORMALISATION HTTP STATUS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Statut HTTP normalisé vers `IntegrationStatus`.
 *
 * ⚠️ **Identique à `email-gateway.mapper.ts` et
 *    `fx-rates-provider.mapper.ts`** — duplication délibérée pour
 *    préserver l'autonomie de chaque mapper. Aucune divergence tolérée.
 */
export type NormalizedIntegrationStatus =
  'confirmed' | 'pending' | 'failed' | 'rejected';

/**
 * Normalise un code HTTP distant vers `IntegrationStatus`.
 *
 * - 2xx → `confirmed`
 * - 3xx → `failed` (redirection = config obsolète, bug admin)
 * - 4xx → `rejected` (échec définitif, ne pas retry)
 * - 5xx → `failed` (échec réversible, retry recommandé)
 *
 * ⚠️ **`pending` jamais retourné en HTTP SMS** — Twilio retourne
 *    `201 Created` (2xx → `confirmed`) immédiatement, puis les
 *    statuts réels arrivent par webhook. Le statut `pending` n'existe
 *    qu'au niveau événement (`queued`), pas HTTP.
 */
export function normalizeHttpStatus(
  httpStatus: number,
): NormalizedIntegrationStatus {
  if (httpStatus >= 200 && httpStatus < 300) return 'confirmed';
  if (httpStatus >= 400 && httpStatus < 500) return 'rejected';
  return 'failed';
}

/**
 * Extrait un `IntegrationError` normalisé depuis un code HTTP distant.
 *
 * ⚠️ **Identique à `email-gateway.mapper.ts`** — duplication
 *    délibérée. Aucune PII dans le message.
 */
export function extractIntegrationError(
  httpStatus: number,
  providerCode: string,
): { code: string; message: string; httpStatus: number } {
  const code =
    httpStatus === 401 || httpStatus === 403
      ? 'auth_failed'
      : httpStatus === 404
        ? 'endpoint_not_found'
        : httpStatus === 413
          ? 'payload_too_large'
          : httpStatus === 429
            ? 'rate_limited'
            : httpStatus >= 500
              ? 'provider_error'
              : 'unknown_error';

  return {
    code,
    message: `HTTP ${httpStatus} from provider "${providerCode}"`,
    httpStatus,
  };
}

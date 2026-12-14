/**
 * Rôle : Transforme les payloads entre GUC et les providers d'email
 * transactionnel (SendGrid V1, Mailgun V1, Resend V2 stub). Couvre
 * **3 axes** :
 *
 *   1. **Outbound (send)** — GUC `EmailPayload` → body de l'API
 *      distante. `toSendGridBody()` (JSON) pour SendGrid,
 *      `toMailgunBody()` + `serializeMailgunBody()` (form-urlencoded)
 *      pour Mailgun. Le client (`{Provider}Adapter.collect()`) envoie
 *      ce body via `POST` au provider.
 *
 *   2. **Inbound (webhook)** — événements bruts du provider
 *      (`SendGridEvent[]`, `MailgunWebhookPayload`) → événements
 *      normalisés (`NormalizedEmailEvent[]`). Le controller webhook
 *      consomme ces événements pour mettre à jour le statut d'envoi.
 *
 *   3. **HTTP normalization** — code HTTP distant → `IntegrationStatus`
 *      + `IntegrationError` (mêmes helpers que fx-rates, dupliqués
 *      pour préserver la cohérence de pattern par provider folder).
 *
 * ⚠️ **Pure functions uniquement** — pas d'injection NestJS, pas
 *    d'appel réseau, pas d'accès DB. Testable en isolation complète.
 *
 * ⚠️ **V1 = SendGrid + Mailgun actifs, Resend stub** — Resend
 *    retourne `null` / `[]` pour signaler « pas implémenté en V1 ».
 *    Le dispatcher `mapInboundEvent` route selon `providerCode` et
 *    rejette les providers non supportés.
 *
 * ⚠️ **Statuts unifiés `NormalizedEmailStatus`** — les providers ont
 *    des taxonomies différentes :
 *      - SendGrid : `processed`, `delivered`, `bounce`, `dropped`,
 *        `deferred`, `open`, `click`, `spamreport`, `unsubscribe`
 *      - Mailgun : `accepted`, `delivered`, `failed`, `opened`,
 *        `clicked`, `unsubscribed`, `complained`, `rejected`,
 *        `stored`
 *      - Resend (V2) : `email.sent`, `email.delivered`, etc.
 *    Le mapper normalise tout vers un enum stable côté GUC, avec la
 *    nuance `hard` vs `soft` conservée dans `metadata`.
 *
 * ⚠️ **SendGrid = ECDSA P-256, Mailgun = HMAC-SHA256** — la
 *    vérification de signature dans le client utilise
 *    `crypto.verify()` (SendGrid) ou `crypto.createHmac()` (Mailgun).
 *    Le mapper n'a AUCUN rôle ici (c'est de la crypto, laissée au
 *    client).
 *
 * ⚠️ **Timestamps providers = Unix seconds** — SendGrid envoie un
 *    entier (`number`), Mailgun envoie un float (`number` avec
 *    partie fractionnaire). Le mapper convertit en ISO 8601 UTC via
 *    `unixToIso()` (accepte les floats — `Date` JS tronque à ms).
 *
 * ⚠️ **Aucune PII dans `metadata`** — le mapper inclut les champs
 *    utiles pour le debug (`reason`, `url`, `bounceType`) mais PAS
 *    le contenu complet de l'email. Le webhook controller stocke
 *    `metadata` en JSONB, il doit rester compact (< 1 KB).
 *
 * ⚠️ **`normalizeHttpStatus` / `extractIntegrationError` — duplication
 *    délibérée** — les mêmes helpers existent dans
 *    `fx-rates-provider.mapper.ts`. Ils sont répliqués ici pour
 *    préserver le pattern « mapper autonome par provider folder »
 *    (aucune dépendance croisée entre features d'intégration).
 *    Refactor futur possible : extraire dans
 *    `integrations/shared/http-status.mapper.ts`. En attendant,
 *    aucune divergence n'est tolérée (les deux doivent être
 *    IDENTIQUES).
 *
 * ⚠️ **Pièces jointes Mailgun — V2** — Mailgun supporte les pièces
 *    jointes mais UNIQUEMENT via `multipart/form-data` (pas via
 *    form-urlencoded). La V1 n'inclut PAS les attachments
 *    (`payload.attachments` ignoré). Une V2 introduira un chemin
 *    `multipart` dédié.
 *
 * Dépend de : AUCUN (pure functions, zéro import)
 *
 * Ressources DB touchées : AUCUNE (pure transformation)
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (tables integration_*)
 *   - `0023_integration_addons` (plans/subscriptions — utilisés par
 *     RouteExecutor, pas par le mapper)
 *
 * Migrations futures (si ajout) :
 *   - `00XX_email_events` — table `notification_email_events` pour
 *     stocker les webhooks (idempotence par `provider_event_id`)
 */

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — PAYLOAD GUC (outbound)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload interne GUC pour un envoi d'email — consommé par
 * `toSendGridBody()` / `toMailgunBody()` pour construire le body de
 * l'API distante.
 *
 * ⚠️ **Aucune PII tierce** — les champs `to`, `from`, `replyTo`
 *    sont limités à `{ email, name? }`. Pas d'adresse, pas de
 *    téléphone, pas de données métier dans le payload email.
 *
 * ⚠️ **`html` obligatoire, `text` optionnel** — SendGrid et Mailgun
 *    exigent un contenu non vide. Si `text` absent, seul le HTML
 *    est envoyé (les deux providers acceptent HTML seul).
 */
export interface EmailPayload {
  /** Destinataire unique (V1 — pas de batch). */
  readonly to: { readonly email: string; readonly name?: string };

  /** Expéditeur (email doit être vérifié côté provider). */
  readonly from: { readonly email: string; readonly name?: string };

  /** Adresse de réponse (optionnel). */
  readonly replyTo?: { readonly email: string; readonly name?: string };

  /** Sujet (envoyé uniquement si `templateId` absent). */
  readonly subject: string;

  /** Corps HTML (envoyé uniquement si `templateId` absent). */
  readonly html: string;

  /** Corps texte plain (optionnel — améliore la délivrabilité). */
  readonly text?: string;

  /**
   * Template SendGrid (d-xxx) — si fourni, SendGrid utilise le
   * template et ignore `subject` / `html` / `text`. `templateData`
   * alimente les variables Handlebars du template.
   *
   * ⚠️ **Ignoré par Mailgun V1** — Mailgun a des templates Handlebars
   *    via `t:name` ou `t:version`, mais le pipeline GUC utilise
   *    `templateCode` (fichier HTML local) → `html` injecté
   *    directement. Pas besoin de templates Mailgun côté provider.
   */
  readonly templateId?: string;

  /** Variables du template (Handlebars SendGrid). */
  readonly templateData?: Readonly<Record<string, unknown>>;

  /** Catégories (SendGrid analytics, Mailgun tags via `o:tag`). */
  readonly categories?: readonly string[];

  /**
   * Custom args — propagés dans les webhooks pour corrélation.
   *
   * - SendGrid → `custom_args` (body racine + personalization)
   * - Mailgun → `v:<key>` (user variables, retournées dans
   *   `event-data.user-variables`)
   */
  readonly customArgs?: Readonly<Record<string, string>>;

  /**
   * Headers SMTP additionnels (rare — éviter si possible).
   *
   * - SendGrid → `headers` (body racine)
   * - Mailgun → `h:<Header-Name>` (préfixe `h:`)
   */
  readonly headers?: Readonly<Record<string, string>>;

  /**
   * Pièces jointes (base64 + nom + type).
   *
   * ⚠️ **Ignoré par Mailgun V1** — Mailgun nécessite un body
   *    `multipart/form-data` pour les attachments, incompatible avec
   *    le body `form-urlencoded` utilisé par `serializeMailgunBody()`.
   *    V2 introduira un chemin dédié. SendGrid les supporte via
   *    `attachments[]`.
   */
  readonly attachments?: ReadonlyArray<{
    readonly filename: string;
    /** Contenu base64 (sans préfixe data:). */
    readonly content: string;
    /** MIME type (`application/pdf`, `image/png`, …). */
    readonly type: string;
    /** `attachment` (défaut) ou `inline`. */
    readonly disposition?: 'attachment' | 'inline';
    /** Content-ID (requis si `disposition: 'inline'`). */
    readonly contentId?: string;
  }>;

  /**
   * Tracking pixel / click tracking. Défaut `true` si absent.
   *
   * ⚠️ **RGPD** — l'activation d'open tracking ajoute un pixel 1×1
   *    dans l'email. Doit être opt-in dans la politique de
   *    confidentialité, pas activé par défaut dans les emails
   *    transactionnels critiques (OTP, factures).
   */
  readonly tracking?: {
    readonly opens?: boolean;
    readonly clicks?: boolean;
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — BODY SENDGRID (outbound wire format)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Body de `POST /v3/mail/send` SendGrid — structure exacte attendue
 * par l'API v3.
 *
 * ⚠️ **Aucun ajout/retrait arbitraire** — SendGrid est strict sur
 *    la forme. Un champ inconnu → 400 `invalid_payload`. Ne PAS
 *    sérialiser directement `EmailPayload` — passer par
 *    `toSendGridBody()` qui applique les transformations.
 *
 * @see https://docs.sendgrid.com/api-reference/mail-send/mail-send
 */
export interface SendGridMailBody {
  /** Personalizations — V1 = array à 1 élément (1 destinataire). */
  readonly personalizations: ReadonlyArray<{
    readonly to: ReadonlyArray<{
      readonly email: string;
      readonly name?: string;
    }>;
    readonly dynamic_template_data?: Readonly<Record<string, unknown>>;
    readonly custom_args?: Readonly<Record<string, string>>;
  }>;

  /** Expéditeur. */
  readonly from: { readonly email: string; readonly name?: string };

  /** Reply-to (optionnel). */
  readonly reply_to?: { readonly email: string; readonly name?: string };

  /** Sujet (ignoré si `template_id` fourni). */
  readonly subject?: string;

  /** Contenu — soit `[{ html }, { text }]`, soit `[]` si template. */
  readonly content: ReadonlyArray<{
    readonly type: string;
    readonly value: string;
  }>;

  /** Template ID (d-xxx). */
  readonly template_id?: string;

  /** Catégories analytics. */
  readonly categories?: readonly string[];

  /** Custom args racine. */
  readonly custom_args?: Readonly<Record<string, string>>;

  /** Headers SMTP additionnels. */
  readonly headers?: Readonly<Record<string, string>>;

  /** Attachments. */
  readonly attachments?: ReadonlyArray<{
    readonly content: string;
    readonly filename: string;
    readonly type: string;
    readonly disposition: 'attachment' | 'inline';
    readonly content_id?: string;
  }>;

  /** Tracking settings. */
  readonly tracking_settings?: {
    readonly open_tracking?: { readonly enable: boolean };
    readonly click_tracking?: { readonly enable: boolean };
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — BODY MAILGUN (outbound wire format)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de message au format **Mailgun `/v3/{domain}/messages`**.
 *
 * ⚠️ **Form-urlencoded, pas JSON** — Mailgun attend un body
 *    `application/x-www-form-urlencoded` (ou multipart/form-data
 *    pour les pièces jointes). On utilise `URLSearchParams` via
 *    `serializeMailgunBody()` pour produire le body final.
 *
 * ⚠️ **Champs `h:*` = headers custom** — `h:Reply-To` est
 *    l'équivalent Mailgun du `Reply-To` standard. Tous les autres
 *    headers custom (`h:X-Custom`) sont aussi supportés.
 *
 * ⚠️ **Champs `v:*` = user variables** — retournées dans les
 *    webhooks Mailgun (`event-data.user-variables`). Utile pour
 *    la corrélation (`v:correlationId`).
 *
 * ⚠️ **Champs `o:*` = options Mailgun** — `o:tag` (analytics),
 *    `o:tracking` (global), `o:tracking-opens`, `o:tracking-clicks`.
 *
 * ⚠️ **`to` = string unique** — l'interface
 *    `IntegrationAdapter` est mono-destinataire. Mailgun accepte
 *    les adresses séparées par virgule, mais on reste mono pour
 *    cohérence avec SendGrid. Multi-destinataire V2 si besoin.
 *
 * ⚠️ **Pas de pièces jointes** — Mailgun nécessite
 *    `multipart/form-data` pour les attachments, incompatible avec
 *    ce body `form-urlencoded`. V2 introduira un chemin dédié.
 */
export interface MailgunMessageBody {
  /** Expéditeur — `"Name <email@domain.com>"` ou `"email@domain.com"`. */
  readonly from: string;
  /** Destinataire — `"Name <email@domain.com>"` ou `"email@domain.com"`. */
  readonly to: string;
  /** Sujet — plain text (pas d'encodage MIME manuel). */
  readonly subject: string;
  /** Corps HTML — optionnel si `text` présent. */
  readonly html?: string;
  /** Corps texte brut — fallback recommandé. */
  readonly text?: string;
  /** `Reply-To` (header custom Mailgun). */
  readonly 'h:Reply-To'?: string;
  /** User variables `v:<key>` (retournées dans les webhooks). */
  readonly userVariables?: Readonly<Record<string, string>>;
  /** Tags analytics Mailgun (`o:tag`, multi-valeurs). */
  readonly tags?: readonly string[];
  /** Headers SMTP additionnels (`h:<Header-Name>`). */
  readonly customHeaders?: Readonly<Record<string, string>>;
  /** Options tracking Mailgun. */
  readonly tracking?: {
    readonly opens?: boolean;
    readonly clicks?: boolean;
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — WEBHOOK SENDGRID (inbound wire format)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Événement brut SendGrid — un élément du tableau JSON envoyé par
 * SendGrid vers l'URL de webhook configurée.
 *
 * ⚠️ **Union discriminée par `event`** — SendGrid utilise `event`
 *    comme discriminant. Chaque type a ses champs spécifiques
 *    (`reason` pour bounce, `url` pour click, etc.).
 *
 * ⚠️ **Batch** — SendGrid envoie TOUJOURS un tableau (`Event[]`),
 *    même pour un seul événement. Le mapper `fromSendGridEvents()`
 *    traite le batch en une passe.
 *
 * @see https://docs.sendgrid.com/for-developers/tracking-events/event
 */
export interface SendGridEvent {
  /** Email destinataire. */
  readonly email: string;
  /** Unix timestamp (seconds). */
  readonly timestamp: number;
  /** Type d'événement — discriminant. */
  readonly event: SendGridEventType;
  /** ID de l'événement SendGrid (idempotence DB). */
  readonly sg_event_id: string;
  /** ID du message SendGrid (corrélation avec `POST /mail/send`). */
  readonly sg_message_id: string;
  /** SMTP ID (technique). */
  readonly 'smtp-id'?: string;
  /** Raison (bounce, dropped, spam…). */
  readonly reason?: string;
  /** Type de bounce (`bounce` = hard, `blocked` = soft). */
  readonly type?: 'bounce' | 'blocked';
  /** Classification bounce. */
  readonly bounce_classification?: string;
  /** URL cliquée (uniquement `click`). */
  readonly url?: string;
  /** User-Agent (uniquement `open` / `click`). */
  readonly useragent?: string;
  /** IP du destinataire (uniquement `open` / `click`). */
  readonly ip?: string;
  /** Catégories. */
  readonly category?: string | readonly string[];
  /** Custom args. */
  readonly custom_args?: Readonly<Record<string, string>>;
}

/**
 * Enum exhaustif des événements SendGrid (V1 cible ~10 sur ~20).
 *
 * ⚠️ **Événements ignorés en V1** — `group_unsubscribe`,
 *    `group_resubscribe`. Le mapper les skip silencieusement (pas
 *    d'erreur, pas d'événement généré).
 */
export type SendGridEventType =
  | 'processed'
  | 'dropped'
  | 'delivered'
  | 'deferred'
  | 'bounce'
  | 'open'
  | 'click'
  | 'spamreport'
  | 'unsubscribe'
  | 'group_unsubscribe'
  | 'group_resubscribe';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — WEBHOOK MAILGUN (inbound wire format)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload webhook Mailgun **V3** — structure exacte envoyée par
 * Mailgun vers l'URL de webhook configurée (JSON).
 *
 * ⚠️ **Format V3 nested** — Mailgun V3 envoie UN SEUL événement par
 *    POST (pas un batch comme SendGrid). Le wrapper `{ signature,
 *    'event-data' }` est la signature V3. La signature HMAC-SHA256
 *    est vérifiée par `MailgunAdapter.verifySignature()` sur
 *    `timestamp + token` avec `webhookSigningKey`.
 *
 * ⚠️ **Format V1 legacy** — les webhooks Mailgun plus anciens
 *    envoyaient un body `application/x-www-form-urlencoded` FLAT
 *    (`{ event, id, timestamp, token, signature, ... }`). Ce format
 *    est DÉPRÉCIÉ mais encore accepté par Mailgun pour certains
 *    comptes. **Le mapper V1 ne supporte QUE le format V3** (JSON
 *    nested). Pour legacy → `null` (le controller retourne 400,
 *    l'admin doit migrer vers V3).
 *
 * ⚠️ **`timestamp` = float** — `event-data.timestamp` est un float
 *    (Unix seconds avec partie fractionnaire). `normalizeMailgunEvent()`
 *    gère ce cas via `unixToIso()`.
 *
 * ⚠️ **`message.headers.message-id`** — c'est la valeur avec `<...>`
 *    qui correspond à `providerReference` retourné par
 *    `parseMailgunSendResponse()` (après strip des `<` `>`).
 *
 * @see https://documentation.mailgun.com/en/latest/user_manual.html#webhooks
 */
export interface MailgunWebhookPayload {
  /** Signature HMAC-SHA256 (V3) — vérifiée par l'adapter. */
  readonly signature?: {
    readonly timestamp: string;
    readonly token: string;
    readonly signature: string;
  };
  /** Événement V3 (nested). */
  readonly 'event-data': MailgunEventData;
}

/**
 * Données d'un événement Mailgun V3.
 *
 * ⚠️ **Champs event-specific** — `severity` (uniquement `failed`),
 *    `url` (uniquement `clicked`), `ip` + `user-agent` (`opened` /
 *    `clicked`). Le mapper extrait uniquement les champs présents.
 */
export interface MailgunEventData {
  /** ID interne Mailgun (idempotence DB). */
  readonly id: string;
  /** Type d'événement — discriminant. */
  readonly event: MailgunEventType;
  /** Unix timestamp (float — secondes avec fraction). */
  readonly timestamp: number;
  /** Email destinataire. */
  readonly recipient: string;
  /** Domaine destinataire. */
  readonly 'recipient-domain'?: string;
  /** Détails du message (headers, taille). */
  readonly message?: {
    readonly headers?: {
      readonly 'message-id'?: string;
      readonly from?: string;
      readonly to?: string;
      readonly subject?: string;
    };
    readonly size?: number;
  };
  /** User variables (`v:*` du payload d'envoi). */
  readonly 'user-variables'?: Readonly<Record<string, unknown>>;
  /** Tags Mailgun (`o:tag` du payload d'envoi). */
  readonly tags?: readonly string[];
  /** Sévérité bounce (uniquement `failed`). */
  readonly severity?: 'permanent' | 'temporary';
  /** Raison (bounce, reject). */
  readonly reason?: string;
  /** URL cliquée (uniquement `clicked`). */
  readonly url?: string;
  /** IP du destinataire (`opened` / `clicked`). */
  readonly ip?: string;
  /** User-Agent (`opened` / `clicked`). */
  readonly 'user-agent'?: string;
  /** Delivery status (code SMTP, description). */
  readonly 'delivery-status'?: {
    readonly code: number;
    readonly message: string;
    readonly description: string;
    readonly 'attempt-no'?: number;
  };
}

/**
 * Enum exhaustif des événements Mailgun V3.
 *
 * ⚠️ **`stored` — événement rare** — apparaît quand Mailgun stocke
 *    temporairement un message avant retry. Mappé vers `queued`
 *    (équivalent SendGrid `processed`).
 */
export type MailgunEventType =
  | 'accepted'
  | 'rejected'
  | 'delivered'
  | 'failed'
  | 'stored'
  | 'opened'
  | 'clicked'
  | 'unsubscribed'
  | 'complained';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — STATUTS UNIFIÉS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Statut normalisé d'un email — sur-ensemble des providers.
 *
 * ⚠️ **Ordre chronologique** — un email traverse généralement :
 *    `queued` → `sent` → `delivered` → (optionnel : `opened`,
 *    `clicked`). Les branches d'échec sont `bounced`, `deferred`,
 *    `rejected`, `spam`, `failed`.
 *
 * ⚠️ **`hard` vs `soft` bounce** — le statut `bounced` est le même
 *    pour les deux. La nuance est dans `metadata.bounceType`
 *    (`hard` = définitif, `soft` = temporaire). Le webhook
 *    controller décide de désactiver une adresse sur `hard` uniquement.
 */
export type NormalizedEmailStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'deferred'
  | 'rejected'
  | 'opened'
  | 'clicked'
  | 'spam'
  | 'unsubscribed'
  | 'failed';

/**
 * Événement normalisé — forme unique consommée par le webhook
 * controller pour tous les providers.
 *
 * ⚠️ **Idempotence garantie par `providerEventId`** — le webhook
 *    controller fait `INSERT ... ON CONFLICT (connection_id,
 *    provider_event_id) DO NOTHING`. Un rejeu ne crée pas de doublon.
 *
 * ⚠️ **`timestamp` en ISO 8601 UTC** — normalisé depuis le Unix
 *    seconds provider. Utilisé pour l'ordering des événements en
 *    cas de réception hors-séquence.
 *
 * ⚠️ **`providerMessageId` = ID du message original** — pour
 *    SendGrid c'est `sg_message_id`, pour Mailgun c'est
 *    `event-data.message.headers.message-id` (sans `<>`). Permet
 *    la corrélation avec le `providerReference` du `collect()`.
 *
 * ⚠️ **`metadata` JSONB-sérialisable** — champs utiles pour le
 *    debug mais VOLONTAIREMENT compacts (< 1 KB par événement).
 */
export interface NormalizedEmailEvent {
  /** ID provider (`sg_event_id` / `event-data.id`) — clé d'idempotence. */
  readonly providerEventId: string;
  /** ID message provider (corrélation avec `providerReference`). */
  readonly providerMessageId: string;
  /** Email destinataire. */
  readonly recipient: string;
  /** Statut normalisé. */
  readonly status: NormalizedEmailStatus;
  /** Timestamp ISO 8601 UTC. */
  readonly timestamp: string;
  /** Raison humaine (bounce reason, drop reason, spam). */
  readonly reason?: string;
  /** Métadonnées additionnelles. */
  readonly metadata?: Readonly<Record<string, unknown>>;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES — MAPPING EVENT → STATUS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Mapping SendGrid `event` → `NormalizedEmailStatus`.
 *
 * ⚠️ **`bounce` = statut `bounced`** — la nuance hard/soft est dans
 *    `metadata.bounceType` (voir `normalizeSendGridEvent`).
 */
const SENDGRID_EVENT_TO_STATUS: Readonly<
  Record<SendGridEventType, NormalizedEmailStatus | null>
> = {
  processed: 'queued',
  dropped: 'rejected',
  delivered: 'delivered',
  deferred: 'deferred',
  bounce: 'bounced',
  open: 'opened',
  click: 'clicked',
  spamreport: 'spam',
  unsubscribe: 'unsubscribed',
  group_unsubscribe: null, // ignoré V1
  group_resubscribe: null, // ignoré V1
};

/**
 * Mapping Mailgun `event-data.event` → `NormalizedEmailStatus`.
 *
 * ⚠️ **`failed` = dépend de `severity`** — `permanent` → `bounced`
 *    (hard), `temporary` → `deferred` (soft). La distinction est
 *    faite dans `normalizeMailgunEvent()` (pas dans ce mapping
 *    statique).
 *
 * ⚠️ **`stored` → `queued`** — Mailgun stocke temporairement un
 *    message avant retry (rare). Équivalent SendGrid `processed`.
 */
const MAILGUN_EVENT_TO_STATUS: Readonly<
  Record<Exclude<MailgunEventType, 'failed'>, NormalizedEmailStatus>
> = {
  accepted: 'queued',
  rejected: 'rejected',
  delivered: 'delivered',
  stored: 'queued',
  opened: 'opened',
  clicked: 'clicked',
  unsubscribed: 'unsubscribed',
  complained: 'spam',
};

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Valide et normalise une adresse email (format minimal RFC 5322).
 * Retourne `null` si invalide — l'appelant décide de skip.
 *
 * ⚠️ **PAS une validation RFC 5322 complète** — juste un sanity check
 *    (`local@domain.tld`, pas d'espaces). La vraie validation est
 *    côté backend auth (`AUTH_EMAIL_REGEX`). Le mapper refuse les
 *    emails clairement malformés pour éviter d'envoyer `to: "junk"`.
 */
function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > 320) return null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Convertit un Unix timestamp (secondes, entier OU float) en ISO
 * 8601 UTC. Retourne `null` si invalide.
 *
 * ⚠️ **Accepte les floats** — Mailgun V3 envoie `1521234567.123`.
 *    `new Date(float * 1000)` tronque à ms près (JS Date precision).
 *
 * ⚠️ **Bornes** — refuse < 2020-01-01 et > now + 1h (clock skew).
 *    Protège contre les timestamps corrompus.
 */
function unixToIso(raw: unknown): string | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw < 1_577_836_800) return null; // 2020-01-01
  const date = new Date(raw * 1000);
  const nowPlus1h = Date.now() + 3_600_000;
  if (date.getTime() > nowPlus1h) return null;
  return date.toISOString();
}

/**
 * Extrait `metadata` d'un événement SendGrid.
 *
 * @internal
 */
function extractSendGridMetadata(
  event: SendGridEvent,
): Readonly<Record<string, unknown>> | undefined {
  const meta: Record<string, unknown> = {};

  if (event.event === 'bounce' || event.event === 'dropped') {
    if (event.type) meta.bounceType = event.type === 'bounce' ? 'hard' : 'soft';
    if (event.bounce_classification) {
      meta.bounceClassification = event.bounce_classification;
    }
  }

  if (event.event === 'click' && typeof event.url === 'string') {
    meta.url = event.url;
  }

  if (
    (event.event === 'open' || event.event === 'click') &&
    typeof event.useragent === 'string'
  ) {
    meta.userAgent = event.useragent;
  }

  if (
    (event.event === 'open' || event.event === 'click') &&
    typeof event.ip === 'string'
  ) {
    meta.ip = event.ip;
  }

  if (event.custom_args && typeof event.custom_args === 'object') {
    meta.customArgs = event.custom_args;
  }

  return Object.keys(meta).length > 0 ? meta : undefined;
}

/**
 * Extrait `metadata` d'un événement Mailgun.
 *
 * @internal
 */
function extractMailgunMetadata(
  event: MailgunEventData,
): Readonly<Record<string, unknown>> | undefined {
  const meta: Record<string, unknown> = {};

  if (event.event === 'failed' && event.severity) {
    meta.bounceType = event.severity === 'permanent' ? 'hard' : 'soft';
  }

  if (event.event === 'clicked' && typeof event.url === 'string') {
    meta.url = event.url;
  }

  if (
    (event.event === 'opened' || event.event === 'clicked') &&
    typeof event['user-agent'] === 'string'
  ) {
    meta.userAgent = event['user-agent'];
  }

  if (
    (event.event === 'opened' || event.event === 'clicked') &&
    typeof event.ip === 'string'
  ) {
    meta.ip = event.ip;
  }

  if (event['delivery-status']) {
    meta.deliveryStatus = {
      code: event['delivery-status'].code,
      message: event['delivery-status'].message,
      description: event['delivery-status'].description,
    };
  }

  if (event['user-variables'] && typeof event['user-variables'] === 'object') {
    meta.userVariables = event['user-variables'];
  }

  if (Array.isArray(event.tags) && event.tags.length > 0) {
    meta.tags = event.tags;
  }

  return Object.keys(meta).length > 0 ? meta : undefined;
}

/**
 * Formate une adresse email GUC en adresse RFC 5322 pour Mailgun.
 *
 * - `{ email: 'a@b.com' }` → `"a@b.com"`
 * - `{ email: 'a@b.com', name: 'GUC' }` → `"GUC <a@b.com>"`
 *
 * ⚠️ **Échappement des caractères spéciaux dans `name`** — les
 *    `<`, `>`, `"` sont retirés pour éviter la casse du parsing
 *    Mailgun. Mailgun accepte les noms non-quoted.
 *
 * @internal
 */
function formatEmailAddress(addr: { email: string; name?: string }): string {
  const email = addr.email.trim();
  if (!email) return '';
  const name = addr.name?.trim().replace(/[<>"]/g, '');
  return name ? `${name} <${email}>` : email;
}

// ══════════════════════════════════════════════════════════════════════════════
// OUTBOUND — GUC → SendGrid
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Transforme un `EmailPayload` en body `SendGridMailBody` prêt à
 * être envoyé via `POST /v3/mail/send`.
 *
 * ⚠️ **`content` array construit dynamiquement** :
 *      - Si `templateId` fourni → `content: []` (SendGrid utilise le
 *        template).
 *      - Sinon → `content: [{ html }, { text? }]`.
 *
 * ⚠️ **`tracking_settings` construits depuis `payload.tracking`** —
 *    défaut `{ opens: true, clicks: true }` si absent.
 *
 * ⚠️ **Custom args au niveau `personalizations[0]`** — SendGrid
 *    accepte `custom_args` à 2 niveaux, on choisit personalization
 *    pour permettre du multi-destinataire futur sans conflit.
 *
 * @param payload Payload GUC validé
 * @returns Body SendGrid — prêt à sérialiser JSON
 * @throws `Error` si `payload.to.email` ou `payload.from.email` invalide
 */
export function toSendGridBody(payload: EmailPayload): SendGridMailBody {
  const toEmail = normalizeEmail(payload.to.email);
  if (!toEmail) {
    throw new Error(`Invalid 'to' email: "${payload.to.email}"`);
  }
  const fromEmail = normalizeEmail(payload.from.email);
  if (!fromEmail) {
    throw new Error(`Invalid 'from' email: "${payload.from.email}"`);
  }

  const replyToEmail = payload.replyTo
    ? normalizeEmail(payload.replyTo.email)
    : null;

  const content: Array<{ type: string; value: string }> = [];
  if (!payload.templateId) {
    if (payload.text) {
      content.push({ type: 'text/plain', value: payload.text });
    }
    // SendGrid expects MIME parts from least to most specific.
    content.push({ type: 'text/html', value: payload.html });
  }

  const trackingSettings =
    payload.tracking !== undefined
      ? {
          open_tracking: { enable: payload.tracking.opens ?? true },
          click_tracking: { enable: payload.tracking.clicks ?? true },
        }
      : {
          open_tracking: { enable: true },
          click_tracking: { enable: true },
        };

  return {
    personalizations: [
      {
        to: [
          {
            email: toEmail,
            ...(payload.to.name ? { name: payload.to.name } : {}),
          },
        ],
        ...(payload.templateData
          ? { dynamic_template_data: payload.templateData }
          : {}),
        ...(payload.customArgs ? { custom_args: payload.customArgs } : {}),
      },
    ],
    from: {
      email: fromEmail,
      ...(payload.from.name ? { name: payload.from.name } : {}),
    },
    ...(replyToEmail
      ? {
          reply_to: {
            email: replyToEmail,
            ...(payload.replyTo?.name ? { name: payload.replyTo.name } : {}),
          },
        }
      : {}),
    ...(payload.templateId
      ? { template_id: payload.templateId }
      : { subject: payload.subject }),
    content,
    ...(payload.categories ? { categories: [...payload.categories] } : {}),
    ...(payload.headers ? { headers: payload.headers } : {}),
    ...(payload.attachments && payload.attachments.length > 0
      ? {
          attachments: payload.attachments.map((a) => ({
            content: a.content,
            filename: a.filename,
            type: a.type,
            disposition: a.disposition ?? 'attachment',
            ...(a.contentId ? { content_id: a.contentId } : {}),
          })),
        }
      : {}),
    tracking_settings: trackingSettings,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// OUTBOUND — GUC → Mailgun
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Transforme un `EmailPayload` GUC en `MailgunMessageBody`.
 *
 * **Séquence** :
 *   1. Formate `from` / `to` / `replyTo` en `"Name <email>"`
 *      (si `name` présent) ou `"email"` seul.
 *   2. Valide le format email basique (présence `@`, longueur > 0).
 *   3. Compose le body avec uniquement les champs présents :
 *      - `customArgs` → `userVariables` (mappés `v:*` à la sérialisation)
 *      - `categories` → `tags` (mappés `o:tag` à la sérialisation)
 *      - `headers` → `customHeaders` (mappés `h:*` à la sérialisation)
 *      - `tracking` → `tracking` (mappé `o:tracking-*` à la sérialisation)
 *
 * ⚠️ **Lève une `Error`** si `from` ou `to` manquant / invalide —
 *    l'adaptateur catch et retourne `rejected/invalid_payload`.
 *
 * ⚠️ **`attachments` ignorés V1** — Mailgun nécessite multipart.
 *    Le caller (`MailgunAdapter`) doit rejeter si
 *    `payload.attachments.length > 0`. V2 introduira un chemin
 *    dédié.
 *
 * ⚠️ **`templateId` ignoré** — Mailgun a ses propres templates
 *    Handlebars (`t:name`), mais le pipeline GUC utilise
 *    `templateCode` (fichier HTML local) → `html` injecté
 *    directement. Pas besoin de templates provider.
 *
 * @param payload Payload GUC validé (`isEmailPayload`)
 * @returns Body Mailgun prêt pour `serializeMailgunBody()`
 * @throws `Error` si `from` ou `to` manquant ou email vide
 */
export function toMailgunBody(payload: EmailPayload): MailgunMessageBody {
  const from = formatEmailAddress(payload.from);
  const to = formatEmailAddress(payload.to);

  if (!from || !to) {
    throw new Error(
      'Mailgun payload requires non-empty `from` and `to` email addresses',
    );
  }

  if (from.indexOf('@') < 0 || to.indexOf('@') < 0) {
    throw new Error(
      'Mailgun payload contains invalid email address (missing @)',
    );
  }

  const replyTo = payload.replyTo
    ? formatEmailAddress(payload.replyTo)
    : undefined;

  const body: Record<string, unknown> = {
    from,
    to,
    subject: payload.subject,
  };

  if (payload.html) body.html = payload.html;
  if (payload.text) body.text = payload.text;
  if (replyTo) body['h:Reply-To'] = replyTo;
  if (payload.customArgs && Object.keys(payload.customArgs).length > 0) {
    body.userVariables = payload.customArgs;
  }
  if (payload.categories && payload.categories.length > 0) {
    body.tags = payload.categories;
  }
  if (payload.headers && Object.keys(payload.headers).length > 0) {
    body.customHeaders = payload.headers;
  }
  if (payload.tracking) {
    body.tracking = payload.tracking;
  }

  return body as unknown as MailgunMessageBody;
}

/**
 * Sérialise un `MailgunMessageBody` en body **form-urlencoded**.
 *
 * ⚠️ **`URLSearchParams` gère l'encodage** — les caractères spéciaux
 *    dans `from` (ex. `"GUC <no-reply@guc.cm>"`), dans le HTML (ex.
 *    `<h1>`, `&`, `=`) et dans le sujet sont correctement percent-
 *    encoded. Pas de `encodeURIComponent` manuel.
 *
 * ⚠️ **Prefixes Mailgun** :
 *      - `v:<key>` pour les user variables (retournées dans les
 *        webhooks `event-data.user-variables`)
 *      - `o:tag` (multi, via `append`) pour les tags analytics
 *      - `h:<Header-Name>` pour les headers SMTP custom
 *      - `o:tracking-opens` / `o:tracking-clicks` pour le tracking
 *
 * ⚠️ **Ordre des champs non significatif** — Mailgun parse comme un
 *    dictionnaire.
 *
 * @param body Body Mailgun à sérialiser
 * @returns Chaîne `application/x-www-form-urlencoded`
 */
export function serializeMailgunBody(body: MailgunMessageBody): string {
  const params = new URLSearchParams();

  params.set('from', body.from);
  params.set('to', body.to);
  params.set('subject', body.subject);
  if (body.html) params.set('html', body.html);
  if (body.text) params.set('text', body.text);
  if (body['h:Reply-To']) params.set('h:Reply-To', body['h:Reply-To']);

  // User variables `v:*`
  for (const [key, value] of Object.entries(body.userVariables ?? {})) {
    params.set(`v:${key}`, value);
  }

  // Tags `o:tag` (multi-valeurs)
  for (const tag of body.tags ?? []) {
    params.append('o:tag', tag);
  }

  // Custom headers `h:*`
  for (const [key, value] of Object.entries(body.customHeaders ?? {})) {
    params.set(`h:${key}`, value);
  }

  // Tracking options
  if (body.tracking?.opens !== undefined) {
    params.set('o:tracking-opens', body.tracking.opens ? 'yes' : 'no');
  }
  if (body.tracking?.clicks !== undefined) {
    params.set('o:tracking-clicks', body.tracking.clicks ? 'yes' : 'no');
  }

  return params.toString();
}

/**
 * Parse la réponse JSON de `POST /v3/{domain}/messages`.
 *
 * **Format Mailgun** (succès `200 OK`) :
 *   ```json
 *   {
 *     "id": "<20260101120000.1.ABC123@sandbox...mailgun.org>",
 *     "message": "Queued. Thank you."
 *   }
 *   ```
 *
 * ⚠️ **`id` avec chevrons** — Mailgun renvoie `id` entouré de
 *    `<>` comme un `Message-ID` RFC 5322. On les retire pour
 *    cohérence avec `SendGridAdapter` (qui renvoie `X-Message-Id`
 *    sans chevrons). Le webhook Mailgun renvoie aussi `id` avec
 *    chevrons dans `event-data.message.headers.message-id` — la
 *    comparaison côté caller doit normaliser des deux côtés.
 *
 * ⚠️ **Retourne `null`** si la structure ne correspond pas — le
 *    client traite comme `failed/invalid_response`.
 *
 * @param raw Body JSON parsé (`await response.json()`)
 * @returns `{ id, message }` normalisé (id sans chevrons) ou `null`
 */
export function parseMailgunSendResponse(
  raw: unknown,
): { id: string; message: string } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;

  const id = obj.id;
  if (typeof id !== 'string' || id.length === 0) return null;

  const message = typeof obj.message === 'string' ? obj.message : '';

  return {
    id: id.replace(/^<|>$/g, ''),
    message,
  };
}

/**
 * Variante Resend — V2 (stub V1).
 *
 * ⚠️ **Non implémenté en V1** — retourne `null`. Le stub
 *    `ResendAdapter` retourne toujours
 *    `rejected/unsupported_provider`.
 */
export function toResendBody(_payload: EmailPayload): unknown | null {
  return null;
}

// ══════════════════════════════════════════════════════════════════════════════
// INBOUND — SendGrid → GUC
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Normalise UN événement SendGrid brut vers `NormalizedEmailEvent`.
 *
 * @internal — appelé par `fromSendGridEvents()`.
 */
function normalizeSendGridEvent(
  event: SendGridEvent,
): NormalizedEmailEvent | null {
  const recipient = normalizeEmail(event.email);
  if (!recipient) return null;

  if (typeof event.sg_event_id !== 'string' || event.sg_event_id.length === 0) {
    return null;
  }
  if (
    typeof event.sg_message_id !== 'string' ||
    event.sg_message_id.length === 0
  ) {
    return null;
  }

  const timestamp = unixToIso(event.timestamp);
  if (!timestamp) return null;

  const status = SENDGRID_EVENT_TO_STATUS[event.event];
  if (status === null) return null;

  const metadata = extractSendGridMetadata(event);

  return {
    providerEventId: event.sg_event_id,
    providerMessageId: event.sg_message_id,
    recipient,
    status,
    timestamp,
    ...(typeof event.reason === 'string' && event.reason.length > 0
      ? { reason: event.reason }
      : {}),
    ...(metadata !== undefined ? { metadata } : {}),
  };
}

/**
 * Normalise un **batch** d'événements SendGrid.
 *
 * ⚠️ **SendGrid envoie TOUJOURS un array** — même un seul événement
 *    arrive dans un tableau `[{ ... }]`.
 *
 * ⚠️ **Retourne `null` si le JSON racine n'est pas un array** — le
 *    controller retourne 400.
 *
 * @param events Tableau brut d'événements SendGrid
 * @returns Tableau normalisé (peut être vide) ou `null` si structure
 *          racine invalide
 */
export function fromSendGridEvents(
  events: unknown,
): NormalizedEmailEvent[] | null {
  if (!Array.isArray(events)) return null;

  const result: NormalizedEmailEvent[] = [];
  for (const raw of events) {
    if (typeof raw !== 'object' || raw === null) continue;
    const normalized = normalizeSendGridEvent(raw as SendGridEvent);
    if (normalized !== null) result.push(normalized);
  }

  return result;
}

// ══════════════════════════════════════════════════════════════════════════════
// INBOUND — Mailgun → GUC
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Normalise UN événement Mailgun V3 (`event-data` nested) vers
 * `NormalizedEmailEvent`.
 *
 * **Mapping du statut** :
 *   - `event-data.event` (sauf `failed`) → via `MAILGUN_EVENT_TO_STATUS`
 *   - `event-data.event === 'failed'` → `bounced` si `severity ===
 *     'permanent'` (hard), `deferred` si `severity === 'temporary'`
 *     (soft)
 *
 * ⚠️ **`providerMessageId`** — extrait de
 *    `event-data.message.headers.message-id` (avec strip des `<>`).
 *    Si absent → `null` (on peut quand même traiter l'événement, le
 *    caller ne pourra juste pas corréler avec un `providerReference`
 *    existant).
 *
 * ⚠️ **`providerEventId`** — `event-data.id` (ID interne Mailgun).
 *    Si absent → `null` (idempotence DB compromise — skip l'event).
 *
 * @internal — appelé par `fromMailgunEvents()`.
 */
function normalizeMailgunEvent(
  data: MailgunEventData,
): NormalizedEmailEvent | null {
  // ── Champs obligatoires ─────────────────────────────────────────────
  const recipient = normalizeEmail(data.recipient);
  if (!recipient) return null;

  if (typeof data.id !== 'string' || data.id.length === 0) return null;

  const timestamp = unixToIso(data.timestamp);
  if (!timestamp) return null;

  const messageId = data.message?.headers?.['message-id'];
  const providerMessageId =
    typeof messageId === 'string' ? messageId.replace(/^<|>$/g, '') : '';

  // ── Statut normalisé ────────────────────────────────────────────────
  let status: NormalizedEmailStatus;
  if (data.event === 'failed') {
    // `severity` distingue hard (`permanent`) vs soft (`temporary`).
    // Défaut : 'temporary' (retry possible).
    status = data.severity === 'permanent' ? 'bounced' : 'deferred';
  } else {
    const mapped = MAILGUN_EVENT_TO_STATUS[data.event];
    if (!mapped) return null;
    status = mapped;
  }

  const metadata = extractMailgunMetadata(data);

  return {
    providerEventId: data.id,
    providerMessageId,
    recipient,
    status,
    timestamp,
    ...(typeof data.reason === 'string' && data.reason.length > 0
      ? { reason: data.reason }
      : {}),
    ...(metadata !== undefined ? { metadata } : {}),
  };
}

/**
 * Normalise un payload webhook Mailgun **V3** (`{ signature, 'event-data' }`).
 *
 * ⚠️ **Mailgun V3 envoie UN SEUL événement par POST** — pas un batch
 *    (contrairement à SendGrid). Le mapper retourne un array à 1
 *    élément pour uniformiser avec `fromSendGridEvents()`.
 *
 * ⚠️ **Défensive array** — si Mailgun (future version) envoie un
 *    array de `MailgunWebhookPayload`, on le traite élément par
 *    élément. Sinon, un seul objet → array à 1 élément.
 *
 * ⚠️ **Format legacy (flat)** — les webhooks Mailgun anciens
 *    envoient un body flat `{ event, id, timestamp, ... }` (pas de
 *    nested `event-data`). Le mapper retourne `null` pour ce format
 *    (V1 ne supporte QUE V3 — l'admin doit migrer sa config
 *    webhook).
 *
 * @param payload Body JSON parsé du webhook Mailgun
 * @returns Tableau normalisé (généralement 1 élément) ou `null` si
 *          structure invalide
 */
export function fromMailgunEvents(
  payload: unknown,
): NormalizedEmailEvent[] | null {
  if (typeof payload !== 'object' || payload === null) return null;

  // ── Support défensif array (V2 future-proof) ───────────────────────
  if (Array.isArray(payload)) {
    const result: NormalizedEmailEvent[] = [];
    for (const item of payload) {
      if (typeof item !== 'object' || item === null) continue;
      const obj = item as Record<string, unknown>;
      const data = obj['event-data'];
      if (typeof data !== 'object' || data === null) continue;
      const normalized = normalizeMailgunEvent(data as MailgunEventData);
      if (normalized !== null) result.push(normalized);
    }
    return result;
  }

  // ── Format V3 nested { signature, 'event-data' } ───────────────────
  const obj = payload as Record<string, unknown>;
  const data = obj['event-data'];
  if (typeof data !== 'object' || data === null) {
    // Format legacy (flat `{ event, id, ... }`) — non supporté V1.
    // Détection simple : présence directe de `event` sur la racine.
    if (typeof obj.event === 'string') {
      return null; // legacy → non supporté
    }
    return null;
  }

  const normalized = normalizeMailgunEvent(data as MailgunEventData);
  return normalized !== null ? [normalized] : [];
}

/**
 * Variante Resend — V2 (stub V1). Retourne `null`.
 */
export function fromResendEvents(
  _events: unknown,
): NormalizedEmailEvent[] | null {
  return null;
}

// ══════════════════════════════════════════════════════════════════════════════
// DISPATCHER GÉNÉRIQUE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dispatch la bonne fonction d'inbound selon le `providerCode`.
 *
 * ⚠️ **Ajout d'un provider** — ajouter un `case` ici + une fonction
 *    `fromXxxEvents(...)` exportée.
 *
 * ⚠️ **Retourne `null` pour un provider inconnu** — le controller
 *    webhook retourne 404 `unsupported_provider`.
 *
 * @param providerCode Code du provider (`sendgrid`, `mailgun`, `resend`)
 * @param rawEvents    Body JSON parsé du webhook (typiquement `unknown`)
 * @returns Tableau normalisé ou `null` si provider/structure invalide
 */
export function mapInboundEvent(
  providerCode: string,
  rawEvents: unknown,
): NormalizedEmailEvent[] | null {
  switch (providerCode) {
    case 'sendgrid':
      return fromSendGridEvents(rawEvents);
    case 'mailgun':
      return fromMailgunEvents(rawEvents);
    case 'resend':
      return fromResendEvents(rawEvents);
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
 * ⚠️ **Identique à `fx-rates-provider.mapper.ts`** — duplication
 *    délibérée pour préserver l'autonomie du mapper par provider.
 *    Un refactor futur extraira cette fonction dans
 *    `integrations/shared/http-status.mapper.ts`.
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
 * ⚠️ **`pending` jamais retourné en HTTP email** — SendGrid et
 *    Mailgun retournent `202` / `200` immédiatement, puis les
 *    événements réels arrivent par webhook. Le statut `pending`
 *    n'existe qu'au niveau événement (`queued`), pas HTTP.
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
 * ⚠️ **Identique à `fx-rates-provider.mapper.ts`** — duplication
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

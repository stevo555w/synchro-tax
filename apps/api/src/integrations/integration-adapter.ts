/**
 * Rôle : Contrat commun que **tout adaptateur d'intégration** doit
 * implémenter (NotchPay, MTN MoMo, Orange Money, DGI AToM, SMS, email,
 * WhatsApp, FX rates). Ce fichier ne contient **aucune implémentation**
 * concrète — uniquement les types, tokens et helpers partagés par
 * `RouteExecutor` et par les adaptateurs (Phase 3.8).
 *
 * Dépend de :
 *   - `../common/secrets/secret-resolver.js` (contrat commun Vault)
 *
 * Ressources DB touchées : AUCUNE directement. Les adaptateurs lisent
 *   leur configuration dans `integration_connections` (via
 *   `IntegrationContext.connection`), mais ce fichier ne fait aucun accès
 *   SQL.
 *
 * À respecter :
 *   - **Aucun appel réseau réel tant que `access_confirmed = true`** sur
 *     la connexion (`integration_connections.access_confirmed`). Un
 *     adaptateur DOIT throw `IntegrationAccessNotConfirmedError` si on
 *     tente de l'utiliser sans accès confirmé.
 *   - `collect()` est la seule méthode qui peut **créer un effet externe**
 *     (paiement, transmission fiscale, SMS). `status()` est en lecture.
 *   - `verifySignature()` DOIT être **constant-time** (`crypto.timingSafeEqual`)
 *     pour résister aux timing attacks — jamais `===` sur des secrets.
 *   - Les secrets (API keys, HMAC secrets) sont lus dans Supabase Vault par
 *     le service commun `SecretVaultService`. Les adaptateurs reçoivent
 *     uniquement la référence opaque.
 *   - `capabilities` déclare les codes supportés par l'adaptateur — le
 *     `RouteExecutor` refuse d'appeler un adaptateur qui ne déclare pas
 *     la capacité demandée.
 *
 * Migrations d'origine : 0015_integration_routing
 */

// ════════════════════════════════════════════════════════════════════════════
// TOKENS D'INJECTION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Token d'injection de **tous les adaptateurs d'intégration** enregistrés
 * dans l'application.
 *
 * Fourni par `IntegrationsModule` (Phase 3.6/3.8) :
 * ```typescript
 * {
 *   provide: INTEGRATION_ADAPTERS,
 *   useFactory: (...adapters: IntegrationAdapter[]) => adapters,
 *   inject: [NotchPayAdapter, MtnMomoAdapter, /* … *\/],
 * }
 * ```
 *
 * Consommé par `RouteExecutor` :
 * ```typescript
 * constructor(
 *   @Inject(INTEGRATION_ADAPTERS)
 *   private readonly adapters: readonly IntegrationAdapter[],
 * ) {}
 * ```
 */
export const INTEGRATION_ADAPTERS = Symbol('INTEGRATION_ADAPTERS');

// ════════════════════════════════════════════════════════════════════════════
// TYPES — CAPACITÉS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode d'exploitation d'une capacité.
 *
 * - `live`      : appels réels au système distant, effets métier réels.
 * - `sandbox`   : environnement de test du prestataire (aucun effet réel).
 * - `assisted`  : l'adaptateur prépare la requête mais un humain la valide
 *                 manuellement (ex. DGI AToM sans API officielle).
 * - `disabled`  : capacité désactivée — `RouteExecutor` l'ignore.
 */
export type IntegrationMode = 'live' | 'sandbox' | 'assisted' | 'disabled';

/**
 * Capacité exposée par un adaptateur.
 *
 * Une capacité est un **verbe métier** (`payment.collect`, `tax.declaration.submit`,
 * `messaging.sms.send`, `fx.rates.fetch`). Plusieurs adaptateurs peuvent
 * déclarer la même capacité — `RouteExecutor` choisit lequel utiliser via
 * la table `integration_routes` (priorité par organisation/pays).
 */
export interface IntegrationCapability {
  /**
   * Code de la capacité (`<domain>.<action>`).
   * DOIT exister dans `integration_capability_types` (migration 0015).
   */
  readonly code: string;

  /**
   * Mode d'exploitation pour **cet adaptateur**. Si `disabled`, le
   * `RouteExecutor` refuse d'utiliser cet adaptateur pour cette capacité.
   */
  readonly mode: IntegrationMode;
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES — CONTEXTE D'EXÉCUTION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Informations de connexion transmises à l'adaptateur (extraites de
 * `integration_connections` par `RouteExecutor`).
 *
 * ⚠️ **Aucun secret n'est inclus** — `secretReference` est une référence
 * opaque `vault://<uuid>`. L'adaptateur appelle
 * `SecretResolver.resolve(secretReference)` pour obtenir la valeur depuis
 * Supabase Vault au moment de l'opération.
 */
export interface IntegrationConnectionInfo {
  /** UUID de `integration_connections.id`. */
  readonly id: string;
  /** Code stable de la connexion (`notchpay_live`, `mtn_momo_sandbox`, …). */
  readonly code: string;
  /** Environnement : `sandbox` ou `production`. */
  readonly environment: 'sandbox' | 'production';
  /** URL de base de l'API distante (ex. `https://api.notchpay.co/v1`). */
  readonly baseUrl: string | null;
  /** Référence opaque `vault://<uuid>`. Jamais la valeur du secret. */
  readonly secretReference: string | null;
  /** Vrai si l'accès à l'API distante a été confirmé (contrat, documentation). */
  readonly accessConfirmed: boolean;
}

/**
 * Contexte d'exécution passé à chaque méthode de l'adaptateur.
 *
 * Contient **toutes les informations dont l'adaptateur a besoin** pour
 * effectuer l'appel distant : connexion, correlation ID pour les logs,
 * organisation, capacité, et éventuellement l'objet métier concerné.
 */
export interface IntegrationContext {
  /** Connexion d'intégration (`integration_connections`). */
  readonly connection: IntegrationConnectionInfo;
  /** Identifiant de corrélation pour les logs et `integration_exchanges`. */
  readonly correlationId: string;
  /** Code de la capacité invoquée (`payment.collect`, …). */
  readonly capability: string;
  /** UUID de l'organisation requérante. */
  readonly organizationId: string;
  /** Code pays (ISO 3166-1 alpha-2) si pertinent pour le routage. */
  readonly countryCode?: string;
  /** Objet métier concerné (pour `integration_exchanges`). */
  readonly relatedObject?: {
    readonly type: string;
    readonly id: string;
  };
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES — RÉSULTATS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Statut normalisé d'une opération distante.
 *
 * - `confirmed` : le système distant a **explicitement confirmé** la réussite.
 * - `pending`   : opération acceptée mais traitement asynchrone (ex. virement
 *                 mobile money en attente de confirmation opérateur).
 * - `failed`    : échec **réversible** (timeout, 5xx). Un retry peut réussir.
 * - `rejected`  : échec **définitif** (validation métier, 4xx). Ne pas retry.
 */
export type IntegrationStatus = 'confirmed' | 'pending' | 'failed' | 'rejected';

/**
 * Détail d'une erreur distante normalisée.
 *
 * ⚠️ Ne JAMAIS inclure de secret, token, ou PII brute dans `message`.
 */
export interface IntegrationError {
  /** Code d'erreur stable (`insufficient_funds`, `invalid_phone`, …). */
  readonly code: string;
  /** Message lisible, sans secret ni PII. */
  readonly message: string;
  /** Statut HTTP distant si applicable. */
  readonly httpStatus?: number;
}

/**
 * Résultat d'un `collect()` ou `status()`.
 */
export interface IntegrationResult {
  /** Statut normalisé. */
  readonly status: IntegrationStatus;
  /** Référence externe du système distant (à stocker en base si confirmé). */
  readonly providerReference?: string;
  /** Métadonnées nettoyées (jamais de secret ni PII). */
  readonly metadata?: Readonly<Record<string, unknown>>;
  /** Erreur si `status` = `failed` ou `rejected`. */
  readonly error?: IntegrationError;
}

// ════════════════════════════════════════════════════════════════════════════
// INTERFACE PRINCIPALE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Contrat que tout adaptateur d'intégration doit implémenter.
 *
 * Un adaptateur est une classe `@Injectable()` fournie par un module
 * d'intégration (`NotchPayModule`, `MtnMomoModule`, etc.) et enregistrée
 * dans le tableau `INTEGRATION_ADAPTERS`.
 *
 * @example
 * ```typescript
 * @Injectable()
 * export class NotchPayAdapter implements IntegrationAdapter {
 *   readonly providerCode = 'notchpay';
 *   readonly capabilities = [
 *     { code: 'payment.collect', mode: 'live' },
 *     { code: 'payment.status', mode: 'live' },
 *   ] as const;
 *
 *   async collect(input: CollectInput): Promise<IntegrationResult> {
 *     // … appel HTTP vers NotchPay
 *   }
 *
 *   async status(input: StatusInput): Promise<IntegrationResult> {
 *     // … GET /payments/:ref
 *   }
 *
 *   verifySignature(payload, headers, secret): boolean {
 *     // … HMAC constant-time
 *   }
 * }
 * ```
 */
export interface IntegrationAdapter {
  /**
   * Code stable du prestataire — DOIT correspondre à
   * `integration_providers.code` (ex. `notchpay`, `mtn_momo_cm`,
   * `cm_dgi_atom`).
   */
  readonly providerCode: string;

  /**
   * Capacités **effectivement supportées** par cet adaptateur.
   *
   * Le `RouteExecutor` refuse d'invoquer un adaptateur qui ne déclare pas
   * la capacité demandée, ou dont la capacité est en mode `disabled`.
   */
  readonly capabilities: readonly IntegrationCapability[];

  /**
   * **Envoie une requête de collecte** au système distant.
   *
   * C'est la seule méthode avec effet externe (créer un paiement,
   * transmettre une déclaration, envoyer un SMS…). Elle est idempotente
   * côté GUC (via `Idempotency-Key` HTTP), mais l'effet externe ne l'est
   * pas nécessairement — le `RouteExecutor` gère les retries.
   *
   * @param input Payload + contexte + signal d'abort
   * @returns Résultat normalisé (jamais throw pour erreurs métier)
   * @throws `IntegrationAccessNotConfirmedError` si `access_confirmed = false`
   * @throws `Error` pour les erreurs réseau (seront retentées)
   */
  collect(input: CollectInput): Promise<IntegrationResult>;

  /**
   * **Consulte le statut** d'une opération précédemment initiée.
   *
   * En lecture seule. Utilisé par le worker `payment-reconciler` pour
   * confirmer les paiements `pending`.
   *
   * @param input Référence externe + contexte
   */
  status(input: StatusInput): Promise<IntegrationResult>;

  /**
   * **Vérifie la signature HMAC** d'un webhook entrant.
   *
   * DOIT utiliser `crypto.timingSafeEqual` (constant-time) — jamais `===`.
   * Retourne `false` en cas de signature invalide, de header manquant, ou
   * de secret vide.
   *
   * @param payload Corps brut de la requête (Buffer ou string)
   * @param headers Headers HTTP entrants
   * @param secret  Secret HMAC résolu depuis le vault
   */
  verifySignature(
    payload: string | Buffer,
    headers: Readonly<Record<string, string | string[] | undefined>>,
    secret: string,
  ): boolean;
}

/**
 * Entrée de `IntegrationAdapter.collect()`.
 */
export interface CollectInput {
  /** Payload métier (montant, référence client, téléphone…). */
  readonly payload: Readonly<Record<string, unknown>>;
  /** Contexte d'exécution (connexion, org, corrélation…). */
  readonly context: IntegrationContext;
  /** Signal d'abort (annulation si timeout). */
  readonly signal: AbortSignal;
}

/**
 * Entrée de `IntegrationAdapter.status()`.
 */
export interface StatusInput {
  /** Référence externe retournée par un `collect()` précédent. */
  readonly providerReference: string;
  /** Contexte d'exécution. */
  readonly context: IntegrationContext;
  /** Signal d'abort. */
  readonly signal: AbortSignal;
}

// ════════════════════════════════════════════════════════════════════════════
// ERREURS MÉTIER
// ════════════════════════════════════════════════════════════════════════════

/**
 * Levée par un adaptateur si la connexion n'a **pas** `access_confirmed = true`.
 *
 * ⚠️ **Ne jamais contourner cette erreur** — elle signifie qu'aucun contrat
 * ou accord n'existe avec le prestataire. Tenter un appel réel
 * déclencherait des effets métier non autorisés.
 */
export class IntegrationAccessNotConfirmedError extends Error {
  constructor(
    readonly providerCode: string,
    readonly connectionCode: string,
  ) {
    super(
      `Access not confirmed for provider "${providerCode}" ` +
        `(connection="${connectionCode}"). ` +
        `Set access_confirmed=true only after obtaining a contract, ` +
        `authorization, or documented public API access.`,
    );
    this.name = 'IntegrationAccessNotConfirmedError';
  }
}

/**
 * Levée par un adaptateur si l'appel distant a dépassé le timeout.
 *
 * Utilisée par `RouteExecutor` pour différencier un timeout d'une erreur
 * métier (retry recommandé).
 */
export class IntegrationTimeoutError extends Error {
  constructor(
    readonly providerCode: string,
    readonly timeoutMs: number,
  ) {
    super(`Timeout after ${timeoutMs}ms calling provider "${providerCode}".`);
    this.name = 'IntegrationTimeoutError';
  }
}

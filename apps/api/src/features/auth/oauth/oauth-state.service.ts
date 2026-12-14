/**
 * Rôle : Gestion du **`state` OAuth 2.0** — mécanisme anti-CSRF
 * obligatoire dans tous les flows OAuth (RFC 6749 §10.12). Le state
 * est généré à l'initiation, signé HMAC-SHA256, transporté par le
 * navigateur à travers le provider, puis consommé une seule fois au
 * callback.
 *
 * **Format du state** (opaque côté client, base64url) :
 *
 *     `<base64url(JSON payload)>.<base64url(HMAC-SHA256 signature)>`
 *
 *     signed payload = {
 *       flow:      'login' | 'link',
 *       nonce:     string (32 chars base64url, 192 bits d'entropie),
 *       userId?:   string (UUID — flow='link' uniquement),
 *       orgSlug?:  string (slug org — login org-scoped),
 *       expiresAt: number (Unix epoch ms — double-check applicatif)
 *     }
 *
 * L'identifiant de navigateur est stocké avec le nonce dans Redis et
 * n'est jamais inclus dans le state transmis au fournisseur.
 *
 * **Cycle de vie** :
 *
 *   1. `buildState(input)` — appelé par `OAuthController.authorize()`.
 *      Génère un nonce, calcule `expiresAt`, stocke
 *      `oauth:state:<nonce>` → payload JSON dans Redis avec TTL,
 *      retourne le state signé (payload + HMAC).
 *
 *   2. Le client est redirigé vers le provider avec ce state en query
 *      param (`?state=<state>`).
 *
 *   3. Le provider redirige vers `<redirectUri>?code=...&state=<state>`
 *      (le state est préservé intact — spec OAuth).
 *
 *   4. `consumeState(state)` — appelé par `OAuthCallbackUseCase.execute()`.
 *      Vérifie :
 *        - signature HMAC (timing-safe — 400 `oauth.state_invalid`) ;
 *        - payload JSON bien formé (400 `oauth.state_invalid`) ;
 *        - `payload.expiresAt > now()` (400 `oauth.state_expired`,
 *          défense en profondeur — Redis TTL est la première barrière) ;
 *        - nonce présent en Redis + consommé atomiquement
 *          (`GETDEL` → 400 `oauth.state_expired` si absent,
 *          400 `oauth.state_already_used` si déjà consommé).
 *      Retourne le `OAuthStatePayload` validé.
 *
 * ⚠️ **Consommation atomique — anti-replay** — l'appel Redis est
 *    `GETDEL oauth:state:<nonce>` (une seule opération, atomique côté
 *    serveur Redis). Un second callback avec le même state → `null`
 *    (le nonce a été supprimé au premier `GETDEL`) → 400
 *    `oauth.state_already_used`. Cette protection empêche un attaquant
 *    qui aurait intercepté le state (log proxy, capture HTTP) de
 *    rejouer le callback pour obtenir une seconde session.
 *
 *    **ioredis 6.0.0 — `getdel` natif** — la méthode `client.getdel(key)`
 *    est utilisée directement. Elle est atomique côté serveur Redis
 *    (Redis ≥ 6.2). Pas de script Lua nécessaire pour ce cas simple.
 *
 *    **Fallback (si rétrogradation Redis < 6.2)** — remplacer par un
 *    script Lua atomique, sur le modèle de `TokenBucketService` :
 *    ```lua
 *    local v = redis.call('GET', KEYS[1])
 *    if v then redis.call('DEL', KEYS[1]) end
 *    return v
 *    ```
 *    Puis `await client.eval(LUA_GETDEL, 1, key)` à la place de
 *    `client.getdel(key)`.
 *
 * ⚠️ **Signature HMAC timing-safe** — la vérification compare avec
 *    `crypto.timingSafeEqual` (constant-time) pour éviter une attaque
 *    par mesure de timing qui permettrait de deviner la signature
 *    octet par octet.
 *
 * ⚠️ **Expiration double** — Redis TTL (primaire, configuré à
 *    `oauth.stateTtlSeconds`) ET `payload.expiresAt` (défense en
 *    profondeur — un attaquant qui aurait accès à Redis pourrait
 *    réinsérer un nonce consommé, mais la signature HMAC invaliderait
 *    le payload s'il modifiait `expiresAt`). Le double-check couvre
 *    aussi les cas où le TTL Redis aurait été oublié à l'INSERT
 *    (bug défensif).
 *
 * ⚠️ **Rotation du secret** — changer `OAUTH_STATE_SECRET` invalide
 *    TOUS les states en vol (fenêtre de `stateTtlSeconds`). Toute
 *    tentative de consommation post-rotation → 400 `oauth.state_invalid`
 *    (HMAC ne correspond plus). Opération à faire hors des heures de
 *    pointe (mais l'impact est court — 10 min de states invalidés).
 *
 * Dépend de :
 *   - `apps/api/src/config/configuration.ts` (`oauth.stateSecret`,
 *     `oauth.stateTtlSeconds`)
 *   - `apps/api/src/common/redis/redis.service.ts`
 *     (`getClient()` → client node-redis)
 *   - `apps/api/src/features/auth/oauth/oauth.dto.ts` (`OAuthProvider`,
 *     `OAuthStatePayload` sera déplacé ici — voir note)
 *   - `node:crypto` (`createHmac`, `randomBytes`, `timingSafeEqual`)
 *   - `@nestjs/common` (`BadRequestException`, `Injectable`, `Logger`)
 *   - `@nestjs/config` (`ConfigService`)
 *
 * Ressources DB touchées : AUCUNE.
 *   - Redis : clé `oauth:state:<nonce>` (TTL = stateTtlSeconds)
 *
 * Migrations d'origine : 0002_identity (users + OAuth providers).
 */

import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { RedisService } from '../../../common/redis/redis.service';
import type { AppConfiguration } from '../../../config/configuration';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload du state OAuth — les claims signés sont transportés à travers
 * le provider. Le client les reçoit en clair (base64url), mais ne peut
 * pas les forger (signature HMAC-SHA256).
 *
 * ⚠️ **Le state encodé est public en pratique** — ne jamais y mettre
 *    de donnée sensible. `clientDeviceId`, présent dans le résultat
 *    de `consumeState`, est conservé uniquement dans Redis et n'est
 *    pas inclus dans les claims transmis au provider.
 *
 * ⚠️ **`userId` optionnel** — présent uniquement pour `flow='link'`
 *    (l'utilisateur est déjà authentifié à l'initiation via
 *    `POST /v1/auth/oauth/:provider/link`, mais le state doit porter
 *    l'identité pour que le callback sache à qui lier). Absent pour
 *    `flow='login'` (l'identité est déduite du profil provider).
 *
 * ⚠️ **`orgSlug` optionnel** — présent quand `GET /v1/auth/oauth/:provider?org=<slug>`
 *    est utilisé (login org-scoped). Le callback résout l'org et
 *    enrichit la réponse. Voir `OAuthAuthorizationQuerySchema`.
 */
export interface OAuthStatePayload {
  /** Flow qui a émis ce state — vérifié strictement au callback. */
  flow: 'login' | 'link';
  /** Nonce one-time — clé de la consommation atomique Redis. */
  nonce: string;
  /** UUID du user (uniquement `flow: 'link'`). */
  userId?: string;
  /** Slug org (uniquement login org-scoped). */
  orgSlug?: string;
  /** Timestamp d'expiration (Unix epoch ms) — vérifié en défense. */
  expiresAt: number;
  /** Device navigateur conservé uniquement dans Redis, jamais dans le state public. */
  clientDeviceId?: string;
}

/**
 * Input de `buildState()` — paramètres nécessaires pour construire un
 * state. Aligné sur les query/body des endpoints d'initiation.
 *
 * ⚠️ **Pas de `nonce` ni `expiresAt`** — calculés par le service. Le
 *    caller ne peut PAS les forcer (sinon il pourrait créer un state
 *    permanent en passant `expiresAt: Infinity`).
 */
export interface OAuthStateBuildInput {
  /** Flow — `login` (GET /oauth/:provider) ou `link` (POST /oauth/:provider/link). */
  flow: 'login' | 'link';
  /** UUID du user — requis pour `flow: 'link'`, ignoré pour `login`. */
  userId?: string;
  /** Slug org — optionnel, présent si login depuis `<slug>.guc.cm/login`. */
  orgSlug?: string;
  /** Identifiant navigateur BFF, lié au nonce en stockage serveur uniquement. */
  clientDeviceId?: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Préfixe des clés Redis pour les states. `oauth:state:<nonce>`.
 * Isolé des autres clés OAuth (`oauth:token:*`, etc.) pour faciliter
 * le debug et les purges ciblées.
 */
const REDIS_KEY_PREFIX = 'oauth:state:';

/**
 * Longueur du nonce en bytes (avant base64url). 24 bytes = 192 bits
 * d'entropie — largement suffisant contre les collisions (birthday
 * bound à ~2^96 pour 1 % de collision). 32 chars base64url.
 */
const NONCE_BYTES = 24;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Longueur attendue d'un state signé bien formé. `<payload>.<sig>` :
 * payload ~120-180 chars + sig 43 chars + 1 dot = ~165-225. On accepte
 * 32-1024 (cohérent avec `OAUTH_STATE_MIN`/`OAUTH_STATE_MAX` dans
 * `oauth.dto.ts`).
 */
const STATE_MIN_LENGTH = 32;
const STATE_MAX_LENGTH = 1024;

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class OAuthStateService {
  private readonly logger = new Logger(OAuthStateService.name);
  /** Buffer HMAC — calculé une fois au boot (fail-fast si secret absent). */
  private readonly hmacSecret: Buffer;
  /** TTL Redis en secondes — borné 60–1800 par Zod. */
  private readonly ttlSeconds: number;

  constructor(
    config: ConfigService<AppConfiguration, true>,
    private readonly redis: RedisService,
  ) {
    const secret = config.get('oauth.stateSecret', { infer: true });
    if (typeof secret !== 'string' || secret.length < 32) {
      // Fail-fast — un state non signé OU signé avec un secret < 32
      // chars est trivialement forgeable. Refuser de démarrer est
      // préférable à un OAuth silencieusement compromis.
      throw new Error(
        '[OAuthStateService] OAUTH_STATE_SECRET requis ' +
          '(≥ 32 caractères). Générer avec : openssl rand -base64 48',
      );
    }
    this.hmacSecret = Buffer.from(secret, 'utf-8');

    const ttl = config.get('oauth.stateTtlSeconds', { infer: true });
    this.ttlSeconds = typeof ttl === 'number' ? ttl : 600;

    this.logger.log(
      `OAuthStateService initialisé (HMAC-SHA256, TTL=${this.ttlSeconds}s)`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // BUILD — initiation (authorize)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Construit un state signé HMAC et le stocke dans Redis (TTL =
   * `oauth.stateTtlSeconds`).
   *
   * **Usage** — appelé par `OAuthController.authorize()` juste avant
   * de rediriger l'utilisateur vers le provider. Le state est inclus
   * dans l'URL d'autorisation (`?state=<state>`) par l'adapter provider.
   *
   * @param input Paramètres du flow (`flow`, `userId?`, `orgSlug?`).
   * @returns State signé (base64url payload + signature) — string
   *          opaque à transporter tel quel par le client.
   *
   * @throws InternalServerErrorException (500) si l'écriture Redis
   *         échoue (Redis down, quota) — fail-fast, pas de session
   *         partielle. Le client peut réessayer immédiatement (Redis
   *         en général se rétablit en quelques secondes).
   */
  async buildState(input: OAuthStateBuildInput): Promise<string> {
    const nonce = randomBytes(NONCE_BYTES).toString('base64url');
    const expiresAt = Date.now() + this.ttlSeconds * 1000;

    const payload: OAuthStatePayload = {
      flow: input.flow,
      nonce,
      expiresAt,
      ...(input.userId ? { userId: input.userId } : {}),
      ...(input.orgSlug ? { orgSlug: input.orgSlug } : {}),
    };

    // ── 1. Stockage Redis (avant signature — si l'écriture échoue, on
    //    ne retourne PAS un state qui ne sera pas résolvable au callback).
    const client = this.redis.getClient();
    const key = `${REDIS_KEY_PREFIX}${nonce}`;
    try {
      // `set` avec `EX` = TTL en secondes (atomique). ioredis 6.x :
      // arguments POSITIONNELS (`'EX', seconds`), pas d'objet `{ EX }`
      // comme node-redis. L'overload `set(key, val, callback)` capte
      // `{ EX }` par erreur et TypeScript rejette.
      const storedPayload = {
        ...payload,
        ...(input.clientDeviceId
          ? { clientDeviceId: input.clientDeviceId }
          : {}),
      };
      await client.set(
        key,
        JSON.stringify(storedPayload),
        'EX',
        this.ttlSeconds,
      );
    } catch (err) {
      this.logger.error(
        `OAuthStateService.buildState — Redis SET a échoué : ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new Error(
        'Impossible de générer le state OAuth (Redis indisponible). ' +
          'Réessayez dans quelques secondes.',
      );
    }

    // ── 2. Signature HMAC du payload encodé.
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
      'base64url',
    );
    const signatureB64 = this.sign(payloadB64);

    return `${payloadB64}.${signatureB64}`;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CONSUME — callback (one-time)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie et consomme un state OAuth — atomique, one-time.
   *
   * **Usage** — appelé par `OAuthCallbackUseCase.execute()` en début de
   * flow (avant tout échange de code). Le payload retourné est le
   * contexte du flow (`flow`, `userId`, `orgSlug`).
   *
   * **Séquence de vérification** (fail-fast dans cet ordre) :
   *   1. Format brut (`<payload>.<sig>`, longueur dans bornes).
   *   2. Signature HMAC timing-safe.
   *   3. Payload JSON décodable + shape valide.
   *   4. `payload.expiresAt > now()` (défense en profondeur).
   *   5. Nonce présent en Redis (`GETDEL` — atomique).
   *
   * @param state State opaque reçu du provider (query param `?state=`).
   * @returns Payload validé (`OAuthStatePayload`).
   *
   * @throws BadRequestException (400) avec `code` stable :
   *   - `oauth.state_invalid`      — format, signature, ou payload KO.
   *   - `oauth.state_expired`      — nonce absent de Redis (TTL) ou
   *                                  `expiresAt` dépassé.
   *   - `oauth.state_already_used` — nonce déjà consommé (replay).
   */
  async consumeState(state: string): Promise<OAuthStatePayload> {
    // ── 1. Format brut ────────────────────────────────────────────────
    if (state.length < STATE_MIN_LENGTH || state.length > STATE_MAX_LENGTH) {
      throw this.invalidState('Longueur de state invalide.');
    }
    const dotIdx = state.lastIndexOf('.');
    if (dotIdx < 1 || dotIdx === state.length - 1) {
      throw this.invalidState('Format du state invalide (payload.signature).');
    }
    const payloadB64 = state.slice(0, dotIdx);
    const signatureB64 = state.slice(dotIdx + 1);

    // ── 2. Signature HMAC (timing-safe) ───────────────────────────────
    if (!this.verifySignature(payloadB64, signatureB64)) {
      throw this.invalidState('La signature HMAC du state ne correspond pas.');
    }

    // ── 3. Payload JSON + shape ───────────────────────────────────────
    let payload: OAuthStatePayload;
    try {
      const json = Buffer.from(payloadB64, 'base64url').toString('utf-8');
      const raw: unknown = JSON.parse(json);
      if (
        typeof raw !== 'object' ||
        raw === null ||
        !('flow' in raw) ||
        !('nonce' in raw) ||
        !('expiresAt' in raw)
      ) {
        throw new Error('shape invalide');
      }
      const obj = raw as Record<string, unknown>;
      if (obj.flow !== 'login' && obj.flow !== 'link') {
        throw new Error('flow invalide');
      }
      if (typeof obj.nonce !== 'string' || obj.nonce.length === 0) {
        throw new Error('nonce invalide');
      }
      if (typeof obj.expiresAt !== 'number') {
        throw new Error('expiresAt invalide');
      }
      if (obj.userId !== undefined && typeof obj.userId !== 'string') {
        throw new Error('userId invalide');
      }
      if (obj.orgSlug !== undefined && typeof obj.orgSlug !== 'string') {
        throw new Error('orgSlug invalide');
      }
      payload = {
        flow: obj.flow,
        nonce: obj.nonce,
        expiresAt: obj.expiresAt,
        ...(obj.userId ? { userId: obj.userId } : {}),
        ...(obj.orgSlug ? { orgSlug: obj.orgSlug } : {}),
      };
    } catch {
      throw this.invalidState('Payload du state malformé.');
    }

    // ── 4. Expiration applicative (défense en profondeur) ─────────────
    if (payload.expiresAt <= Date.now()) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/oauth-state-expired',
        title: 'State OAuth expiré',
        status: 400,
        detail:
          'Le délai de validité de cette tentative de connexion est ' +
          'écoulé. Relancez la connexion.',
        code: 'oauth.state_expired',
      });
    }

    // ── 5. Consommation atomique Redis (GETDEL) ───────────────────────
    const client = this.redis.getClient();
    const key = `${REDIS_KEY_PREFIX}${payload.nonce}`;
    let consumed: string | null;
    try {
      // `getdel` (MINUSCULE) = GET + DEL atomique — méthode native
      // ioredis 6.x (Redis >= 6.2 requis côté serveur). Un second appel
      // avec le même nonce retourne `null` (déjà supprimé) →
      // anti-replay. ioredis expose les commandes Redis en lowercase
      // (`getdel`, `setex`, `hgetall`…), pas en camelCase.
      consumed = await client.getdel(key);
    } catch (err) {
      this.logger.error(
        `OAuthStateService.consumeState — Redis GETDEL a échoué : ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new Error(
        'Impossible de vérifier le state OAuth (Redis indisponible). ' +
          'Réessayez dans quelques secondes.',
      );
    }

    if (consumed === null) {
      // Deux cas indistinguables côté Redis : TTL expiré OU déjà
      // consommé. On retourne `already_used` car c'est le cas le plus
      // probable à ce stade (le payload.expiresAt a déjà été validé
      // ci-dessus — donc le TTL Redis était forcément valide quand
      // l'utilisateur a cliqué le lien). Le message reste neutre.
      throw new BadRequestException({
        type: 'https://guc.cm/errors/oauth-state-already-used',
        title: 'State OAuth déjà utilisé',
        status: 400,
        detail:
          'Cette tentative de connexion a déjà été consommée. Si vous ' +
          'n’êtes pas à l’origine de cette action, contactez le support.',
        code: 'oauth.state_already_used',
      });
    }

    // ── 6. Double-check payload Redis == payload signé ────────────────
    //    Défense anti-tampering : un attaquant qui aurait accès à Redis
    //    pourrait insérer un payload différent sous le même nonce. La
    //    signature HMAC garantit l'intégrité, mais comparer les deux
    //    détecte une éventuelle désynchronisation.
    try {
      const fromRedis = JSON.parse(consumed) as Record<string, unknown>;
      if (
        fromRedis.flow !== payload.flow ||
        fromRedis.nonce !== payload.nonce ||
        fromRedis.expiresAt !== payload.expiresAt ||
        (fromRedis.clientDeviceId !== undefined &&
          (typeof fromRedis.clientDeviceId !== 'string' ||
            !UUID_PATTERN.test(fromRedis.clientDeviceId)))
      ) {
        throw this.invalidState(
          'Le payload Redis ne correspond pas au payload signé.',
        );
      }
      if (typeof fromRedis.clientDeviceId === 'string') {
        payload.clientDeviceId = fromRedis.clientDeviceId;
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw this.invalidState('Payload Redis illisible.');
    }

    return payload;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — signature
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Signe un payload base64url avec HMAC-SHA256.
   *
   * @param payloadB64 Payload JSON encodé base64url (la signature
   *                   porte UNIQUEMENT sur le payload, pas sur le dot).
   * @returns Signature base64url (43 chars pour SHA-256).
   */
  private sign(payloadB64: string): string {
    return createHmac('sha256', this.hmacSecret)
      .update(payloadB64, 'utf-8')
      .digest('base64url');
  }

  /**
   * Vérifie une signature HMAC en temps constant (`timingSafeEqual`).
   * Évite une attaque par mesure de temps qui permettrait de deviner
   * la signature octet par octet.
   *
   * @returns `true` si signature valide, `false` sinon (jamais throw).
   */
  private verifySignature(payloadB64: string, signatureB64: string): boolean {
    const expected = this.sign(payloadB64);
    const expectedBuf = Buffer.from(expected, 'utf-8');
    const providedBuf = Buffer.from(signatureB64, 'utf-8');

    // `timingSafeEqual` throw si les longueurs diffèrent. On compare
    // donc d'abord les longueurs (fuite d'information minimale —
    // longueur de signature HMAC-SHA256 = 43 chars base64url, déjà
    // publique).
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }
    return timingSafeEqual(expectedBuf, providedBuf);
  }

  /**
   * Helper — construit une `BadRequestException` pour `state_invalid`
   * avec un `detail` contextuel. Factorisé pour éviter la duplication
   * des 4 appels (format, signature, payload, Redis sync).
   */
  private invalidState(detail: string): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/oauth-state-invalid',
      title: 'State OAuth invalide',
      status: 400,
      detail: `State OAuth invalide : ${detail}`,
      code: 'oauth.state_invalid',
    });
  }
}

/**
 * Rôle : Cache JSON Redis partagé entre les instances de l'API pour les
 * read models dont une courte fenêtre de données périmées est acceptable.
 * Les lectures et écritures Redis sont bornées dans le temps et restent
 * best-effort : une panne Redis renvoie toujours vers le loader PostgreSQL.
 *
 * ⚠️ Ne pas y placer de jeton, secret ou donnée d'autorisation utilisée par
 *    un guard. Les clés doivent inclure le scope utilisateur et les caches
 *    d'affichage doivent garder un TTL court. La validation de session et
 *    les contrôles d'accès métier restent exécutés sur chaque requête.
 *
 * ⚠️ `rememberJson()` déduplique aussi les miss concurrents dans un même
 *    processus. Redis partage les valeurs entre instances; chaque instance
 *    garde néanmoins son propre single-flight local.
 *
 * Dépend de : `RedisModule` (`REDIS_CLIENT`, client ioredis singleton).
 */

import { Inject, Injectable } from '@nestjs/common';

import { REDIS_CLIENT, type GucRedisClient } from './redis.client';

const REDIS_CACHE_OPERATION_TIMEOUT_MS = 120;

@Injectable()
export class RedisCacheService {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(@Inject(REDIS_CLIENT) private readonly redis: GucRedisClient) {}

  /**
   * Retourne la valeur Redis si elle existe, sinon charge la source et
   * mémorise son JSON pendant `ttlSeconds`.
   *
   * Une réponse Redis illisible est traitée comme un miss. Les erreurs et
   * délais Redis n'empêchent jamais le chargement depuis la source.
   *
   * @param key Clé versionnée et déjà scopée par le consommateur.
   * @param ttlSeconds Durée de vie strictement positive en secondes.
   * @param loader Chargement autoritaire exécuté en cas de miss.
   * @returns La valeur décodée ou chargée.
   */
  async rememberJson<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
      throw new RangeError(
        'ttlSeconds doit être un entier strictement positif',
      );
    }

    const cached = await this.read(key);
    if (cached !== undefined) return cached as T;

    const existing = this.inFlight.get(key);
    if (existing) return (await existing) as T;

    const pending = this.loadAndStore(key, ttlSeconds, loader);
    this.inFlight.set(key, pending);

    try {
      return await pending;
    } finally {
      if (this.inFlight.get(key) === pending) this.inFlight.delete(key);
    }
  }

  private async read(key: string): Promise<unknown> {
    if (this.redis.status !== 'ready') return undefined;

    const raw = await this.withTimeout(this.redis.get(key));
    if (raw === undefined || raw === null) return undefined;

    try {
      return JSON.parse(raw) as unknown;
    } catch {
      // Une valeur invalide (ancienne version/manuelle) ne doit pas casser
      // le read model. On la remplace au prochain chargement réussi.
      return undefined;
    }
  }

  private async loadAndStore<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    const value = await loader();
    const serialized = JSON.stringify(value);

    if (serialized !== undefined && this.redis.status === 'ready') {
      await this.withTimeout(this.redis.set(key, serialized, 'EX', ttlSeconds));
    }

    return value;
  }

  /**
   * Borne une opération Redis pour qu'un cache indisponible ne s'ajoute
   * pas à la latence du chemin PostgreSQL.
   */
  private async withTimeout<T>(operation: Promise<T>): Promise<T | undefined> {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => {
      timeoutId = setTimeout(
        () => resolve(undefined),
        REDIS_CACHE_OPERATION_TIMEOUT_MS,
      );
    });
    const result = await Promise.race([
      operation.then(
        (value) => value as T | undefined,
        () => undefined,
      ),
      timeout,
    ]);

    if (timeoutId !== undefined) clearTimeout(timeoutId);
    return result;
  }
}

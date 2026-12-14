/**
 * Rôle : Enveloppe minimale autour du client `ioredis` singleton. Expose
 * `ping()` (health check) et `getClient()` (accès pour les workers BullMQ
 * et les services qui ont besoin du client brut).
 *
 * Dépend de :
 *   - apps/api/src/common/redis/redis.client.ts (token REDIS_CLIENT)
 *
 * À respecter :
 *   - Aucun état propre : ne fait que déléguer au client injecté.
 *   - `onApplicationShutdown()` ferme Redis après l'arrêt du serveur HTTP.
 *   - `ping()` catch toutes les erreurs → `false`, jamais d'exception :
 *     utilisé par `/health/ready` qui doit répondre 503 et non planter.
 *   - Ne JAMAIS logger les URLs Redis (peuvent contenir `:password@`).
 */

import {
  Inject,
  Injectable,
  Logger,
  OnApplicationShutdown,
} from '@nestjs/common';
import { REDIS_CLIENT, type GucRedisClient } from './redis.client';

@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: GucRedisClient) {
    this.logger.log('RedisService initialisé');
  }

  /**
   * Retourne le client `ioredis` brut pour les consommateurs avancés
   * (BullMQ `connection`, token bucket rate-limit, cache).
   *
   * ⚠️ Ne pas `quit()` ce client depuis un consommateur : la fermeture
   * est gérée par `onApplicationShutdown()`.
   */
  getClient(): GucRedisClient {
    return this.redis;
  }

  /**
   * Vérifie que Redis répond (`PING` → `PONG`).
   *
   * @returns `true` si Redis est joignable et répond, `false` sinon
   */
  async ping(): Promise<boolean> {
    try {
      const reply = await this.redis.ping();
      return reply === 'PONG';
    } catch (err) {
      this.logger.debug(`Redis ping échoué : ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * Ferme Redis après la fermeture du serveur HTTP pour ne pas couper
   * les requêtes en cours pendant l'arrêt.
   */
  async onApplicationShutdown(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      // `quit()` peut throw si la connexion est déjà fermée — silencieux.
    }
    this.logger.log('Redis fermé');
  }
}

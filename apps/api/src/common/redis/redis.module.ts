/**
 * Rôle : Module global exposant un client Redis singleton et le
 * `RedisService` (health check, accès brut pour BullMQ).
 *
 * Dépend de :
 *   - apps/api/src/config/configuration.ts (namespace `redis.url`)
 *   - apps/api/src/common/redis/redis.client.ts
 *   - apps/api/src/common/redis/redis.service.ts
 *
 * À respecter :
 *   - `@Global()` : évite de réimporter partout.
 *   - Une seule instance `new Redis(...)` dans toute l'API.
 *   - `maxRetriesPerRequest: null` — requis par BullMQ (évite l'erreur
 *     « max retries per request » lors des BLOCK sur les queues).
 *   - `enableReadyCheck: true` — évite de servir avant que Redis ne soit
 *     prêt (protection contre les races de démarrage).
 *   - `lazyConnect: false` — connexion immédiate au démarrage pour que
 *     `/health/ready` reflète l'état réel dès la 1ère requête.
 */

import { Global, Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

import type { AppConfiguration } from '../../config/configuration';
import { REDIS_CLIENT, type GucRedisClient } from './redis.client';
import { RedisCacheService } from './redis-cache.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (
        config: ConfigService<AppConfiguration, true>,
      ): GucRedisClient => {
        const url = config.get('redis.url', { infer: true });
        const logger = new Logger('RedisModule');
        let unavailableWarningLogged = false;
        const client = new Redis(url, {
          // Indispensable pour BullMQ (BLOCK sur les queues).
          maxRetriesPerRequest: null,
          // Vérifie que la connexion est prête avant de la mettre à dispo.
          enableReadyCheck: true,
          // Connexion immédiate : /health/ready doit être fiable dès le boot.
          lazyConnect: false,
          // Reconnexion automatique avec backoff intégré à ioredis.
          retryStrategy: (times) => Math.min(times * 200, 2_000),
        });

        // ioredis emits `error` on every failed reconnect. Handle it here
        // and log only the transition into an outage, so a missing local
        // Redis instance does not flood the API console with identical
        // ECONNREFUSED stack traces. Health checks still report Redis down.
        client.on('error', () => {
          if (unavailableWarningLogged) return;
          unavailableWarningLogged = true;
          logger.warn('Redis indisponible; reconnexion automatique en cours.');
        });
        client.on('ready', () => {
          if (!unavailableWarningLogged) return;
          unavailableWarningLogged = false;
          logger.log('Connexion Redis rétablie.');
        });

        return client;
      },
    },
    RedisService,
    RedisCacheService,
  ],
  exports: [REDIS_CLIENT, RedisService, RedisCacheService],
})
export class RedisModule {}

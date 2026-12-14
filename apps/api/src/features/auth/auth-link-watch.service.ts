/**
 * Rôle : coordonner, via Redis, un lien d'authentification ouvert sur un
 * appareil et l'écran OTP correspondant ouvert sur un autre appareil.
 *
 * Le navigateur émet un watchId aléatoire lors de la demande du code.
 * Redis l'associe au challenge; après validation réussie d'un lien, le
 * challenge est marqué comme vérifié. Le watchId ne donne accès qu'à cet
 * état booléen — jamais au code, au token de reset ou aux données du compte.
 *
 * Les associations et événements expirent avec le TTL du lien. Les clients
 * inconnus reçoivent aussi un watchId non suivi pour garder une réponse
 * uniforme.
 */
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { RedisService } from '../../common/redis/redis.service';

const WATCH_TTL_SECONDS = 10 * 60;
// Link-watch is an optional cross-device UX feature. It must never keep an
// OTP request open while Redis is reconnecting or unavailable.
const WATCH_WRITE_TIMEOUT_MS = 500;
const WATCH_KEY_PREFIX = 'auth:link-watch:';
const VERIFIED_KEY_PREFIX = 'auth:link-verified:';

@Injectable()
export class AuthLinkWatchService {
  private readonly logger = new Logger(AuthLinkWatchService.name);

  constructor(private readonly redis: RedisService) {}

  /**
   * Émet un identifiant opaque pour la réponse de demande de code.
   *
   * Si un challenge existe, son association est enregistrée avant l'envoi
   * du lien afin qu'un clic immédiat soit observable par l'autre appareil.
   */
  async issue(challengeIds?: string | string[]): Promise<string> {
    const watchId = randomUUID();
    const ids = challengeIds
      ? Array.isArray(challengeIds)
        ? challengeIds
        : [challengeIds]
      : [];
    if (ids.length > 0) {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const write = this.redis
          .getClient()
          .set(
            `${WATCH_KEY_PREFIX}${watchId}`,
            JSON.stringify(ids),
            'EX',
            WATCH_TTL_SECONDS,
          )
          .then(
            () => true,
            (error: unknown) => {
              this.logger.error(
                `Unable to register link watcher (error=${error instanceof Error ? error.message : 'UnknownError'})`,
              );
              return false;
            },
          );
        const completed = await Promise.race([
          write,
          new Promise<false>((resolve) => {
            timeout = setTimeout(() => resolve(false), WATCH_WRITE_TIMEOUT_MS);
          }),
        ]);
        if (!completed) {
          this.logger.warn(
            `Link watcher registration timed out after ${WATCH_WRITE_TIMEOUT_MS}ms; continuing without cross-device link tracking`,
          );
        }
      } catch (error) {
        this.logger.error(
          `Unable to register link watcher (error=${error instanceof Error ? error.message : 'UnknownError'})`,
        );
      } finally {
        if (timeout) clearTimeout(timeout);
      }
    }
    return watchId;
  }

  /**
   * Marque un challenge comme vérifié par lien après sa consommation réussie.
   *
   * Un incident Redis ne doit pas transformer un lien déjà consommé en
   * réponse d'échec; il est journalisé explicitement et l'utilisateur peut
   * toujours poursuivre sur l'appareil qui a ouvert le lien.
   */
  async markVerified(challengeId: string): Promise<void> {
    try {
      await this.redis
        .getClient()
        .set(
          `${VERIFIED_KEY_PREFIX}${challengeId}`,
          '1',
          'EX',
          WATCH_TTL_SECONDS,
        );
    } catch (error) {
      this.logger.error(
        `Unable to publish link verification event (challenge=${challengeId}, error=${error instanceof Error ? error.message : 'UnknownError'})`,
      );
    }
  }

  /**
   * Retourne uniquement si le challenge associé a été vérifié par lien.
   * Un watchId aléatoire/non associé retourne `false` sans révéler de compte.
   */
  async isVerified(watchId: string): Promise<boolean> {
    const client = this.redis.getClient();
    const stored = await client.get(`${WATCH_KEY_PREFIX}${watchId}`);
    if (!stored) return false;

    let challengeIds: string[];
    try {
      const parsed: unknown = JSON.parse(stored);
      challengeIds =
        Array.isArray(parsed) && parsed.every((id) => typeof id === 'string')
          ? parsed
          : [stored];
    } catch {
      challengeIds = [stored];
    }

    for (const challengeId of challengeIds) {
      if ((await client.get(`${VERIFIED_KEY_PREFIX}${challengeId}`)) === '1') {
        return true;
      }
    }
    return false;
  }
}

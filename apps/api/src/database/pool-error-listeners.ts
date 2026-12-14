import type { Logger } from '@nestjs/common';
import type { Pool as PgPool } from 'pg';
import { sanitizeDbMessage } from './sanitize';

/**
 * Garde les erreurs des clients visibles pendant toute leur durée de vie.
 *
 * pg-pool retire son listener d'inactivité lorsqu'un client est emprunté.
 * Un reset TCP tardif ne doit donc ni devenir une erreur EventEmitter non
 * gérée, ni contourner la journalisation sanitisée du pool.
 *
 * @param pool Pool PostgreSQL auquel rattacher les listeners.
 * @param logger Logger Nest du pool.
 * @param poolName Nom utilisé dans le message de diagnostic.
 */
export function registerPoolErrorListeners(
  pool: PgPool,
  logger: Logger,
  poolName: string,
): void {
  const loggedErrors = new WeakSet<Error>();
  const logError = (error: Error): void => {
    if (loggedErrors.has(error)) return;
    loggedErrors.add(error);

    logger.error(
      `${poolName} error: ${sanitizeDbMessage(error.message)}`,
      sanitizeDbMessage(error.stack ?? ''),
    );
  };

  pool.on('connect', (client) => {
    client.on('error', logError);
  });
  pool.on('error', logError);
}

/**
 * Rôle : Déclencheur **@Cron** du sync FX quotidien (6h UTC). Délègue
 * la totalité de la logique au `SyncExchangeRatesUseCase` — ce worker
 * ne fait QUE le scheduling et le logging.
 *
 * ⚠️ **Choix architectural — Cron pour FX** : les taux FX sont une
 *    donnée quotidienne, non urgente, à faible volume (≤ 60 rows/jour).
 *    Un worker @Cron est suffisant ; BullMQ serait overkill. Les autres
 *    workers (paiements, notifications) gardent BullMQ.
 *
 * ⚠️ **Idempotence** — un rejeu (redémarrage pod à 6h05) ne crée pas
 *    de doublon : `rates.insert()` fait `ON CONFLICT DO NOTHING`.
 *
 * ⚠️ **Gestion d'erreur** — un throw du use-case (panne réseau, DB
 *    down) est attrapé et loggué. Le scheduler NestJS ne s'arrête PAS.
 *    Un échec FX = retry demain matin.
 *
 * ⚠️ **Enregistrement** — ce worker DOIT être enregistré dans un
 *    module qui importe `ReferenceModule` (pour injecter
 *    `SyncExchangeRatesUseCase`). Typiquement `WorkersModule` ou
 *    `AppModule`. `@nestjs/schedule` (ScheduleModule.forRoot()) doit
 *    être dans `AppModule`.
 *
 * Dépend de :
 *   - `../features/reference/use-cases/sync-exchange-rates.use-case.js`
 *   - `@nestjs/schedule` (`@Cron`)
 *   - `@nestjs/common` (`Injectable`, `Logger`)
 *
 * Ressources DB touchées : AUCUNE **directement** — le use-case gère
 *   `currencies` + `exchange_rates` + `audit_events`.
 *
 * Migrations d'origine : `0004_reference_data`, `0015_integration_routing`,
 *   `0016_sync_currency_ensure`
 */

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { SyncExchangeRatesUseCase } from '../features/reference/use-cases/sync-exchange-rates.use-case.js';

@Injectable()
export class SyncExchangeRatesCron {
  private readonly logger = new Logger(SyncExchangeRatesCron.name);

  constructor(private readonly useCase: SyncExchangeRatesUseCase) {}

  /**
   * Exécution quotidienne à **6h00 UTC**.
   *
   * ⚠️ **Pourquoi 6h UTC ?**
   *    - BEAC publie vers 5h30 UTC.
   *    - ECB publie vers 15h UTC la veille.
   *    - 6h UTC = compromis, avant les heures de pointe CEMAC (7h-9h).
   *
   * ⚠️ **`@Cron` exception** — pas de re-throw. Un throw tuerait le
   *    scheduler NestJS. On log l'erreur et on attend demain.
   */
  @Cron('0 6 * * *', {
    name: 'sync-exchange-rates',
    timeZone: 'UTC',
  })
  async run(): Promise<void> {
    const startedAt = Date.now();
    this.logger.log('Sync FX démarré (cron @ 6h UTC)');

    try {
      const result = await this.useCase.execute({});

      this.logger.log(
        `Sync FX terminé en ${Date.now() - startedAt}ms — ` +
          `inserted=${result.inserted}, skipped=${result.skipped}, ` +
          `errors=${result.errors.length}`,
      );

      for (const err of result.errors) {
        this.logger.warn(
          `Sync FX erreur (provider=${err.provider}, pair=${err.pair}): ` +
            `${err.message}`,
        );
      }
    } catch (err) {
      this.logger.error(
        `Sync FX ÉCHOUÉ en ${Date.now() - startedAt}ms — ` +
          `retry demain 6h UTC. Cause: ${(err as Error).message}`,
        (err as Error).stack,
      );
      // Ne PAS re-throw (scheduler doit rester en vie).
    }
  }
}

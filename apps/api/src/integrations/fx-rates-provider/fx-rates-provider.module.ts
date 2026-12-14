/**
 * Rôle : Module NestJS de l'intégration FX rates. Enregistre et
 * exporte les 3 adaptateurs (`EcbAdapter`, `OpenExchangeAdapter`,
 * `BeacAdapter`) pour qu'ils soient injectables dans le
 * `INTEGRATION_ADAPTERS` factory de `IntegrationsModule`.
 *
 * ⚠️ **Pas de repository/service/use-case** — les adaptateurs sont
 *    purs (HTTP + mapping). L'orchestration vit dans
 *    `SyncExchangeRatesUseCase` (feature reference).
 *
 * ⚠️ **`ConfigModule`** — importé pour que les adaptateurs puissent
 *    lire d'éventuelles variables d'environnement (URLs par défaut,
 *    feature flags). En V1, les URLs viennent de
 *    `integration_connections.base_url` (DB), pas de la config.
 *
 * Dépend de :
 *   - `@nestjs/common` (Module)
 *   - `@nestjs/config` (ConfigModule)
 *   - `./fx-rates-provider.client.js` (3 adaptateurs)
 *
 * Ressources DB touchées : AUCUNE.
 *
 * Migrations d'origine : `0015_integration_routing`
 */

import { Module } from '@nestjs/common';
import {
  BeacAdapter,
  EcbAdapter,
  OpenExchangeAdapter,
} from './fx-rates-provider.client.js';

@Module({
  providers: [EcbAdapter, OpenExchangeAdapter, BeacAdapter],
  exports: [EcbAdapter, OpenExchangeAdapter, BeacAdapter],
})
export class FxRatesProviderModule {}

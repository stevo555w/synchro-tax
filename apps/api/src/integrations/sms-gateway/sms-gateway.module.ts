/**
 * Rôle : Module NestJS de l'intégration **SMS transactionnel**.
 * Enregistre et exporte les 3 adaptateurs (`AfricasTalkingAdapter`,
 * `TwilioAdapter`, `OrangeSmsAdapter`) pour qu'ils soient injectables
 * dans la factory `INTEGRATION_ADAPTERS` de `IntegrationsModule`, et
 * enregistre le `SmsWebhookController` pour recevoir les delivery
 * reports.
 *
 * ⚠️ **Pas de repository / service / use-case dans ce module** —
 *    les adaptateurs sont **purs** (HTTP + mapping, aucune DB). Toute
 *    l'orchestration métier vit **hors du module** :
 *      - `SendSmsUseCase` (feature `notifications` / `auth` pour les
 *        OTP) orchestre la création du payload, l'appel
 *        `RouteExecutor`, et l'enregistrement du `providerReference`
 *        dans la table métier ;
 *      - `sms-gateway.webhook.controller.ts` (fichier 4/5) traite
 *        les delivery reports entrants ;
 *      - `RouteExecutor` (déjà existant) sélectionne l'adaptateur
 *        selon `integration_routes.priority`.
 *
 * Les adaptateurs ne lisent pas directement `ConfigService` : les URL
 * viennent de `integration_connections.base_url` (DB) et les secrets de
 * `integration_connections.secret_reference` (DB, JSON variant par
 * provider), résolus par le coffre Supabase Vault commun.
 *
 * ⚠️ **Ce module NE contient PAS le `RouteExecutor`** — il est
 *    enregistré une seule fois dans `IntegrationsModule` (feature
 *    level). Ici, uniquement les **adaptateurs** (fournisseurs de
 *    capacité `messaging.sms.send`) + le **controller webhook**.
 *
 * ⚠️ **Enregistrement dans `INTEGRATION_ADAPTERS`** — la factory
 *    `INTEGRATION_ADAPTERS` de `IntegrationsModule` injecte les 3
 *    adaptateurs exportés par ce module. Sans cet enregistrement,
 *    une route `integration_routes.provider_id = <twilio>` est
 *    résolvable en DB mais non exécutable.
 *
 * ⚠️ **`SmsWebhookController` enregistré ici** — c'est le seul
 *    endroit où `INTEGRATION_ADAPTERS` (pour `verifySignature` +
 *    accès aux adaptateurs) et `TenantContextRunner` (pour la
 *    persistance) sont disponibles simultanément.
 *
 * ⚠️ **V1 = AT + Twilio actifs, Orange SMS stub** — AT et Twilio
 *    fonctionnent, Orange SMS retourne
 *    `rejected/unsupported_provider` (provider non seedé en DB).
 *
 * ⚠️ **Stubs Orange — pourquoi l'exporter quand même ?** — comme
 *    `BeacAdapter` dans `fx-rates-provider.module.ts` et
 *    `ResendAdapter`/`MailgunAdapter` dans `email-gateway.module.ts` :
 *      - **Routes résolvables** — si un admin configure une route
 *        `orange_sms` en DB, `RouteExecutor` trouve l'adaptateur et
 *        loggue `rejected/unsupported_provider` (erreur explicite) ;
 *      - **Migration V2 sans redéploiement** — passer de stub à
 *        implémentation réelle = remplacer `collect()` dans
 *        `OrangeSmsAdapter`. Module et câblage inchangés ;
 *      - **Symétrie de tests** — le spec teste les 3 adaptateurs.
 *
 * Dépend de :
 *   - `@nestjs/common` (`Module`)
 *   - `@nestjs/config` (`ConfigModule`)
 *   - `./sms-gateway.client.js` (`AfricasTalkingAdapter`,
 *     `TwilioAdapter`, `OrangeSmsAdapter`)
 *   - `./sms-gateway.webhook.controller.js` (`SmsWebhookController`)
 *
 * Ressources DB touchées : **AUCUNE** — les adaptateurs sont purs
 *   (HTTP via `fetch`), le controller fait des SELECT/INSERT via
 *   `TenantContextRunner` (injecté).
 *
 * Utilisé par :
 *   - `apps/api/src/features/integrations/integrations.module.ts`
 *     (câblage dans la factory `INTEGRATION_ADAPTERS` + import).
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (tables `integration_*`)
 *   - `0023_integration_addons` (souscriptions, plans)
 *
 * Migrations futures (si ajout d'un provider SMS) :
 *   - `00XX_sms_events` — table pour les webhooks SMS (idempotence
 *     `provider_event_id`, traités par le controller webhook)
 *   - `00XX_sms_suppressions` — table pour les numéros en `rejected`
 *     définitif (opt-out, invalide)
 */

import { Module } from '@nestjs/common';
import {
  AfricasTalkingAdapter,
  OrangeSmsAdapter,
  TwilioAdapter,
} from './sms-gateway.client.js';
import { SmsWebhookController } from './sms-gateway.webhook.controller.js';

/**
 * Module NestJS — enregistre et exporte les **3 adaptateurs SMS
 * transactionnel** pour injection dans `INTEGRATION_ADAPTERS`, et
 * enregistre le `SmsWebhookController`.
 *
 * **Providers exportés** :
 *   - `AfricasTalkingAdapter` — **actif V1** (`POST /version1/messaging`
 *     + webhook form-urlencoded + IP whitelist).
 *   - `TwilioAdapter` — **actif V1** (`POST /Messages.json` + webhook
 *     HMAC-SHA1 + `status()` polling).
 *   - `OrangeSmsAdapter` — **stub V2** (`collect()` retourne toujours
 *     `rejected/unsupported_provider`).
 *
 * **Controller exporté** :
 *   - `SmsWebhookController` — `POST /v1/webhooks/sms/:provider`.
 *
 * ⚠️ **Contrairement à `EmailGatewayModule`** — ce module enregistre
 *    aussi un **controller**. C'est cohérent : le webhook SMS et les
 *    adaptateurs SMS sont deux faces de la même intégration, ils
 *    doivent être dans le même module pour partager
 *    `INTEGRATION_ADAPTERS` et `TenantContextRunner`.
 *
 * @example Câblage dans `IntegrationsModule`
 *   ```typescript
 *   @Module({
 *     imports: [
 *       ConfigModule,
 *       DatabaseModule,
 *       EmailGatewayModule,
 *       FxRatesProviderModule,
 *       SmsGatewayModule,   // ← ce module
 *     ],
 *     providers: [
 *       RouteExecutor,
 *       {
 *         provide: INTEGRATION_ADAPTERS,
 *         useFactory: (
 *           sendGrid, resend, mailgun,
 *           ecb, openExchange, beac,
 *           at, twilio, orangeSms,
 *         ) => [
 *           sendGrid, resend, mailgun,
 *           ecb, openExchange, beac,
 *           at, twilio, orangeSms,
 *         ],
 *         inject: [
 *           SendGridAdapter, ResendAdapter, MailgunAdapter,
 *           EcbAdapter, OpenExchangeAdapter, BeacAdapter,
 *           AfricasTalkingAdapter, TwilioAdapter, OrangeSmsAdapter,
 *         ],
 *       },
 *     ],
 *     exports: [RouteExecutor],
 *   })
 *   export class IntegrationsModule {}
 *   ```
 */
@Module({
  /**
   * **`SmsWebhookController`** — reçoit les delivery reports entrants
   * des providers (AT + Twilio en V1).
   *
   * ⚠️ **Enregistré ici** — c'est le seul endroit où
   *    `INTEGRATION_ADAPTERS` (pour `verifySignature` et l'accès aux
   *    adaptateurs) et `TenantContextRunner` (pour la persistance)
   *    sont disponibles simultanément.
   */
  controllers: [SmsWebhookController],

  /**
   * **3 adaptateurs** — aucune dépendance de constructeur.
   */
  providers: [AfricasTalkingAdapter, TwilioAdapter, OrangeSmsAdapter],

  /**
   * **Exports nus** — `IntegrationsModule` importe ce module et
   * accède aux classes pour les injecter dans sa factory
   * `INTEGRATION_ADAPTERS`.
   */
  exports: [AfricasTalkingAdapter, TwilioAdapter, OrangeSmsAdapter],
})
export class SmsGatewayModule {}

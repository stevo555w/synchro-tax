/**
 * Rôle : Module NestJS de l'intégration **email transactionnel**.
 * Enregistre et exporte les 3 adaptateurs (`SendGridAdapter`,
 * `ResendAdapter`, `MailgunAdapter`) pour qu'ils soient injectables
 * dans la factory `INTEGRATION_ADAPTERS` de `IntegrationsModule`.
 *
 * ⚠️ **Pas de repository / service / use-case dans ce module** —
 *    les adaptateurs sont **purs** (HTTP + mapping, aucune DB, aucun
 *    état). Toute l'orchestration métier vit **hors du module** :
 *      - `SendEmailUseCase` (feature `notifications` / `auth` pour les
 *        OTP) orchestre la création du payload, l'appel
 *        `RouteExecutor`, et l'enregistrement du `providerReference`
 *        dans la table métier ;
 *      - `email-gateway.webhook.controller.ts` (fichier 4/5) traite
 *        les événements entrants (delivered, bounce, opened) ;
 *      - `RouteExecutor` (déjà existant) sélectionne l'adaptateur
 *        selon `integration_routes.priority`.
 *
 * ⚠️ **Secrets** — les connexions stockent des références opaques
 *    `vault://<uuid>`. Le service de secrets partagé, exporté par
 *    `CommonModule`, fournit les credentials à SendGrid et au contrôleur
 *    webhook.
 *
 * ⚠️ **Ce module NE contient PAS le `RouteExecutor`** — il est
 *    enregistré une seule fois dans `IntegrationsModule` (feature
 *    level). Ici, uniquement les **adaptateurs** (fournisseurs de
 *    capacité `messaging.email.send`).
 *
 * ⚠️ **Enregistrement dans `INTEGRATION_ADAPTERS`** — la factory
 *    `INTEGRATION_ADAPTERS` de `IntegrationsModule` **injecte** les
 *    3 adaptateurs exportés par ce module, et les ajoute au tableau
 *    consommé par `RouteExecutor`. Sans cet enregistrement, une
 *    route `integration_routes.provider_id = <sendgrid>` est
 *    **résolvable en DB mais non exécutable** — `RouteExecutor`
 *    loggue `no_adapter_for_provider` et retourne `failed/no_route`.
 *    Le module **DOIT** être importé par `IntegrationsModule` pour
 *    que la capability fonctionne.
 *
 *    Ordre d'exécution au boot :
 *      1. `AppModule` importe `IntegrationsModule` ;
 *      2. `IntegrationsModule` importe `EmailGatewayModule` (ce
 *         fichier) ;
 *      3. `EmailGatewayModule` instancie les 3 adaptateurs (aucune
 *         dépendance) ;
 *      4. `IntegrationsModule` injecte les 3 adaptateurs dans sa
 *         factory `INTEGRATION_ADAPTERS` ;
 *      5. `RouteExecutor` (fourni par `IntegrationsModule`) reçoit
 *         le tableau complet via `@Inject(INTEGRATION_ADAPTERS)`.
 *
 * ⚠️ **Providers actifs V1** — SendGrid et Mailgun sont opérationnels;
 *    Resend reste un stub. Le module exporte les trois adaptateurs sans
 *    choisir le provider actif : `RouteExecutor` résout cette décision
 *    depuis les routes et connexions configurées.
 *
 * ⚠️ **Pas d'injection de `RouteExecutor` dans ce module** —
 *    interdiction formelle : `RouteExecutor` dépend de
 *    `INTEGRATION_ADAPTERS` (le tableau), et ce module **contribue**
 *    à ce tableau. Si l'un des adaptateurs dépendait de
 *    `RouteExecutor`, on créerait un **cycle de dépendances**
 *    (`RouteExecutor → INTEGRATION_ADAPTERS → SendGridAdapter →
 *    RouteExecutor`). Aucun adaptateur ne dépend de `RouteExecutor`.
 *
 * ⚠️ **Pas de `forwardRef` nécessaire** — la chaîne de dépendances
 *    est strictement acyclique :
 *      `EmailGatewayModule → SendGridAdapter` (leaf, aucune
 *      dépendance) ;
 *      `IntegrationsModule → EmailGatewayModule + RouteExecutor` ;
 *      `RouteExecutor → INTEGRATION_ADAPTERS` (tableau, pas les
 *      classes directement).
 *    `forwardRef` serait un antipattern ici (signe qu'on a cassé la
 *    hiérarchie).
 *
 * Dépend de :
 *   - `@nestjs/common` (`Module`)
 *   - `@nestjs/config` (`ConfigModule` — voir JSDoc ci-dessus pour
 *     la justification)
 *   - `./email-gateway.client.js` (`SendGridAdapter`,
 *     `ResendAdapter`, `MailgunAdapter`)
 *
 * Ressources DB touchées : **AUCUNE** — les adaptateurs sont purs
 *   (HTTP sortant via `fetch`, aucune DB). Les connexions
 *   `integration_connections` sont lues par `RouteExecutor` (pas
 *   par les adaptateurs directement — les infos sont transmises via
 *   `IntegrationContext.connection`).
 *
 * Utilisé par :
 *   - `apps/api/src/features/integrations/integrations.module.ts`
 *     (V2 — câblage dans la factory `INTEGRATION_ADAPTERS`) :
 *     ```typescript
 *     @Module({
 *       imports: [
 *         ConfigModule,
 *         DatabaseModule,
 *         EmailGatewayModule,   // ← ce module
 *         FxRatesProviderModule,
 *         // … autres modules providers
 *       ],
 *       providers: [
 *         RouteExecutor,
 *         {
 *           provide: INTEGRATION_ADAPTERS,
 *           useFactory: (
 *             sendGrid: SendGridAdapter,
 *             resend: ResendAdapter,
 *             mailgun: MailgunAdapter,
 *             ecb: EcbAdapter,
 *             openExchange: OpenExchangeAdapter,
 *             beac: BeacAdapter,
 *           ): IntegrationAdapter[] => [
 *             sendGrid, resend, mailgun,
 *             ecb, openExchange, beac,
 *           ],
 *           inject: [
 *             SendGridAdapter, ResendAdapter, MailgunAdapter,
 *             EcbAdapter, OpenExchangeAdapter, BeacAdapter,
 *           ],
 *         },
 *       ],
 *       exports: [RouteExecutor],
 *     })
 *     export class IntegrationsModule {}
 *     ```
 *
 * Migrations d'origine :
 *   - `0015_integration_routing` (tables `integration_*` — lues par
 *     `RouteExecutor`, pas par les adaptateurs)
 *   - `0023_integration_addons` (souscriptions, plans — gate payant
 *     appliqué par `RouteExecutor` en user mode)
 *
 * Migrations futures (si ajout d'un provider email) :
 *   - `00XX_email_events` — table pour stocker les webhooks
 *     (idempotence `provider_event_id`, traités par le controller
 *     webhook)
 *   - Extension de `user_identity_providers_provider_check` si un
 *     jour un provider email devient un IdP (improbable — pas de
 *     scope `openid`)
 */

import { Module } from '@nestjs/common';
import {
  MailgunAdapter,
  ResendAdapter,
  SendGridAdapter,
} from './email-gateway.client.js';

/**
 * Module NestJS — enregistre et exporte les **3 adaptateurs email
 * transactionnel** pour injection dans `INTEGRATION_ADAPTERS`.
 *
 * **Providers exportés** :
 *   - `SendGridAdapter` — **actif V1** (POST `/v3/mail/send` +
 *     webhook ECDSA P-256). Pleinement fonctionnel.
 *   - `ResendAdapter` — **stub V2** (`collect()` retourne toujours
 *     `rejected/unsupported_provider`). Réservé pour la migration
 *     V2.
 *   - `MailgunAdapter` — **actif V1** (envoi avec HMAC-SHA256 pour les
 *     webhooks et prise en charge des pièces jointes).
 *
 * **Non exporté** : aucun service, repository, use-case ou controller.
 * Le contrôleur webhook est enregistré dans `IntegrationsModule`, au même
 * niveau que `INTEGRATION_ADAPTERS`, pour recevoir les adaptateurs de
 * vérification de signature.
 *
 * @example Câblage dans `IntegrationsModule`
 *   ```typescript
 *   @Module({
 *     imports: [EmailGatewayModule, FxRatesProviderModule, …],
 *     providers: [
 *       RouteExecutor,
 *       {
 *         provide: INTEGRATION_ADAPTERS,
 *         useFactory: (sendGrid, resend, mailgun, …) => [
 *           sendGrid, resend, mailgun, …
 *         ],
 *         inject: [SendGridAdapter, ResendAdapter, MailgunAdapter, …],
 *       },
 *     ],
 *   })
 *   export class IntegrationsModule {}
 *   ```
 *
 * @example Vérification qu'un adaptateur est bien enregistré (test E2E)
 *   ```typescript
 *   const adapters = moduleRef.get<IntegrationAdapter[]>(
 *     INTEGRATION_ADAPTERS,
 *   );
 *   const sendGrid = adapters.find((a) => a.providerCode === 'sendgrid');
 *   expect(sendGrid).toBeDefined();
 *   expect(sendGrid.capabilities).toContainEqual({
 *     code: 'messaging.email.send',
 *     mode: 'live',
 *   });
 *   ```
 */
@Module({
  /**
   * **3 adaptateurs** — les dépendances partagées (dont le service Vault)
   * sont injectées par NestJS; les stubs ne requièrent pas de configuration.
   *
   * ⚠️ **Ordre alphabétique** — `MailgunAdapter`, `ResendAdapter`,
   *    `SendGridAdapter`. L'ordre d'instanciation n'a AUCUN impact
   *    (aucun ne dépend d'un autre). Il est alphabétique pour la
   *    lisibilité du code, pas pour une contrainte runtime.
   *
   * ⚠️ **Aucune factory custom** — NestJS construit directement les
   *    providers et résout leurs dépendances communes.
   */
  providers: [SendGridAdapter, ResendAdapter, MailgunAdapter],

  /**
   * **Exports nus** — `IntegrationsModule` importe ce module et
   * accède aux classes pour les injecter dans sa factory
   * `INTEGRATION_ADAPTERS`. L'`exports` doit lister les 3 classes
   * **explicitement** (pas de wildcard en NestJS).
   *
   * ⚠️ **Sans `exports`, l'injection échoue** — NestJS lance
   *    `Nest can't resolve dependencies of the INTEGRATION_ADAPTERS
   *    factory` au boot. Le message d'erreur est explicite mais il
   *    est facile d'oublier un `exports` quand on ajoute un 4ᵉ
   *    adaptateur (V2 : `PostmarkAdapter`, `AmazonSESAdapter`, …).
   *    Règle : **tout `providers` doit avoir son pendant dans
   *    `exports`** pour un module de type « contributeur ».
   */
  exports: [SendGridAdapter, ResendAdapter, MailgunAdapter],
})
export class EmailGatewayModule {}

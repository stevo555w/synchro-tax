/**
 * Rôle : Module NestJS de la feature `integrations`. Assemble en un seul
 * endroit :
 *
 *   1. **RouteExecutor** (Phase 3.5 — cross-cutting) : exécuteur de routes
 *      d'intégration, fourni et exporté pour être injecté par les workers
 *      et les use-cases des features consommatrices (payments, tax,
 *      notifications, reference).
 *
 *   2. **Adaptateurs d'intégration** (Phase 3.8) : NotchPay, MTN MoMo,
 *      Orange Money, DGI AToM, SMS, email, WhatsApp, FX rates. Chacun
 *      est fourni ici puis agrégé dans le token `INTEGRATION_ADAPTERS`
 *      que `RouteExecutor` injecte (`@Optional()` → tableau vide par défaut).
 *
 *   3. **Providers CRUD** (Phase 3.6) : repositories + services + use-cases
 *      pour les 8 tables de la feature (integration_providers,
 *      integration_connections, integration_capability_types,
 *      integration_capabilities, integration_routes, integration_health,
 *      integration_inbound_events, integration_exchanges).
 *
 * Dépend de :
 *   - `apps/api/src/integrations/route-executor.ts` (RouteExecutor)
 *   - `apps/api/src/integrations/integration-adapter.ts` (INTEGRATION_ADAPTERS, IntegrationAdapter)
 *   - `apps/api/src/integrations/{slug}/{slug}.client.ts` (8 adaptateurs — Phase 3.8)
 *   - `apps/api/src/database/database.module.ts` (@Global — Pool + TenantContextRunner)
 *   - `apps/api/src/common/common.module.ts` (@Global — guards, interceptors, i18n)
 *
 * ⚠️ **Activation progressive** :
 *   - Phase 3.5 (actuelle) : RouteExecutor uniquement. Le module démarre
 *     sans erreur, sans adaptateur, sans CRUD. `RouteExecutor.execute()`
 *     retournera `outcome='failed'` tant qu'aucun adaptateur n'est fourni.
 *   - Phase 3.6 : décommenter les providers CRUD (repositories, services,
 *     use-cases) au fur et à mesure que leurs squelettes sont implémentés.
 *   - Phase 3.8 : décommenter chaque adaptateur un par un, en même temps
 *     que : (a) l'import en haut, (b) le provider dans `providers`,
 *     (c) l'ajout dans la factory `INTEGRATION_ADAPTERS`.
 *
 * ⚠️ Ne PAS importer `DatabaseModule` ni `CommonModule` : ils sont
 * `@Global()` et injectables partout. Seul `ConfigModule` est importé
 * explicitement car les adaptateurs liront des variables de configuration
 * (URLs, timeouts) via `ConfigService`.
 *
 * ⚠️ NodeNext : tous les imports relatifs portent l'extension `.js`.
 */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

// ════════════════════════════════════════════════════════════════════════════
// PHASE 3.5 — CROSS-CUTTING (toujours actif)
// ════════════════════════════════════════════════════════════════════════════
import { RouteExecutor } from '../../integrations/route-executor.js';

// ════════════════════════════════════════════════════════════════════════════
// PHASE 3.8 — TOKENS D'AGRÉGATION
// ════════════════════════════════════════════════════════════════════════════
import {
  INTEGRATION_ADAPTERS,
  type IntegrationAdapter,
} from '../../integrations/integration-adapter.js';

// ════════════════════════════════════════════════════════════════════════════
// PHASE 3.8 — IMPORTS DES ADAPTATEURS
// ════════════════════════════════════════════════════════════════════════════
// Décommenter la ligne correspondante au fur et à mesure que chaque
// adaptateur est implémenté. Le nom du fichier importé est
// `{slug}.client.ts` (le `.module.ts` du même dossier fournit les
// dépendances internes de l'adaptateur si nécessaire).
//
// import { NotchPayAdapter }          from '../../integrations/notchpay/notchpay.client.js';
// import { MtnMomoAdapter }           from '../../integrations/mtn-momo-cm/mtn-momo-cm.client.js';
// import { OrangeMoneyAdapter }       from '../../integrations/orange-money-webpay/orange-money-webpay.client.js';
// import { CmDgiAtomAdapter }         from '../../integrations/cm-dgi-atom/cm-dgi-atom.client.js';
// import { SmsGatewayAdapter }        from '../../integrations/sms-gateway/sms-gateway.client.js';
// import { EmailGatewayAdapter }      from '../../integrations/email-gateway/email-gateway.client.js';
// import { WhatsappGatewayAdapter }   from '../../integrations/whatsapp-gateway/whatsapp-gateway.client.js';

// ── MODULE FX (fournit les 3 adaptateurs) ────────────────────────────
import { FxRatesProviderModule } from '../../integrations/fx-rates-provider/fx-rates-provider.module.js';
import { EmailGatewayModule } from '../../integrations/email-gateway/email-gateway.module.js';
import { SmsGatewayModule } from '../../integrations/sms-gateway/sms-gateway.module.js';
import { EmailWebhookController } from '../../integrations/email-gateway/email-gateway.webhook.controller.js';

// ── ADAPTERS FX (pour le token + le type) ────────────────────────────
import {
  BeacAdapter,
  EcbAdapter,
  OpenExchangeAdapter,
} from '../../integrations/fx-rates-provider/fx-rates-provider.client.js';

// ── ADAPTERS EMAIL (pour le token + le type) ────────────────────────
import {
  MailgunAdapter,
  ResendAdapter,
  SendGridAdapter,
} from '../../integrations/email-gateway/email-gateway.client.js';

// ── ADAPTERS SMS  ──────────────────────────────────────────────
import {
  AfricasTalkingAdapter,
  OrangeSmsAdapter,
  TwilioAdapter,
} from '../../integrations/sms-gateway/sms-gateway.client.js';

// ── SEND EMAIL/SMS SERVICES (existants) ────────────────────────────
import { EmailGatewayService } from '../../integrations/email-gateway/email-gateway.service.js';
import { SmsGatewayService } from '../../integrations/sms-gateway/sms-gateway.service.js';

// ── FX SERVICE ───────────────────────────────────────────
import { FxRatesProviderService } from '../../integrations/fx-rates-provider/fx-rates-provider.service.js';

// ════════════════════════════════════════════════════════════════════════════
// PHASE 3.6 — IMPORTS CRUD (repositories, services, use-cases)
// ════════════════════════════════════════════════════════════════════════════
// Décommenter à mesure que les squelettes générés sont implémentés.
//
// ── Repositories + services (8 tables) ────────────────────────────────
// import { IntegrationProvidersRepository } from './integration-providers/integration-providers.repository.js';
// import { IntegrationProvidersService }    from './integration-providers/integration-providers.service.js';
// import { IntegrationConnectionsRepository } from './integration-connections/integration-connections.repository.js';
// import { IntegrationConnectionsService }    from './integration-connections/integration-connections.service.js';
// import { IntegrationCapabilityTypesRepository } from './integration-capability-types/integration-capability-types.repository.js';
// import { IntegrationCapabilityTypesService }    from './integration-capability-types/integration-capability-types.service.js';
// import { IntegrationCapabilitiesRepository } from './integration-capabilities/integration-capabilities.repository.js';
// import { IntegrationCapabilitiesService }    from './integration-capabilities/integration-capabilities.service.js';
// import { IntegrationRoutesRepository } from './integration-routes/integration-routes.repository.js';
// import { IntegrationRoutesService }    from './integration-routes/integration-routes.service.js';
// import { IntegrationHealthRepository } from './integration-health/integration-health.repository.js';
// import { IntegrationHealthService }    from './integration-health/integration-health.service.js';
// import { IntegrationInboundEventsRepository } from './integration-inbound-events/integration-inbound-events.repository.js';
// import { IntegrationInboundEventsService }    from './integration-inbound-events/integration-inbound-events.service.js';
// import { IntegrationExchangesRepository } from './integration-exchanges/integration-exchanges.repository.js';
// import { IntegrationExchangesService }    from './integration-exchanges/integration-exchanges.service.js';
//
// ── Controllers (8 tables) ────────────────────────────────────────────
// import { IntegrationProvidersController }       from './integration-providers/integration-providers.controller.js';
// import { IntegrationConnectionsController }     from './integration-connections/integration-connections.controller.js';
// import { IntegrationCapabilityTypesController } from './integration-capability-types/integration-capability-types.controller.js';
// import { IntegrationCapabilitiesController }    from './integration-capabilities/integration-capabilities.controller.js';
// import { IntegrationRoutesController }          from './integration-routes/integration-routes.controller.js';
// import { IntegrationHealthController }          from './integration-health/integration-health.controller.js';
// import { IntegrationInboundEventsController }   from './integration-inbound-events/integration-inbound-events.controller.js';
// import { IntegrationExchangesController }       from './integration-exchanges/integration-exchanges.controller.js';
//
// ── Use cases ─────────────────────────────────────────────────────────
// import { ConnectProviderUseCase }    from './use-cases/connect-provider.use-case.js';
// import { ResolveRouteUseCase }       from './use-cases/resolve-route.use-case.js';
// import { RecordResultUseCase }       from './use-cases/record-result.use-case.js';
// import { HandleInboundEventUseCase } from './use-cases/handle-inbound-event.use-case.js';

/**
 * Module NestJS de la feature `integrations`.
 *
 * **Activation progressive** : démarre avec `RouteExecutor` seul.
 * Les sections commentées ci-dessous s'activent au fur et à mesure que
 * les composants (adaptateurs, CRUD providers, controllers) sont prêts.
 *
 * **Exports** : `RouteExecutor` (injectable par les workers de la Phase 3.7
 * et les use-cases des features consommatrices).
 *
 * **Ordre de consommation** (qui injecte `RouteExecutor`) :
 *   - `PaymentsModule` → use-case `initiate-payment` (payment.collect),
 *     use-case `reconcile-pending` (payment.status)
 *   - `TaxModule` → use-case `submit-declaration` (tax.declaration.submit)
 *   - `ReferenceModule` → use-case `sync-exchange-rates` (fx.rates.fetch)
 *   - `NotificationsModule` → use-case `dispatch-notifications`
 *     (messaging.sms.send / email.send / whatsapp.send)
 *   - `WorkersModule` (Phase 3.7) → `payment-reconciler.worker`,
 *     `notification-dispatcher.worker`, `sync-exchange-rates.worker`
 */
@Module({
  imports: [
    // ══════════════════════════════════════════════════════════════════════
    // CONFIGURATION (les adaptateurs lisent leur config via ConfigService)
    // ══════════════════════════════════════════════════════════════════════
    ConfigModule,

    // ══════════════════════════════════════════════════════════════════════
    // PHASE 3.8 — Sous-modules d'adaptateurs (optionnel)
    // ══════════════════════════════════════════════════════════════════════
    // Si les `{slug}.module.ts` fournissent l'adaptateur + des dépendances
    // internes (HTTP client, secret resolver, etc.), importer le module ici
    // et RETIRER l'adaptateur correspondant de `providers` plus bas
    // (sinon double enregistrement → erreur Nest).
    //
    // Pattern A (recommandé pour démarrer) : providers directs ci-dessous.
    // Pattern B (si les modules apportent des deps) : imports ci-dessous.
    //
    // NotchPayModule,
    // MtnMomoModule,
    // OrangeMoneyWebpayModule,
    // CmDgiAtomModule,
    SmsGatewayModule,
    EmailGatewayModule,
    // WhatsappGatewayModule,
    FxRatesProviderModule,
  ],

  controllers: [
    /**
     * Le webhook doit vivre dans ce module : `INTEGRATION_ADAPTERS`
     * est fourni ici et sert à vérifier les signatures SendGrid/Mailgun.
     */
    EmailWebhookController,

    // ══════════════════════════════════════════════════════════════════════
    // PHASE 3.6 — Controllers CRUD (une fois implémentés)
    // ══════════════════════════════════════════════════════════════════════
    // ⚠️ Ne PAS décommenter tant que les services associés ne sont pas
    // implémentés (les squelettes générés throw `NotImplemented`).
    //
    // IntegrationProvidersController,
    // IntegrationConnectionsController,
    // IntegrationCapabilityTypesController,
    // IntegrationCapabilitiesController,
    // IntegrationRoutesController,
    // IntegrationHealthController,
    // IntegrationInboundEventsController,
    // IntegrationExchangesController,
  ],

  providers: [
    // ══════════════════════════════════════════════════════════════════════
    // PHASE 3.5 — CROSS-CUTTING (toujours actif)
    // ══════════════════════════════════════════════════════════════════════
    /**
     * Exécuteur de routes d'intégration.
     *
     * ⚠️ Toujours fourni, même sans adaptateur. Grâce à `@Optional()`
     * sur `INTEGRATION_ADAPTERS`, `RouteExecutor` accepte un tableau
     * vide et retournera `outcome='failed'` sur tout `execute()` tant
     * qu'aucun adaptateur n'est enregistré — comportement correct
     * pour la Phase 3.5.
     */
    RouteExecutor,

    // ══════════════════════════════════════════════════════════════════════
    // PHASE 3.6 — Repositories + services (décommenter quand implémentés)
    // ══════════════════════════════════════════════════════════════════════
    //
    // IntegrationProvidersRepository,
    // IntegrationProvidersService,
    // IntegrationConnectionsRepository,
    // IntegrationConnectionsService,
    // IntegrationCapabilityTypesRepository,
    // IntegrationCapabilityTypesService,
    // IntegrationCapabilitiesRepository,
    // IntegrationCapabilitiesService,
    // IntegrationRoutesRepository,
    // IntegrationRoutesService,
    // IntegrationHealthRepository,
    // IntegrationHealthService,
    // IntegrationInboundEventsRepository,
    // IntegrationInboundEventsService,
    // IntegrationExchangesRepository,
    // IntegrationExchangesService,

    // ══════════════════════════════════════════════════════════════════════
    // PHASE 3.6 — Use cases (décommenter quand implémentés)
    // ══════════════════════════════════════════════════════════════════════
    //
    // ConnectProviderUseCase,
    // ResolveRouteUseCase,
    // RecordResultUseCase,
    // HandleInboundEventUseCase,

    // ══════════════════════════════════════════════════════════════════════
    // PHASE 3.8 — Adaptateurs concrets (Pattern A — fournis directement)
    // ══════════════════════════════════════════════════════════════════════
    // ⚠️ Un par un, quand le `.client.ts` est implémenté :
    //   1. Décommenter l'import correspondant (top du fichier)
    //   2. Décommenter la ligne ci-dessous
    //   3. Ajouter l'adaptateur dans la factory INTEGRATION_ADAPTERS
    //
    // NotchPayAdapter,
    // MtnMomoAdapter,
    // OrangeMoneyAdapter,
    // CmDgiAtomAdapter,
    // SmsGatewayAdapter,
    // EmailGatewayAdapter,
    // WhatsappGatewayAdapter,

    // ══════════════════════════════════════════════════════════════════════
    // PHASE 3.8 — Agrégateur INTEGRATION_ADAPTERS
    // ══════════════════════════════════════════════════════════════════════
    /**
     * Agrège tous les adaptateurs disponibles dans un tableau injecté
     * dans `RouteExecutor.adapters`.
     *
     * ⚠️ **Ne décommenter QUE lorsque ≥ 1 adaptateur est fourni.**
     *    Sans adaptateur, ce bloc est inutile (RouteExecutor utilise
     *    son défaut `[]`).
     *
     * **Progression recommandée** :
     *
     * **Étape 1** — 1 adaptateur (NotchPay) :
     * ```typescript
     * {
     *   provide: INTEGRATION_ADAPTERS,
     *   useFactory: (notch: NotchPayAdapter): IntegrationAdapter[] => [notch],
     *   inject: [NotchPayAdapter],
     * },
     * ```
     *
     * **Étape 2** — 2 adaptateurs (NotchPay + MTN MoMo) :
     * ```typescript
     * {
     *   provide: INTEGRATION_ADAPTERS,
     *   useFactory: (
     *     notch: NotchPayAdapter,
     *     mtn: MtnMomoAdapter,
     *   ): IntegrationAdapter[] => [notch, mtn],
     *   inject: [NotchPayAdapter, MtnMomoAdapter],
     * },
     * ```
     *
     * **Étape finale** — les 8 adaptateurs :
     * ```typescript
     * {
     *   provide: INTEGRATION_ADAPTERS,
     *   useFactory: (
     *     notch: NotchPayAdapter,
     *     mtn: MtnMomoAdapter,
     *     orange: OrangeMoneyAdapter,
     *     dgi: CmDgiAtomAdapter,
     *     sms: SmsGatewayAdapter,
     *     email: EmailGatewayAdapter,
     *     whatsapp: WhatsappGatewayAdapter,
     *     fx: FxRatesProviderAdapter,
     *   ): IntegrationAdapter[] => [
     *     notch, mtn, orange, dgi, sms, email, whatsapp, fx,
     *   ],
     *   inject: [
     *     NotchPayAdapter,
     *     MtnMomoAdapter,
     *     OrangeMoneyAdapter,
     *     CmDgiAtomAdapter,
     *     SmsGatewayAdapter,
     *     EmailGatewayAdapter,
     *     WhatsappGatewayAdapter,
     *     FxRatesProviderAdapter,
     *   ],
     * },
     * ```
     */
    {
      provide: INTEGRATION_ADAPTERS,
      useFactory: (
        //     notch: NotchPayAdapter,
        //     mtn: MtnMomoAdapter,
        //     orange: OrangeMoneyAdapter,
        //     dgi: CmDgiAtomAdapter,
        //     sms: SmsGatewayAdapter,
        //     whatsapp: WhatsappGatewayAdapter,

        // FX
        ecb: EcbAdapter,
        oex: OpenExchangeAdapter,
        beac: BeacAdapter,
        // Email
        sendGrid: SendGridAdapter,
        resend: ResendAdapter,
        mailgun: MailgunAdapter,
        // SMS
        at: AfricasTalkingAdapter,
        twilio: TwilioAdapter,
        orangeSms: OrangeSmsAdapter,
      ): IntegrationAdapter[] => [
        //     notch,
        //     mtn,
        //     orange,
        //     dgi,
        //     sms,
        //     whatsapp,
        //     fx,
        ecb,
        oex,
        beac,
        sendGrid,
        resend,
        mailgun,
        at,
        twilio,
        orangeSms,
      ],
      inject: [
        //     NotchPayAdapter,
        //     MtnMomoAdapter,
        //     OrangeMoneyAdapter,
        //     CmDgiAtomAdapter,
        //     SmsGatewayAdapter,
        //     WhatsappGatewayAdapter,
        //     FxRatesProviderAdapter,
        EcbAdapter,
        OpenExchangeAdapter,
        BeacAdapter,
        SendGridAdapter,
        ResendAdapter,
        MailgunAdapter,
        AfricasTalkingAdapter,
        TwilioAdapter,
        OrangeSmsAdapter,
      ],
    },

    // ── Send services (NOUVEAU) ─────────────────────────────────
    // ⚠️ Dépendent de RouteExecutor (fourni ci-dessus) → pas de
    //    circular dependency. Les fichiers vivent dans
    //    integrations/email-gateway/ et integrations/sms-gateway/
    //    mais les providers sont enregistrés ICI (seul endroit où
    //    RouteExecutor est disponible).
    EmailGatewayService,
    SmsGatewayService,
    FxRatesProviderService,
  ],

  exports: [
    // ══════════════════════════════════════════════════════════════════════
    // EXPORTS (consommés par les workers Phase 3.7 et les features Phase 3.6)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * `RouteExecutor` est exporté pour que les modules consommateurs
     * puissent l'injecter via `constructor(private readonly executor: RouteExecutor)`.
     *
     * **Consommateurs** :
     * - **Phase 3.7 — Workers** (`WorkersModule` à créer) :
     *   `payment-reconciler.cron.ts`, `notification-dispatcher.cron.ts`,
     *   `sync-exchange-rates.cron.ts`.
     * - **Phase 3.6 — Features métier** :
     *   `PaymentsModule` (initiate-payment, reconcile-pending),
     *   `TaxModule` (submit-declaration, check-declaration-status),
     *   `ReferenceModule` (sync-exchange-rates),
     *   `NotificationsModule` (dispatch-notifications),
     *   `DeclarationsModule` (submit-declaration),
     *   `InvoicingModule` (send-invoice).
     *
     * **Pattern d'injection côté use-case** :
     * ```typescript
     * @Injectable()
     * export class InitiatePaymentUseCase {
     *   constructor(private readonly executor: RouteExecutor) {}
     *
     *   async execute(ctx: TenantContext, input: InitiatePaymentInput) {
     *     const result = await this.executor.execute({
     *       capability: 'payment.collect',
     *       organizationId: ctx.organizationId!,
     *       countryCode: 'CM',
     *       payload: { amount: input.amount, phone: input.phone },
     *     });
     *
     *     if (result.outcome === 'failed') {
     *       throw new BadRequestException('payment.provider_unavailable');
     *     }
     *     // ...
     *   }
     * }
     * ```
     */
    RouteExecutor,

    // ⚠️ Export SendEmailService + SendSmsService (NOUVEAU) —
    //    accessibles à tout module qui importe IntegrationsModule
    //    (AuthModule, NotificationsModule, BillingModule…)
    EmailGatewayService,
    SmsGatewayService,
    FxRatesProviderService,
  ],
})
export class IntegrationsModule {}

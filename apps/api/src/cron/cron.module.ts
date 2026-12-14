/**
 * Rôle : Module agrégateur de tous les **crons de la plateforme**.
 * Chaque cron est un `@Injectable()` avec une méthode décorée `@Cron`
 * (NestJS Schedule). Le module ne fait QUE l'enregistrement — aucune
 * logique métier ici (chaque cron délègue à un use-case ou, pour les
 * tâches admin triviales, à `TenantContextRunner`).
 *
 * ⚠️ **Prérequis `AppModule`** — `ScheduleModule.forRoot()` DOIT être
 *    importé dans `AppModule` (une seule fois pour toute l'app). Sans
 *    ça, les décorateurs `@Cron` sont inertes (aucun déclenchement).
 *    `CronModule` importe `ScheduleModule` (sans `forRoot`) uniquement
 *    pour obtenir le contexte DI si nécessaire.
 *
 * ⚠️ **Wiring progressif — dépendances par cron** :
 *
 *    | Cron | Dépendances | Statut |
 *    |---|---|---|
 *    | `SyncExchangeRatesCron` | `ReferenceModule` (use-case) | ✅ actif |
 *    | `ExpiryPurgerCron` | `TenantContextRunner` (global) | ✅ actif |
 *    | `AuditChainVerifierCron` | `TenantContextRunner` (global) | ✅ actif |
 *    | `OutboxPublisherCron` | `TenantContextRunner` + `IntegrationsModule` | ✅ actif |
 *    | `WebhookDeliveryCron` | `IntegrationsModule` | ✅ actif |
 *    | `PaymentReconcilerCron` | `PaymentsModule` ❌ | ⏸️ commenté |
 *    | `NotificationDispatcherCron` | `NotificationsModule` ❌ | ⏸️ commenté |
 *    | `ObligationGeneratorCron` | `TaxModule` | ✅ actif |
 *
 *    Les crons `⏸️` sont enregistrés **mais commentés** — les décommenter
 *    au fur et à mesure que leurs modules de dépendance sont activés
 *    dans `AppModule`. Sinon NestJS crashe au bootstrap avec
 *    `Nest can't resolve dependencies of ...`.
 *
 * ⚠️ **Vérification avant activation** — si `pnpm --filter api start`
 *    échoue avec `can't resolve dependencies`, identifier le cron
 *    fautif (message d'erreur explicite) et le commenter dans
 *    `providers` jusqu'à ce que son module soit prêt.
 *
 * ⚠️ **`ScheduleModule` (sans `.forRoot()`)** — importé ici par
 *    cohérence (les providers `@Cron` dépendent du contexte créé par
 *    `forRoot()` dans `AppModule`). Le retirer ne casse rien, mais le
 *    garder documente l'intention.
 *
 * ⚠️ **Ordre des providers** — sans impact sur le scheduling (chaque
 *    `@Cron` a son propre `name` unique). L'ordre alphabétique est
 *    utilisé pour la lisibilité.
 *
 * Dépend de :
 *   - `@nestjs/schedule` (`ScheduleModule`)
 *   - `../features/reference/reference.module.js` (SyncExchangeRatesUseCase)
 *   - `../features/integrations/integrations.module.js` (RouteExecutor
 *     pour les webhooks sortants)
 *   - 8 fichiers `.cron.ts` dans ce dossier
 *
 * Ressources DB touchées : **aucune directement** — chaque cron gère
 *   ses propres tables via ses use-cases / `TenantContextRunner`.
 *
 * Migrations d'origine : dépend de chaque cron (voir JSDoc des
 *   fichiers `.cron.ts`).
 */

import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { IntegrationsModule } from '../features/integrations/integrations.module.js';
import { ReferenceModule } from '../features/reference/reference.module.js';
import { TaxModule } from '../features/tax/tax.module.js';

// ════════════════════════════════════════════════════════════════════════════
// IMPORTS DES CRONS (tous les fichiers existent)
// ════════════════════════════════════════════════════════════════════════════
import { AuditChainVerifierCron } from './audit-chain-verifier.cron.js';
import { ExpiryPurgerCron } from './expiry-purger.cron.js';
import { ObligationGeneratorCron } from './obligation-generator.cron.js';
import { OutboxPublisherCron } from './outbox-publisher.cron.js';
import { SyncExchangeRatesCron } from './sync-exchange-rates.cron.js';
import { WebhookDeliveryCron } from './webhook-delivery.cron.js';

// ════════════════════════════════════════════════════════════════════════════
// IMPORTS CONDITIONNELS (activer au fur et à mesure)
// ════════════════════════════════════════════════════════════════════════════
// Décommenter quand le module de dépendance est ajouté à `AppModule`.
//
// import { PaymentsModule } from '../features/payments/payments.module.js';
// import { NotificationsModule } from '../features/notifications/notifications.module.js';

/**
 * Module agrégateur des crons.
 *
 * **Consommateurs** : `AppModule` (via `imports: [..., CronModule]`).
 *
 * **Prérequis absolu** : `ScheduleModule.forRoot()` dans `AppModule`
 * — sinon aucun `@Cron` ne se déclenche (silencieux, aucune erreur).
 */
@Module({
  imports: [
    ScheduleModule, // ⚠️ `forRoot()` est dans AppModule — pas ici

    // ══════════════════════════════════════════════════════════════════════
    // MODULES DE FEATURES (dépendances des crons actifs)
    // ══════════════════════════════════════════════════════════════════════
    ReferenceModule, // ← SyncExchangeRatesUseCase
    IntegrationsModule, // ← RouteExecutor + webhooks outbox
    TaxModule, // ← GenerateObligationsUseCase

    // ⏸️ À activer avec les crons correspondants :
    // PaymentsModule,
    // NotificationsModule,
  ],

  providers: [
    // ══════════════════════════════════════════════════════════════════════
    // CRONS ACTIFS (dépendances disponibles)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Sync FX quotidien (6h UTC). Dépend de `ReferenceModule`
     * (`SyncExchangeRatesUseCase`).
     */
    SyncExchangeRatesCron,

    /**
     * Purge des lignes expirées (sessions, tokens, tentatives de login
     * anciennes). `TenantContextRunner` (global) suffit.
     */
    ExpiryPurgerCron,

    /**
     * Vérification de l'intégrité de la chaîne d'audit (`audit_events`
     * hash chain). `TenantContextRunner` (global) suffit.
     */
    AuditChainVerifierCron,

    /**
     * Publication des événements outbox (vers webhooks / partenaires).
     * Dépend de `IntegrationsModule` (`RouteExecutor`).
     */
    OutboxPublisherCron,

    /**
     * Livraison des webhooks sortants (retry / backoff / dead-letter).
     * Dépend de `IntegrationsModule`.
     */
    WebhookDeliveryCron,

    // ══════════════════════════════════════════════════════════════════════
    // CRONS EN ATTENTE (décommenter avec leur module de dépendance)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Reconciliation des paiements en attente (polling providers).
     *
     * ⏸️ **Activation** : décommenter `PaymentsModule` dans `imports`
     *    ci-dessus, PUIS décommenter ce provider.
     *    Nécessite `ReconcilePendingPaymentsUseCase` (ou équivalent).
     */
    // PaymentReconcilerCron,

    /**
     * Dispatch des notifications (SMS, email, WhatsApp) depuis la queue.
     *
     * ⏸️ **Activation** : décommenter `NotificationsModule` dans
     *    `imports`, PUIS ce provider.
     *    Nécessite `DispatchNotificationsUseCase`.
     */
    // NotificationDispatcherCron,

    /**
     * Génération quotidienne des obligations fiscales périodiques. Le
     * provider est actif car `TaxModule` exporte le workflow dédié.
     */
    ObligationGeneratorCron,
  ],
})
export class CronModule {}

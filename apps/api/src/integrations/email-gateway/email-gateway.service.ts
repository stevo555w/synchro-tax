/**
 * Rôle : Service générique d'envoi d'email — wrapper complet autour
 * de `RouteExecutor.execute({ capability: 'messaging.email.send' })`.
 * Sélectionne automatiquement le provider (SendGrid / Resend /
 * Mailgun) selon `integration_routes.priority`, résout les templates
 * HTML (inline OU fichier avec cache + interpolation), exécute via
 * `collect()`, retourne une forme normalisée stable.
 *
 * **2 modes d'input** (mutuellement exclusifs, `html` prioritaire) :
 *
 *   1. **`html`** — HTML inline direct. Utile pour les templates
 *      courts construits dynamiquement (OTP, magic link). Interpolé
 *      avec `vars` si fourni.
 *
 *   2. **`templateCode`** — code de template résolu depuis
 *      `EMAIL_TEMPLATES_DIR` (défaut résolu depuis le module ou les assets
 *      copiés au build, indépendant du répertoire courant).
 *      Le code est le chemin relatif SANS extension :
 *        - `'auth/verify-code'` →
 *          `public/mail/auth/verify-code.html`
 *        - `'auth/password-reset-code'` →
 *          `public/mail/auth/password-reset-code.html`
 *        - `'notifications/welcome'` →
 *          `public/mail/notifications/welcome.html`
 *      Le contenu BRUT du fichier est mis en cache `Map<code,
 *      { content, loadedAt }>`. Interpolé avec `vars`.
 *
 * ⚠️ **Cache HTML** — le contenu BRUT (avant interpolation) est mis
 *    en cache `Map<templateCode, { content, loadedAt }>`. TTL
 *    configurable via `EMAIL_TEMPLATE_CACHE_TTL_MS` (défaut `0` =
 *    infini). En dev : `60000` (60 s) pour hot-reload sans
 *    redémarrer. En prod : `0` (les templates changent au
 *    déploiement). Invalidation manuelle via
 *    `clearCache(templateCode?)`.
 *
 * ⚠️ **Interpolation `{{vars}}`** — regex
 *    `/\{\{\s*([\w.]+)\s*\}\}/g`. Supporte la notation pointée
 *    (`{{user.firstName}}`). Clés manquantes → `''`. Objets →
 *    `JSON.stringify`. Aucune erreur sur clé absente.
 *
 * ⚠️ **Path traversal guard** — `templateCode` est FOURNI PAR LE
 *    DÉVELOPPEUR (code serveur trusted), mais on valide quand même
 *    qu'il ne contient pas `..` ni ne commence par `/` (défense en
 *    profondeur). Un code invalide →
 *    `rejected/invalid_template_code`.
 *
 * ⚠️ **Mode org vs mode système** :
 *      - **`organizationId: '<uuid>'`** → email org-scoped (facture,
 *        relance). `skipSubscriptionCheck` défaut `false` — l'org
 *        doit avoir une souscription active au provider.
 *      - **`organizationId: null` / absent** → email système (OTP,
 *        password-reset, welcome post-register). Le service force
 *        `skipSubscriptionCheck: true` et utilise
 *        `SYSTEM_ORGANIZATION_ID` (importé de `route-executor.ts`).
 *        La route plateforme (`integration_routes.organization_id IS
 *        NULL`) est utilisée.
 *
 * ⚠️ **Validation early** — `to`, `subject`, et au moins un de
 *    `html` / `templateCode` sont requis. Une validation échouée
 *    retourne `{ status: 'rejected', error: { code: 'invalid_input' } }`
 *    SANS appeler `RouteExecutor`. Évite un appel réseau inutile.
 *
 * ⚠️ **Retour structuré, pas d'exception** — le service ne throw
 *    JAMAIS (sauf bug interne). Il retourne toujours un
 *    `SendEmailResult` :
 *      - `status: 'sent'` → provider a accepté (`201` = confirmed,
 *        ou `queued` = pending) ;
 *      - `status: 'rejected'` → provider a REFUSÉ (`4xx`) ou
 *        validation early échouée ;
 *      - `status: 'failed'` → erreur réseau / 5xx / timeout / pas de
 *        route / `RouteExecutor` a throw.
 *    Le caller décide (log, retry, fallback SMS, exception
 *    user-facing).
 *
 * ⚠️ **`outcome` vs `status`** — `outcome` est le vocabulaire BRUT
 *    du `RouteExecutor` (`ExecuteOutcome` = `'confirmed' | 'pending'
 *    | 'failed' | 'fallback'`). `status` est la forme normalisée pour
 *    les callers (`'sent' | 'rejected' | 'failed'`). Mapping :
 *      - `confirmed` → `sent`
 *      - `pending`   → `sent` (provider a accepté, delivery report
 *        arrive plus tard par webhook)
 *      - `failed`    → `rejected` si le dernier attempt était
 *        `'rejected'` (4xx), sinon `failed`
 *      - `fallback`  → `failed` (tous les providers ont échoué)
 *
 * ⚠️ **`providerReference`** — ID retourné par le provider
 *    (`X-Message-Id` SendGrid, `id` Resend, `id` Mailgun). À
 *    PERSISTER par le caller (table métier, ex.
 *    `user_verification_challenges.provider_reference`) pour
 *    corrélation webhook + audit + idempotence. `undefined` si
 *    `status !== 'sent'`.
 *
 * ⚠️ **`skipSubscriptionCheck` explicite** — si `organizationId`
 *    est fourni, le défaut est `false`. Le caller PEUT forcer `true`
 *    (ex. email de service critique pour une org en retard de
 *    paiement). Si `organizationId` est `null`, le service force
 *    `true` — impossible de checker une souscription sans org.
 *
 * ⚠️ **`from` override** — chaque provider email a un `defaultFrom`
 *    dans `secret_reference` (ex. `no-reply@guc.cm`). Le caller peut
 *    override via `from`. Utile pour les emails signés par un humain
 *    (`Support GUC <support@guc.cm>`).
 *
 * ⚠️ **Pas de batch V1** — 1 appel `send()` = 1 email. SendGrid
 *    supporte le batch (`/v3/mail/send` avec
 *    `personalizations[]`), mais Resend et Mailgun non (ou
 *    différemment). Pour rester portable, on envoie 1 par 1. Un
 *    `sendBulk()` V2 pourrait paralléliser côté caller.
 *
 * ⚠️ **RSC-safe** — service serveur uniquement (NestJS). Aucun
 *    import client, aucun état React.
 *
 * Dépend de :
 *   - `@nestjs/common` (`Injectable`, `Logger`)
 *   - `node:fs/promises` (`readFile`)
 *   - `node:path` (`isAbsolute`, `resolve`)
 *   - `../route-executor.js` (`RouteExecutor`, `SYSTEM_ORGANIZATION_ID`,
 *     `mapExecuteResult`, `ExecuteOutcome`)
 *
 * Utilisé par (futur) :
 *   - `features/auth/use-cases/send-verification-email.use-case.ts`
 *   - `features/auth/use-cases/send-password-reset-email.use-case.ts`
 *   - `features/notifications/use-cases/*` (broadcast, relance)
 *   - `features/billing/use-cases/send-invoice-email.use-case.ts`
 *
 * Migrations d'origine : aucune (service pur, pas de DB directe).
 *
 * @example Template fichier (recommandé)
 *   ```typescript
 *   const result = await this.emailGatewayService.send({
 *     to: 'amina@example.cm',
 *     subject: 'Votre code GUC : {{code}}',
 *     templateCode: 'auth/verify-code',
 *     vars: { code: '482913', ttl: 10, appUrl: 'https://guc.cm' },
 *   });
 *   if (result.status !== 'sent') {
 *     this.logger.warn(`OTP email failed: ${result.error?.code}`);
 *   }
 *   ```
 *
 * @example HTML inline (OTP court)
 *   ```typescript
 *   await this.emailGatewayService.send({
 *     to: 'amina@example.cm',
 *     subject: 'Votre code GUC',
 *     html: '<p>Code : <b>{{code}}</b></p>',
 *     vars: { code: '482913' },
 *   });
 *   ```
 *
 * @example Email org-scoped (facture)
 *   ```typescript
 *   await this.emailGatewayService.send({
 *     to: 'client@example.cm',
 *     subject: 'Facture n° F-2026-0042',
 *     templateCode: 'billing/invoice',
 *     vars: { invoiceNumber: 'F-2026-0042', amount: '125 000 XAF' },
 *     organizationId: ctx.organizationIds[0],
 *     from: 'Facturation GUC <facturation@guc.cm>',
 *   });
 *   ```
 */

import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';

import type { AppConfiguration } from '../../config/configuration.js';
import {
  RouteExecutor,
  SYSTEM_ORGANIZATION_ID,
  mapExecuteResult,
  type ExecuteOutcome,
} from '../route-executor.js';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Capability exécutée via `RouteExecutor`. Définie dans
 * `integration_capability_types` (migration `0015_integration_routing`).
 */
const EMAIL_SEND_CAPABILITY = 'messaging.email.send';

/**
 * Répertoires candidats des templates email, couvrant un lancement
 * depuis la racine, `apps/api` et les assets compilés sous `dist`.
 *
 * ⚠️ **Override via `EMAIL_TEMPLATES_DIR`** — absolu ou relatif. En
 *    prod, pointer vers un volume monté si les templates sont séparés
 *    du code.
 */
const DEFAULT_TEMPLATES_DIRS = [
  resolve(process.cwd(), 'apps/api/public/mail'),
  resolve(process.cwd(), 'apps/api/dist/mail'),
  resolve(process.cwd(), 'public/mail'),
  resolve(process.cwd(), 'dist/mail'),
  resolve(process.cwd(), 'mail'),
];

// ══════════════════════════════════════════════════════════════════════════════
// TYPES PUBLICS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Input du `EmailGatewayService.send()`.
 */
export interface SendEmailInput {
  /**
   * Destinataire. Doit être un email valide (validation détaillée par
   * l'adaptateur — regex RFC 5322 simplifiée). Requis.
   */
  to: string;

  /**
   * Sujet de l'email. Requis. Peut contenir des variables `{{vars}}`
   * interpolées par le service.
   */
  subject: string;

  /**
   * HTML inline direct. Prioritaire sur `templateCode`. Peut contenir
   * des variables `{{vars}}` interpolées par le service.
   */
  html?: string;

  /**
   * Code de template résolu depuis `EMAIL_TEMPLATES_DIR`. Le code est
   * le chemin relatif SANS extension : `'auth/verify-code'`
   * → `<baseDir>/auth/verify-code.html`.
   *
   * ⚠️ **Ignoré si `html` fourni** — `html` prioritaire.
   */
  templateCode?: string;

  /**
   * Variables d'interpolation (`{{key}}`) pour `subject`, `html`, et
   * `templateCode` (contenu chargé). Notation pointée supportée
   * (`{{user.firstName}}`). Clés manquantes → `''`. Objets →
   * `JSON.stringify`.
   */
  vars?: Record<string, unknown>;

  /**
   * Corps texte brut (fallback). Recommandé pour les emails
   * transactionnels (clients sans HTML, screen readers, anti-spam).
   * Peut contenir des variables `{{vars}}` interpolées.
   */
  text?: string;

  /**
   * Override du `defaultFrom` du provider (ex.
   * `'Support GUC <support@guc.cm>'`). Si absent, le provider utilise
   * son `defaultFrom` (configuré dans `secret_reference`).
   */
  from?: string;

  /**
   * Adresse de réponse (`Reply-To`). Utile pour les emails
   * marketing/support où l'utilisateur répond à un humain.
   */
  replyTo?: string;

  /**
   * Org cible. `null` / absent → mode système (skip subscription
   * check, route plateforme). UUID → mode org-scoped (check
   * subscription, route org-spécifique en priorité).
   */
  organizationId?: string | null;

  /**
   * Force ou désactive le check de souscription. Défaut :
   *   - `organizationId: null` → forcé à `true` ;
   *   - `organizationId: '<uuid>'` → `false`.
   * Override possible pour les emails critiques (délivrance OTP) où
   * on ne veut PAS bloquer sur un impayé.
   */
  skipSubscriptionCheck?: boolean;
}

/**
 * Résultat normalisé du `EmailGatewayService.send()`.
 *
 * ⚠️ **Jamais d'exception** — le caller doit TOUJOURS traiter le
 *    résultat (vérifier `status !== 'sent'`).
 */
export interface SendEmailResult {
  /**
   * Statut normalisé :
   *   - `'sent'` — provider a accepté (`201` confirmed, ou `queued`
   *     pending) ;
   *   - `'rejected'` — provider a refusé (`4xx`) ou validation early
   *     échouée (template introuvable, input invalide) ;
   *   - `'failed'` — network / 5xx / timeout / pas de route /
   *     `RouteExecutor` a throw.
   */
  status: 'sent' | 'rejected' | 'failed';

  /**
   * ID de référence retourné par le provider (`X-Message-Id`
   * SendGrid, `id` Resend, `id` Mailgun). À PERSISTER par le caller
   * (`user_verification_challenges.provider_reference`, etc.).
   * `undefined` si `status !== 'sent'`.
   */
  providerReference?: string;

  /**
   * Code du provider qui a effectivement traité l'envoi (dernier de
   * la chaîne de fallback). `undefined` si aucune route n'a matché.
   */
  providerCode?: string;

  /**
   * Erreur détaillée si `status !== 'sent'`. `code` est un code
   * stable pour le caller (`'invalid_input' | 'invalid_template_code'
   * | 'template_not_found' | 'provider_rejected' | 'provider_error'
   * | 'all_providers_failed' | 'executor_threw'`).
   */
  error?: {
    code: string;
    message: string;
  };

  /**
   * Correlation ID pour le tracing (logs, audit). Généré par
   * `RouteExecutor` sur succès, ou localement (`crypto.randomUUID()`)
   * sur validation early.
   */
  correlationId: string;

  /**
   * Outcome brut du `RouteExecutor` (`'confirmed' | 'pending' |
   * 'failed' | 'fallback'`). Exposé pour debug — les callers
   * devraient utiliser `status` plutôt.
   *
   * ⚠️ **Type `ExecuteOutcome`** — PAS `'rejected'` (qui n'existe
   *    pas dans l'union de l'executor). Le `'rejected'` sémantique
   *    est porté par `status`, pas par `outcome`.
   */
  outcome: ExecuteOutcome;
}

/**
 * Entrée de cache interne.
 */
interface CacheEntry {
  /** Contenu brut du fichier (avant interpolation). */
  content: string;
  /** Timestamp de chargement (ms epoch). */
  loadedAt: number;
}

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class EmailGatewayService {
  /**
   * Logger NestJS scopé — préfixe automatique dans les logs
   * (`[EmailGatewayService]`).
   */
  private readonly logger = new Logger(EmailGatewayService.name);

  /** Drapeau global chargé depuis EMAIL_ENABLED. */
  private readonly emailEnabled: boolean;

  /**
   * Cache `templateCode → { content, loadedAt }` — contenu BRUT des
   * fichiers template (avant interpolation).
   */
  private readonly cache = new Map<string, CacheEntry>();

  /**
   * TTL du cache en ms. `0` = infini (pas d'expiration).
   *
   * ⚠️ **Source** — `process.env.EMAIL_TEMPLATE_CACHE_TTL_MS`.
   *    - Dev : `60000` (60 s) pour hot-reload sans redémarrer.
   *    - Prod : `0` (les templates changent au déploiement).
   */
  private readonly cacheTtlMs: number;

  /**
   * Répertoire absolu des templates email.
   *
   * ⚠️ **Source** — `process.env.EMAIL_TEMPLATES_DIR` si défini,
   *    sinon le répertoire source ou l'asset copié sous `dist/mail`.
   *    Résolu en absolu au constructeur (une seule fois).
   */
  private readonly templatesDir: string;

  constructor(
    private readonly routeExecutor: RouteExecutor,
    @Optional() config?: ConfigService<AppConfiguration, true>,
  ) {
    // Le ConfigService est présent dans l'application Nest. Le défaut `true`
    // ne concerne que les constructions directes utilisées hors conteneur DI.
    this.emailEnabled = config?.get('email.enabled', { infer: true }) ?? true;
    const envTtl = Number(process.env.EMAIL_TEMPLATE_CACHE_TTL_MS ?? '0');
    this.cacheTtlMs = Number.isFinite(envTtl) && envTtl >= 0 ? envTtl : 0;

    const configuredDir = process.env.EMAIL_TEMPLATES_DIR;
    if (configuredDir) {
      this.templatesDir = isAbsolute(configuredDir)
        ? configuredDir
        : resolve(process.cwd(), configuredDir);
    } else {
      this.templatesDir =
        DEFAULT_TEMPLATES_DIRS.find(existsSync) ?? DEFAULT_TEMPLATES_DIRS[0];
    }

    this.logger.log(
      `EmailGatewayService initialisé (templatesDir=${this.templatesDir}, ` +
        `cacheTtl=${this.cacheTtlMs}ms)`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // API PUBLIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Envoie un email via le provider configuré. Voir `SendEmailInput`
   * et `SendEmailResult` pour les contrats.
   *
   * @param input - Destinataire, sujet, corps (html OU templateCode),
   *        contexte org.
   * @returns `SendEmailResult` — ne throw jamais.
   */
  async send(input: SendEmailInput): Promise<SendEmailResult> {
    if (!this.emailEnabled) {
      return {
        status: 'rejected',
        error: {
          code: 'email_disabled',
          message: 'Transactional email delivery is disabled',
        },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }

    // ── 1. Validation early (évite un appel réseau inutile) ──────────
    const validation = this.validate(input);
    if (!validation.ok) {
      return {
        status: 'rejected',
        error: { code: 'invalid_input', message: validation.message },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }

    // ── 2. Résolution du corps (html inline OU fichier template) ─────
    const resolved = await this.resolveBody(input);
    if (!resolved.ok) {
      return {
        status: 'rejected',
        error: { code: resolved.code, message: resolved.message },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }

    // ── 3. Interpolation du subject + html + text ────────────────────
    const vars = input.vars ?? {};
    const subject = this.interpolate(input.subject, vars);
    const html = this.interpolate(resolved.html, vars);
    const text = input.text
      ? this.interpolate(input.text, vars)
      : htmlToPlainText(html);

    // ── 4. Résolution du contexte org ────────────────────────────────
    const isSystemMode = input.organizationId == null;
    const organizationId = isSystemMode
      ? SYSTEM_ORGANIZATION_ID
      : input.organizationId!;
    const skipSubscriptionCheck = isSystemMode
      ? true
      : (input.skipSubscriptionCheck ?? false);

    // ── 5. Construction du payload (champs optionnels omis si vides) ─
    const payload: Record<string, unknown> = {
      to: { email: input.to },
      subject,
      html,
    };
    if (text) payload.text = text;
    if (input.from) payload.from = parseEmailAddress(input.from);
    if (input.replyTo) payload.replyTo = parseEmailAddress(input.replyTo);

    // ── 6. Exécution via RouteExecutor ───────────────────────────────
    try {
      const execResult = await this.routeExecutor.execute({
        capability: EMAIL_SEND_CAPABILITY,
        organizationId,
        skipSubscriptionCheck,
        payload,
      });

      // ⚠️ `mapExecuteResult` normalise le résultat (extrait
      //    providerReference, providerCode, error, etc.) SANS
      //    transformer l'`outcome` brut. Le mapping en
      //    `'sent' | 'rejected' | 'failed'` est fait ci-dessous.
      const normalized = mapExecuteResult(execResult);

      // ── 7. Mapping outcome → status métier email ──────────────────
      let status: 'sent' | 'rejected' | 'failed';
      if (
        normalized.outcome === 'confirmed' ||
        normalized.outcome === 'pending'
      ) {
        status = 'sent';
      } else if (normalized.error?.code === 'provider_rejected') {
        status = 'rejected';
      } else {
        status = 'failed';
      }

      if (status === 'sent') {
        this.logger.log(
          `Email envoyé (to=${maskEmail(input.to)}, ` +
            `provider=${normalized.providerCode}, ` +
            `ref=${normalized.providerReference}, ` +
            `correlation=${normalized.correlationId})`,
        );
      } else {
        this.logger.warn(
          `Email non envoyé (to=${maskEmail(input.to)}, status=${status}, ` +
            `code=${normalized.error?.code}, ` +
            `correlation=${normalized.correlationId})`,
        );
      }

      return {
        status,
        providerReference: normalized.providerReference,
        providerCode: normalized.providerCode,
        error: normalized.error,
        correlationId: normalized.correlationId,
        outcome: normalized.outcome,
      };
    } catch (err) {
      // Bug interne (RouteExecutor ne devrait pas throw, mais on est
      // défensif). Ne PAS laisser remonter — le caller doit avoir un
      // résultat structuré pour décider.
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `EmailGatewayService: RouteExecutor a throw — ${message}`,
        err instanceof Error ? err.stack : undefined,
      );
      return {
        status: 'failed',
        error: { code: 'executor_threw', message },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }
  }

  /**
   * Vide le cache HTML.
   *
   * ⚠️ **Usage** — après avoir modifié un fichier template sur disque
   *    sans redémarrer l'app (dev ou endpoint admin hot-reload).
   *
   * @param templateCode - Si fourni, vide SEULEMENT cette entrée.
   *        Sinon, vide tout le cache.
   */
  clearCache(templateCode?: string): void {
    if (templateCode) {
      this.cache.delete(templateCode);
      this.logger.debug(`Cache invalide : ${templateCode}`);
    } else {
      this.cache.clear();
      this.logger.debug('Cache email templates vidé (global)');
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Résolution du corps
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Résout le corps HTML : soit `html` inline, soit `templateCode`
   * chargé depuis le disque (avec cache).
   *
   * @internal
   */
  private async resolveBody(
    input: SendEmailInput,
  ): Promise<
    { ok: true; html: string } | { ok: false; code: string; message: string }
  > {
    // Priorité 1 — html inline
    if (input.html) {
      return { ok: true, html: input.html };
    }

    // Priorité 2 — template code
    if (input.templateCode) {
      const codeError = this.validateTemplateCode(input.templateCode);
      if (codeError) {
        return {
          ok: false,
          code: 'invalid_template_code',
          message: codeError,
        };
      }

      try {
        const html = await this.loadTemplate(input.templateCode);
        return { ok: true, html };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          code: 'template_not_found',
          message: `Template "${input.templateCode}" introuvable : ${message}`,
        };
      }
    }

    // Ni l'un ni l'autre → devrait être bloqué par validate(), mais
    // défense en profondeur.
    return {
      ok: false,
      code: 'invalid_input',
      message: '`html` ou `templateCode` requis',
    };
  }

  /**
   * Charge un fichier template avec cache TTL.
   *
   * @internal
   */
  private async loadTemplate(templateCode: string): Promise<string> {
    const cached = this.cache.get(templateCode);

    // Cache hit (et pas expiré)
    if (
      cached &&
      (this.cacheTtlMs === 0 || Date.now() - cached.loadedAt < this.cacheTtlMs)
    ) {
      this.logger.debug(`Cache hit : ${templateCode}`);
      return cached.content;
    }

    // Cache miss ou expiré → lecture disque
    const filePath = resolve(this.templatesDir, `${templateCode}.html`);
    const content = await readFile(filePath, 'utf-8');
    this.cache.set(templateCode, { content, loadedAt: Date.now() });
    this.logger.debug(
      `Template chargé : ${templateCode} (${content.length} bytes, file=${filePath})`,
    );
    return content;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Validation & sécurité
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Valide l'input minimal (le reste est validé par l'adaptateur).
   *
   * @internal
   */
  private validate(
    input: SendEmailInput,
  ): { ok: true } | { ok: false; message: string } {
    if (!input.to || typeof input.to !== 'string') {
      return { ok: false, message: '`to` requis (string non vide)' };
    }
    if (!input.subject || typeof input.subject !== 'string') {
      return { ok: false, message: '`subject` requis (string non vide)' };
    }
    if (!input.html && !input.templateCode) {
      return {
        ok: false,
        message: '`html` ou `templateCode` requis',
      };
    }
    return { ok: true };
  }

  /**
   * Garde path traversal — rejette les codes qui contiennent `..` ou
   * commencent par `/`. Aucune autre validation (le charset est
   * fourni par le développeur, mais on bloque les évidences).
   *
   * @internal
   */
  private validateTemplateCode(templateCode: string): string | null {
    if (!templateCode || templateCode.length === 0) {
      return '`templateCode` vide';
    }
    if (templateCode.startsWith('/')) {
      return '`templateCode` ne peut pas commencer par `/`';
    }
    if (templateCode.includes('..')) {
      return '`templateCode` ne peut pas contenir `..` (path traversal)';
    }
    return null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Interpolation
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Interpole les `{{key}}` (notation pointée supportée).
   *
   * ⚠️ **Regex** — `/\{\{\s*([\w.]+)\s*\}\}/g`.
   *    - `{{firstName}}` → `vars.firstName`
   *    - `{{ user.firstName }}` → `vars.user.firstName` (espaces OK)
   *    - `{{unknown}}` → `''` (pas d'erreur)
   *
   * @internal
   */
  private interpolate(template: string, vars: Record<string, unknown>): string {
    return template.replace(
      /\{\{\s*([\w.]+)\s*\}\}/g,
      (_match, key: string) => {
        const value = this.resolvePath(vars, key);
        if (value === undefined || value === null) return '';
        if (typeof value === 'object') return JSON.stringify(value);
        return String(value);
      },
    );
  }

  /**
   * Résout un chemin pointé dans un objet (`user.firstName` →
   * `vars.user.firstName`).
   *
   * @internal
   */
  private resolvePath(obj: Record<string, unknown>, path: string): unknown {
    return path.split('.').reduce<unknown>((acc, part) => {
      if (acc && typeof acc === 'object') {
        return (acc as Record<string, unknown>)[part];
      }
      return undefined;
    }, obj);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Masque un email pour les logs — RGPD / PII.
 * `amina.kone@example.cm` → `am***@example.cm`.
 *
 * ⚠️ **Ne PAS logger l'email complet** — les logs sont souvent
 *    exportés vers Sentry / Datadog / CloudWatch qui indexent le
 *    contenu. Un email complet est une PII.
 *
 * @internal
 */
function maskEmail(email: string): string {
  const atIndex = email.indexOf('@');
  if (atIndex <= 1) return email; // email trop court, fallback brut
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex);
  const maskedLocal = `${local.slice(0, 2)}***`;
  return `${maskedLocal}${domain}`;
}

/**
 * Converts an email address with an optional display name to the provider
 * payload shape, for example `Support GUC <support@guc.cm>`.
 */
function parseEmailAddress(value: string): {
  email: string;
  name?: string;
} {
  const match = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(value);
  if (!match) return { email: value.trim() };

  const name = match[1]
    ?.trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  const email = match[2];
  if (!email) return { email: value.trim() };

  return {
    email: email.trim(),
    ...(name ? { name } : {}),
  };
}

/** Produit une version texte compacte pour les clients email sans HTML. */
function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&copy;/gi, '©')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const value = Number(code);
      return Number.isFinite(value) ? String.fromCodePoint(value) : '';
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

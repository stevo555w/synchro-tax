/**
 * Rôle : Service générique d'envoi de SMS — wrapper complet autour de
 * `RouteExecutor.execute({ capability: 'messaging.sms.send' })`.
 * Sélectionne automatiquement le provider (Africa's Talking / Twilio
 * / Orange SMS) selon `integration_routes.priority`, résout les
 * templates texte (inline OU fichier avec cache + interpolation),
 * exécute via `collect()`, retourne une forme normalisée stable.
 *
 * **2 modes d'input** (mutuellement exclusifs, `message` prioritaire) :
 *
 *   1. **`message`** — texte inline direct. Interpolé avec `vars` si
 *      fourni.
 *
 *   2. **`templateCode`** — code de template résolu depuis
 *      `SMS_TEMPLATES_DIR` (défaut `<cwd>/apps/api/public/sms/`). Le
 *      code est le chemin relatif SANS extension :
 *        - `'notifications/invoice-due'` →
 *          `public/sms/notifications/invoice-due.txt`
 *      Le contenu BRUT du fichier est mis en cache `Map<code,
 *      { content, loadedAt }>`. Interpolé avec `vars`.
 *
 * ⚠️ **Différences vs `EmailGatewayService`** :
 *      - **Payload** : `{ to, message, senderId? }` au lieu de
 *        `{ to, subject, html, text, from }` ;
 *      - **Longueur** : le SMS a une limite stricte (160 chars GSM-7,
 *        70 chars UCS-2). Le service N'INTERDIT PAS les messages
 *        longs (multi-part supporté par les 3 providers) mais logge
 *        un WARN quand `length > 160` (coût additionnel) ;
 *      - **Pas de `from`** : le `senderId` (nom court, alphanumérique
 *        ≤ 11 chars) est configuré par provider
 *        (`secret_reference`). Override ponctuel via `senderId` ;
 *      - **Pas de `text` fallback** : le SMS est déjà texte brut ;
 *      - **Delivery reports** : contrairement à email (webhook
 *        SendGrid), les SMS delivery reports arrivent par un webhook
 *        séparé (`sms-gateway.webhook.controller.ts`). Le
 *        `providerReference` retourné ici sert à MATCHER le webhook
 *        plus tard.
 *
 * ⚠️ **Cache texte** — le contenu BRUT du fichier (avant
 *    interpolation) est mis en cache `Map<templateCode, { content,
 *    loadedAt }>`. TTL configurable via `SMS_TEMPLATE_CACHE_TTL_MS`
 *    (défaut `0` = infini). Invalidation via
 *    `clearCache(templateCode?)`.
 *
 * ⚠️ **Interpolation `{{vars}}`** — identique à `EmailGatewayService`
 *    (notation pointée, clé manquante → `''`, objet →
 *    JSON.stringify).
 *
 * ⚠️ **Path traversal guard** — `templateCode` validé (pas de `..`,
 *    pas de `/` initial).
 *
 * ⚠️ **Mode org vs mode système** — identique à `EmailGatewayService` :
 *      - `organizationId: null` → `SYSTEM_ORGANIZATION_ID` (importé de
 *        `route-executor.ts`) + `skipSubscriptionCheck` forcé à
 *        `true` ;
 *      - `organizationId: '<uuid>'` → check subscription (défaut
 *        `false`).
 *
 * ⚠️ **Validation early** — `to` (E.164) et `message` (ou
 *    `templateCode`) requis. Validation early échouée retourne
 *    `{ status: 'rejected', error: { code: 'invalid_input' } }`.
 *
 * ⚠️ **Retour structuré, pas d'exception** — même contrat que
 *    `EmailGatewayService`.
 *
 * ⚠️ **`providerReference` SMS** — ID retourné par le provider
 *    (`messageId` AT, `sid` Twilio). À PERSISTER par le caller (ex.
 *    `user_verification_challenges.provider_reference`) pour matcher
 *    le webhook delivery plus tard.
 *
 * ⚠️ **Orange SMS** — stub V1 (`rejected/unsupported_provider`). Si
 *    c'est la seule route configurée, `send()` retournera
 *    `status: 'rejected'` avec `error.code: 'provider_rejected'`
 *    (mappé depuis `unsupported_provider` de l'adaptateur).
 *
 * ⚠️ **RSC-safe** — service serveur uniquement (NestJS).
 *
 * Dépend de :
 *   - `@nestjs/common` (`Injectable`, `Logger`)
 *   - `node:fs/promises` (`readFile`)
 *   - `node:path` (`isAbsolute`, `resolve`)
 *   - `../route-executor.js` (`RouteExecutor`, `SYSTEM_ORGANIZATION_ID`,
 *     `mapExecuteResult`, `ExecuteOutcome`)
 *
 * Utilisé par (futur) :
 *   - `features/auth/use-cases/send-verification-sms.use-case.ts`
 *   - `features/auth/use-cases/send-password-reset-sms.use-case.ts`
 *   - `features/notifications/use-cases/*`
 *
 * Migrations d'origine : aucune (service pur).
 *
 * @example Template fichier (pour les SMS qui ont besoin d'un fichier dédié)
 *   ```typescript
 *   const result = await this.smsGatewayService.send({
 *     to: '+237655000000',
 *     templateCode: 'notifications/invoice-due',
 *     vars: { invoiceNumber: 'F-2026-0042', dueDate: '05/06/2026' },
 *   });
 *   if (result.status !== 'sent') {
 *     this.logger.warn(`OTP SMS failed: ${result.error?.code}`);
 *     // Fallback : renvoyer par email, ou ask for retry
 *   }
 *   ```
 *
 * @example Message inline
 *   ```typescript
 *   await this.smsGatewayService.send({
 *     to: '+237655000000',
 *     message: 'Votre code GUC : {{code}}. Valable {{ttl}} min.',
 *     vars: { code: '482913', ttl: 10 },
 *   });
 *   ```
 *
 * @example SMS org-scoped (relance)
 *   ```typescript
 *   await this.smsGatewayService.send({
 *     to: '+237655000000',
 *     templateCode: 'notifications/invoice-due',
 *     vars: { invoiceNumber: 'F-2026-0042', dueDate: '05/06/2026' },
 *     organizationId: ctx.organizationIds[0],
 *     senderId: 'GUC',
 *   });
 *   ```
 */

import { Injectable, Logger } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';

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
 * Capability exécutée via `RouteExecutor`.
 */
const SMS_SEND_CAPABILITY = 'messaging.sms.send';

/**
 * Longueur approximative d'un segment GSM-7 single-part.
 *
 * ⚠️ **Approximation** — `String.length` JS compte les code units,
 *    pas les caractères GSM-7 réels (les émojis comptent 2 code
 *    units, certains caractères GSM-7 étendus aussi). Pour un calcul
 *    exact, il faudrait un `gsm-7-length` package. En pratique, ce
 *    seuil est un WARN, pas un rejet.
 */
const SMS_SINGLE_SEGMENT_LENGTH = 160;

/**
 * Répertoires candidats des templates SMS texte et de leurs assets compilés.
 *
 * ⚠️ **Override via `SMS_TEMPLATES_DIR`**.
 */
const DEFAULT_TEMPLATES_DIRS = [
  resolve(process.cwd(), 'apps/api/public/sms'),
  resolve(process.cwd(), 'apps/api/dist/sms'),
  resolve(process.cwd(), 'public/sms'),
  resolve(process.cwd(), 'dist/sms'),
  resolve(process.cwd(), 'sms'),
];

// ══════════════════════════════════════════════════════════════════════════════
// TYPES PUBLICS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Input du `SmsGatewayService.send()`.
 */
export interface SendSmsInput {
  /**
   * Destinataire E.164 (ex. `+237655000000`). Requis. Validation
   * détaillée par l'adaptateur (regex E.164, indicatif pays).
   */
  to: string;

  /**
   * Contenu du SMS inline. Prioritaire sur `templateCode`. Peut
   * contenir des variables `{{vars}}` interpolées par le service.
   *
   * ⚠️ **Longueur** — le service NE tronque PAS. Un message > 160
   *    chars est envoyé en multi-part (coût additionnel). WARN
   *    loggé, mais pas de rejet.
   */
  message?: string;

  /**
   * Code de template résolu depuis `SMS_TEMPLATES_DIR`. Le code est
   * le chemin relatif SANS extension (ex. `'notifications/invoice-due'`)
   * → `<baseDir>/notifications/invoice-due.txt`. Les SMS auth sont
   * localisés dans les catalogues i18n et n'utilisent pas ces fichiers.
   *
   * ⚠️ **Ignoré si `message` fourni** — `message` prioritaire.
   */
  templateCode?: string;

  /**
   * Variables d'interpolation (`{{key}}`) pour `message` ou le
   * contenu chargé. Notation pointée supportée. Clés manquantes →
   * `''`. Objets → `JSON.stringify`.
   */
  vars?: Record<string, unknown>;

  /**
   * Override du `defaultSenderId` du provider (ex. `'GUC'`,
   * `'MINFI'`). 3–11 caractères alphanumériques selon les règles du
   * provider. Si absent, le provider utilise son `defaultSenderId`
   * (configuré dans `secret_reference`).
   */
  senderId?: string;

  /**
   * Org cible. `null` / absent → mode système (skip subscription
   * check, route plateforme). UUID → mode org-scoped.
   */
  organizationId?: string | null;

  /**
   * Force ou désactive le check de souscription. Défaut :
   *   - `organizationId: null` → forcé à `true` ;
   *   - `organizationId: '<uuid>'` → `false`.
   * Override pour les OTP critiques (ne pas bloquer sur un impayé).
   */
  skipSubscriptionCheck?: boolean;
}

/**
 * Résultat normalisé du `SmsGatewayService.send()`.
 */
export interface SendSmsResult {
  /** Statut normalisé (`sent` / `rejected` / `failed`). */
  status: 'sent' | 'rejected' | 'failed';

  /**
   * ID de référence retourné par le provider (`messageId` AT, `sid`
   * Twilio). À PERSISTER pour matcher le webhook delivery.
   * `undefined` si `status !== 'sent'`.
   */
  providerReference?: string;

  /** Code du provider qui a effectivement traité l'envoi. */
  providerCode?: string;

  /** Erreur détaillée si `status !== 'sent'`. */
  error?: {
    code: string;
    message: string;
  };

  /** Correlation ID pour le tracing. */
  correlationId: string;

  /**
   * Outcome brut de `RouteExecutor` (`'confirmed' | 'pending' |
   * 'failed' | 'fallback'`). Exposé pour debug — les callers
   * devraient utiliser `status` plutôt.
   *
   * ⚠️ **Type `ExecuteOutcome`** — PAS `'rejected'` (qui n'existe
   *    pas dans l'union de l'executor).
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
export class SmsGatewayService {
  private readonly logger = new Logger(SmsGatewayService.name);

  /**
   * Cache `templateCode → { content, loadedAt }` — contenu BRUT des
   * fichiers template SMS.
   */
  private readonly cache = new Map<string, CacheEntry>();

  /**
   * TTL du cache en ms. `0` = infini.
   *
   * ⚠️ **Source** — `process.env.SMS_TEMPLATE_CACHE_TTL_MS`.
   */
  private readonly cacheTtlMs: number;

  /**
   * Répertoire absolu des templates SMS.
   *
   * ⚠️ **Source** — `process.env.SMS_TEMPLATES_DIR` si défini,
   *    sinon `apps/api/public/sms` ou son asset compilé `dist/sms`.
   */
  private readonly templatesDir: string;

  constructor(private readonly routeExecutor: RouteExecutor) {
    const envTtl = Number(process.env.SMS_TEMPLATE_CACHE_TTL_MS ?? '0');
    this.cacheTtlMs = Number.isFinite(envTtl) && envTtl >= 0 ? envTtl : 0;

    const configuredDir = process.env.SMS_TEMPLATES_DIR;
    if (configuredDir) {
      this.templatesDir = isAbsolute(configuredDir)
        ? configuredDir
        : resolve(process.cwd(), configuredDir);
    } else {
      this.templatesDir =
        DEFAULT_TEMPLATES_DIRS.find(existsSync) ?? DEFAULT_TEMPLATES_DIRS[0];
    }

    this.logger.log(
      `SmsGatewayService initialisé (templatesDir=${this.templatesDir}, ` +
        `cacheTtl=${this.cacheTtlMs}ms)`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // API PUBLIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Envoie un SMS via le provider configuré. Voir `SendSmsInput` et
   * `SendSmsResult` pour les contrats.
   *
   * @param input - Destinataire E.164, message (ou templateCode),
   *        contexte org.
   * @returns `SendSmsResult` — ne throw jamais.
   */
  async send(input: SendSmsInput): Promise<SendSmsResult> {
    // ── 1. Validation early ──────────────────────────────────────────
    const validation = this.validate(input);
    if (!validation.ok) {
      return {
        status: 'rejected',
        error: { code: 'invalid_input', message: validation.message },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }

    // ── 2. Résolution du message (inline OU fichier template) ────────
    const resolved = await this.resolveMessage(input);
    if (!resolved.ok) {
      return {
        status: 'rejected',
        error: { code: resolved.code, message: resolved.message },
        correlationId: crypto.randomUUID(),
        outcome: 'failed',
      };
    }

    // ── 3. Interpolation ─────────────────────────────────────────────
    const message = this.interpolate(resolved.message, input.vars ?? {});

    this.logger.debug(message);

    // ── 4. WARN multi-part (pas de rejet) ────────────────────────────
    if (message.length > SMS_SINGLE_SEGMENT_LENGTH) {
      this.logger.warn(
        `SMS > ${SMS_SINGLE_SEGMENT_LENGTH} chars (${message.length}) — ` +
          `multi-part, coût additionnel (to=${maskPhone(input.to)})`,
      );
    }

    // ── 5. Résolution du contexte org ────────────────────────────────
    const isSystemMode = input.organizationId == null;
    const organizationId = isSystemMode
      ? SYSTEM_ORGANIZATION_ID
      : input.organizationId!;
    const skipSubscriptionCheck = isSystemMode
      ? true
      : (input.skipSubscriptionCheck ?? false);

    // ── 6. Construction du payload ───────────────────────────────────
    const payload: Record<string, unknown> = {
      to: input.to,
      message,
    };
    if (input.senderId) payload.senderId = input.senderId;

    // ── 7. Exécution via RouteExecutor ───────────────────────────────
    try {
      const execResult = await this.routeExecutor.execute({
        capability: SMS_SEND_CAPABILITY,
        organizationId,
        skipSubscriptionCheck,
        payload,
      });

      // ⚠️ `mapExecuteResult` normalise le résultat (extrait
      //    providerReference, providerCode, error, etc.) SANS
      //    transformer l'`outcome` brut.
      const normalized = mapExecuteResult(execResult);

      // ── 8. Mapping outcome → status métier SMS ────────────────────
      //
      // ⚠️ Pour SMS, `'pending'` est TRÈS fréquent (AT `Submitted`,
      //    Twilio `queued`) — le delivery report arrive plus tard
      //    par webhook. On le traite comme `'sent'` (le message a
      //    été accepté par le provider).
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
          `SMS envoyé (to=${maskPhone(input.to)}, ` +
            `provider=${normalized.providerCode}, ` +
            `ref=${normalized.providerReference}, ` +
            `correlation=${normalized.correlationId})`,
        );
      } else {
        this.logger.warn(
          `SMS non envoyé (to=${maskPhone(input.to)}, status=${status}, ` +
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
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `SmsGatewayService: RouteExecutor a throw — ${message}`,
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
   * Vide le cache texte.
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
      this.logger.debug('Cache SMS templates vidé (global)');
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Résolution du message
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Résout le message : soit `message` inline, soit `templateCode`
   * chargé depuis le disque (avec cache).
   *
   * @internal
   */
  private async resolveMessage(
    input: SendSmsInput,
  ): Promise<
    { ok: true; message: string } | { ok: false; code: string; message: string }
  > {
    // Priorité 1 — message inline
    if (input.message) {
      return { ok: true, message: input.message };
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
        const message = await this.loadTemplate(input.templateCode);
        return { ok: true, message };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          code: 'template_not_found',
          message: `Template "${input.templateCode}" introuvable : ${msg}`,
        };
      }
    }

    return {
      ok: false,
      code: 'invalid_input',
      message: '`message` ou `templateCode` requis',
    };
  }

  /**
   * Charge un fichier template avec cache TTL.
   *
   * @internal
   */
  private async loadTemplate(templateCode: string): Promise<string> {
    const cached = this.cache.get(templateCode);

    if (
      cached &&
      (this.cacheTtlMs === 0 || Date.now() - cached.loadedAt < this.cacheTtlMs)
    ) {
      this.logger.debug(`Cache hit : ${templateCode}`);
      return cached.content;
    }

    const filePath = resolve(this.templatesDir, `${templateCode}.txt`);
    const content = await readFile(filePath, 'utf-8');
    this.cache.set(templateCode, { content, loadedAt: Date.now() });
    this.logger.debug(
      `Template SMS chargé : ${templateCode} (${content.length} bytes, file=${filePath})`,
    );
    return content;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Validation & sécurité
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Valide l'input minimal.
   *
   * @internal
   */
  private validate(
    input: SendSmsInput,
  ): { ok: true } | { ok: false; message: string } {
    if (!input.to || typeof input.to !== 'string') {
      return { ok: false, message: '`to` requis (string non vide)' };
    }
    if (!input.message && !input.templateCode) {
      return {
        ok: false,
        message: '`message` ou `templateCode` requis',
      };
    }
    return { ok: true };
  }

  /**
   * Garde path traversal — identique à `EmailGatewayService`.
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
   * Interpole les `{{key}}` — identique à `EmailGatewayService`.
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
   * Résout un chemin pointé — identique à `EmailGatewayService`.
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
 * Masque un numéro de téléphone pour les logs — RGPD / PII.
 * `+237655000000` → `+2376****0000`.
 *
 * ⚠️ **Ne PAS logger le numéro complet** — les logs sont souvent
 *    exportés vers Sentry / Datadog / CloudWatch qui indexent le
 *    contenu. Un numéro complet est une PII.
 *
 * @internal
 */
function maskPhone(phone: string): string {
  if (phone.length < 8) return phone;
  const head = phone.slice(0, 5);
  const tail = phone.slice(-4);
  return `${head}****${tail}`;
}

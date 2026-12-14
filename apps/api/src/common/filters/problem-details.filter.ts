/**
 * Rôle : Filtre global : convertit toute exception en problem+json RFC 9457
 * avec type/title/status/detail/instance/correlation_id. Ne JAMAIS exposer
 * le message PG brut, ni les stack traces en production.
 *
 * Dépend de :
 *   - apps/api/src/config/configuration.ts (namespace `observability`)
 *   - apps/api/src/common/i18n/i18n.service.ts (`errors.<slug>.title`,
 *     `errors.<code>.title`, `errors.<code>.detail`,
 *     `errors.validation.<code>.detail` dans `messages/*.json`)
 *   - apps/api/src/common/decorators/current-context.decorator.ts
 *     (type `RequestContext` pour lire `user.locale`)
 *
 * À respecter :
 *   - Type URI : https://guc.cm/errors/<slug> (stable, non traduit).
 *   - `code` : identifiant stable, non traduit (le frontend peut mapper).
 *   - `title` : traduit dans l'ordre code → slug → statut HTTP
 *     (fallback hardcodé du `ProblemDetail` fourni par l'exception).
 *   - `detail` : traduit dans l'ordre code → slug → statut HTTP
 *     **UNIQUEMENT si le `detail` courant est générique** (undefined,
 *     `DEFAULT_DETAILS`, ou texte HTTP anglais). Un message métier
 *     spécifique (ex. « Le code saisi est incorrect ») est **préservé** —
 *     c'est le use-case qui doit fournir un `code` traduisible pour
 *     que le filtre le remplace.
 *   - Field errors (`errors[]`) : chaque `message` est traduit via
 *     `errors.validation.<code>.detail` (fallback
 *     `errors.validation.invalid-field.detail`).
 *   - Stack en dev uniquement (`observability.nodeEnv !== 'production'`).
 *   - Enregistré via `APP_FILTER` (voir `CommonModule`).
 */

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

import type { AppConfiguration } from '../../config/configuration';
import {
  getOrInitContext,
  type RequestContext,
} from '../decorators/current-context.decorator';
import { I18nService } from '../i18n/i18n.service';
import { sanitizeDbMessage } from '../../database/tenant-context';

/**
 * Structure d'une réponse d'erreur RFC 9457 (problem+json).
 *
 * @see https://www.rfc-editor.org/rfc/rfc9457
 */
export interface ProblemDetail {
  /** URI qui identifie le type d'erreur (stable, non traduit). */
  type: string;
  /** Résumé court, traduit via `errors.<slug>.title`. */
  title: string;
  /** Code HTTP de la réponse. */
  status: number;
  /** Description longue, traduite si le détail est générique. */
  detail?: string;
  /** Chemin de la requête qui a échoué. */
  instance?: string;
  /** Code applicatif stable (ex. auth.invalid_credentials). Non traduit. */
  code?: string;
  /** Identifiant de corrélation pour relier aux logs serveur. */
  correlationId?: string;
  /** Erreurs par champ (validation Zod). */
  errors?: Array<{ path: string; code: string; message: string }>;
  /** Stack trace — jamais exposée en production. */
  stack?: string;
  /** ⚠️ Signale que le 401 vient d'un MFA manquant — pas d'identifiants invalides. */
  requiresMfa?: boolean;
  /** Délai en secondes avant de pouvoir réessayer une requête limitée. */
  retryAfterSeconds?: number;
  /**
   * Challenge token HMAC signé — présent UNIQUEMENT quand
   * `code === 'auth.mfa_required'`. À transmettre tel quel à
   * `POST /v1/auth/mfa/challenge` avec `{ totpCode }` OU
   * `{ recoveryCode }`. TTL 5 min.
   *
   * ⚠️ **Ne PAS logger ni stocker ce token** — il vaut un mot de passe
   *    temporaire (permet de valider un TOTP sans re-fournir le mot de
   *    passe pendant 5 min).
   */
  challengeToken?: string;
}

/**
 * Table de correspondance SQLSTATE → { status HTTP, titre par défaut,
 * slug de type }. Exportée pour être réutilisée par `pg-errors.ts`.
 *
 * ⚠️ Le `title` ici est un **fallback** si `errors.<slug>.title` n'existe
 * pas dans les catalogues i18n. Il est en français car c'est la locale
 * par défaut ; les autres locales passent par `I18nService`.
 */
export const SQLSTATE_TO_HTTP: Record<
  string,
  { status: number; title: string; slug: string }
> = {
  '23502': {
    status: 422,
    title: 'Champ obligatoire manquant',
    slug: 'not-null-violation',
  },
  '23503': {
    status: 422,
    title: 'Clé étrangère invalide',
    slug: 'foreign-key-violation',
  },
  '23505': {
    status: 409,
    title: 'Violation de contrainte unique',
    slug: 'unique-violation',
  },
  '23514': {
    status: 422,
    title: 'Contrainte de validation violée',
    slug: 'check-violation',
  },
  '23P01': {
    status: 409,
    title: 'Exclusion violée',
    slug: 'exclusion-violation',
  },
  '42501': {
    status: 403,
    title: 'Permission refusée',
    slug: 'insufficient-privilege',
  },
  '55000': {
    status: 409,
    title: "État de l'objet incompatible",
    slug: 'object-not-in-prerequisite-state',
  },
  P0001: {
    status: 422,
    title: 'Règle métier violée',
    slug: 'business-rule-violation',
  },
  '40001': {
    status: 409,
    title: 'Conflit de sérialisation',
    slug: 'serialization-failure',
  },
  '40P01': {
    status: 409,
    title: 'Interblocage détecté',
    slug: 'deadlock-detected',
  },
  '57014': {
    status: 408,
    title: 'Requête annulée (timeout)',
    slug: 'statement-timeout',
  },
};

/**
 * Slug par défaut dérivé du code HTTP — utilisé comme fallback
 * intermédiaire quand ni `code` ni `slug` (du `type`) ne fournit de
 * traduction. Évite de dupliquer la table dans `localizeProblem` et
 * `fromHttpResponse`.
 */
const ERROR_SLUG_BY_STATUS: Readonly<Record<number, string>> = {
  400: 'bad-request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  405: 'method-not-allowed',
  408: 'request-timeout',
  409: 'conflict',
  413: 'payload-too-large',
  415: 'unsupported-media-type',
  422: 'unprocessable-entity',
  429: 'too-many-requests',
  500: 'internal-error',
  503: 'service-unavailable',
};

/**
 * Détails par défaut utilisés quand un `ProblemDetail` est construit
 * sans message spécifique. Ces textes sont **traduits** via
 * `errors.<slug>.detail` (ou `errors.<code>.detail` si `code` fourni).
 *
 * ⚠️ La détection se fait par valeur exacte : un `detail` qui n'est
 *    pas dans ce set **N'EST PAS** remplacé par la traduction du statut
 *    — c'est la garantie qu'un message métier custom (ex. « Le code
 *    saisi est incorrect ou expiré. ») n'est jamais écrasé par un
 *    fallback générique.
 */
const DEFAULT_DETAILS: ReadonlySet<string> = new Set([
  'Voir les logs serveur pour le détail.',
  'Une erreur interne est survenue.',
  'Un ou plusieurs champs sont invalides.',
  'Le corps de la requête contient des champs invalides.',
  'Les paramètres de requête contiennent des champs invalides.',
  'Les paramètres de route contiennent des champs invalides.',
  'Fournissez au moins un email ou un téléphone.',
  'Veuillez patienter avant de réessayer.',
]);

/** Génère l'URL de type RFC 9457 pour un slug donné. */
export function problemType(slug: string): string {
  return `https://guc.cm/errors/${slug}`;
}

/** Construit un ProblemDetail minimal. */
export function createProblem(
  status: number,
  slug: string,
  title: string,
  detail?: string,
): ProblemDetail {
  const p: ProblemDetail = { type: problemType(slug), title, status };
  if (detail) p.detail = detail;
  return p;
}

/**
 * Filtre global d'exception — dernière ligne de défense.
 *
 * Ordre de traitement :
 *   1. HttpException → extrait status, message, extensions
 *   2. ZodError      → 400 avec erreurs par champ
 *   3. Error + code  → SQLSTATE mappé via SQLSTATE_TO_HTTP
 *   4. Autre Error   → 500 (message générique en production)
 *   5. Unknown       → 500
 *   6. Localisation  → `title`, `detail`, et `errors[].message` traduits
 *
 * ⚠️ Injecté via `APP_FILTER` dans `CommonModule` — jamais instancié
 * manuellement dans `main.ts`.
 */
@Injectable()
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);
  private readonly nodeEnv: 'development' | 'test' | 'production';
  private readonly defaultLocale: string;

  constructor(
    private readonly config: ConfigService<AppConfiguration, true>,
    private readonly i18n: I18nService,
  ) {
    this.nodeEnv = this.config.get('observability.nodeEnv', { infer: true });
    this.defaultLocale = this.i18n.getDefaultLocale();
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    // A disconnected client (for example after its upload timeout) leaves
    // Multer with `Request aborted`. There is no socket left to answer, and
    // logging it as an internal 500 obscures real server failures.
    if (req.aborted || res.destroyed) {
      return;
    }

    const correlationId = this.resolveCorrelationId(req);
    const instance = req.originalUrl || req.url;

    const problem = this.toProblem(exception, instance, correlationId);
    const locale = this.resolveLocale(req);
    this.localizeProblem(problem, locale);

    if (problem.status >= 500) {
      this.logger.error(
        `[${correlationId}] ${req.method} ${instance} → ${problem.status} (${problem.type}) [locale=${locale}]`,
        exception instanceof Error
          ? sanitizeDbMessage(exception.stack ?? '')
          : undefined,
      );
    } else if (problem.status >= 400) {
      this.logger.warn(
        `[${correlationId}] ${req.method} ${instance} → ${problem.status} (${problem.type}) [locale=${locale}]`,
      );
    }

    if (this.nodeEnv !== 'production' && exception instanceof Error) {
      problem.stack = exception.stack;
    }

    res.status(problem.status).type('application/problem+json').json(problem);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LOCALISATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Résout la locale de l'utilisateur.
   *
   * Priorité :
   *   1. `Accept-Language` — parsing complet avec q-values, validé contre
   *      `i18n.getSupportedLocales()`. Reflète la langue de la page
   *      courante (ce que le frontend envoie réellement).
   *   2. `request.context.user.locale` — préférence du compte, si l'en-tête
   *      ne matche aucune locale supportée.
   *   3. `defaultLocale` (`fr`) — fallback final.
   *
   * ⚠️ **Pourquoi Accept-Language d'abord** — le header est envoyé par
   *    le navigateur pour chaque requête ; il reflète la langue dans
   *    laquelle l'UI est RÉELLEMENT affichée. `user.locale` est la
   *    préférence stockée du compte, mais peut différer si l'utilisateur
   *    utilise un autre appareil/langue temporairement.
   *
   * ⚠️ Aucun appel DB — `context.user.locale` est déjà chargé par
   *    `SessionGuard`. Un filtre ne doit jamais déclencher de I/O.
   */
  private resolveLocale(req: Request): string {
    const accept = req.headers['accept-language'];
    if (typeof accept === 'string' && accept.length > 0) {
      const supported = this.i18n.getSupportedLocales();
      const preferred = accept
        .split(',')
        .map((entry, index) => {
          const [tag, quality = 'q=1'] = entry.trim().split(';');
          const q = quality.trim().startsWith('q=')
            ? Number(quality.trim().slice(2))
            : 1;
          return { tag: tag.trim(), q, index };
        })
        .filter(({ tag, q }) => tag.length > 0 && q > 0 && q <= 1)
        .sort((a, b) => b.q - a.q || a.index - b.index)
        .map(({ tag }) => tag.split('-')[0]?.toLowerCase())
        .find((locale) => supported.some((s) => s === locale));
      if (preferred) return preferred;
    }

    const context = (req as Request & { context?: RequestContext }).context;
    const userLocale = context?.user?.locale;
    const supportedUserLocale = this.i18n
      .getSupportedLocales()
      .find((locale) => locale === userLocale);
    if (supportedUserLocale) return supportedUserLocale;

    return this.defaultLocale;
  }

  /**
   * Localise `title`, `detail`, et chaque `errors[].message`.
   *
   * **Title** — ordre : `code` → `slug` → statut HTTP → fallback hardcodé.
   *   Ex. : `code: 'auth.email_taken'` → `errors.auth.email_taken.title`
   *   si présent, sinon `errors.unique-violation.title` (slug), sinon
   *   `errors.conflict.title` (status), sinon le title de l'exception.
   *
   * **Detail** — n'est remplacé QUE si le détail courant est générique
   * (undefined, `DEFAULT_DETAILS`, ou texte HTTP anglais). Un message
   * métier custom (« Le code saisi est incorrect ») est préservé —
   * l'override silencieux était un bug dans la version partenaire.
   *   Ordre de remplacement : `code` → `slug` → statut HTTP.
   *
   * **Field errors** — chaque `message` est traduit via
   * `errors.validation.<code>.detail`, fallback
   * `errors.validation.invalid-field.detail`.
   */
  private localizeProblem(problem: ProblemDetail, locale: string): void {
    const slug = this.slugFromType(problem.type);
    const statusSlug = ERROR_SLUG_BY_STATUS[problem.status] ?? 'unknown-error';
    const codeKey =
      problem.code && /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(problem.code)
        ? `errors.${problem.code}`
        : null;

    // ── Title — ordre code → slug → statut → fallback ─────────────────
    const codeTitle = codeKey
      ? this.i18n.translateOrNull(`${codeKey}.title`, locale)
      : null;
    const slugTitle = slug
      ? this.i18n.translateOrNull(`errors.${slug}.title`, locale)
      : null;
    const statusTitle = this.i18n.translateOrNull(
      `errors.${statusSlug}.title`,
      locale,
    );
    problem.title = codeTitle ?? slugTitle ?? statusTitle ?? problem.title;

    // ── Detail — override UNIQUEMENT si courant est générique ─────────
    const isGenericDetail =
      problem.detail === undefined ||
      DEFAULT_DETAILS.has(problem.detail) ||
      problem.detail === HttpStatus[problem.status];

    if (isGenericDetail) {
      const codeDetail = codeKey
        ? this.i18n.translateOrNull(`${codeKey}.detail`, locale)
        : null;
      const slugDetail = slug
        ? this.i18n.translateOrNull(`errors.${slug}.detail`, locale)
        : null;
      const statusDetail = this.i18n.translateOrNull(
        `errors.${statusSlug}.detail`,
        locale,
      );
      problem.detail =
        codeDetail ?? slugDetail ?? statusDetail ?? problem.detail;
    }

    // ── Field errors — traduction individuelle ────────────────────────
    for (const fieldError of problem.errors ?? []) {
      const localizedMessage =
        this.i18n.translateOrNull(
          `errors.validation.${fieldError.code}.detail`,
          locale,
        ) ??
        this.i18n.translateOrNull(
          'errors.validation.invalid-field.detail',
          locale,
        );
      if (localizedMessage !== null) {
        fieldError.message = localizedMessage;
      }
    }
  }

  /**
   * Extrait le slug depuis l'URI de type RFC 9457.
   *
   * @example
   * slugFromType('https://guc.cm/errors/unique-violation') // => 'unique-violation'
   * slugFromType('about:blank')                             // => null
   */
  private slugFromType(type: string): string | null {
    const prefix = 'https://guc.cm/errors/';
    if (!type.startsWith(prefix)) return null;
    const slug = type.slice(prefix.length);
    return slug.length > 0 ? slug : null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CONSTRUCTION DU PROBLEMDETAIL
  // ══════════════════════════════════════════════════════════════════════════

  /** Réutilise l'identifiant validé et partagé avec les logs et l'audit. */
  private resolveCorrelationId(req: Request): string {
    return getOrInitContext(req).correlationId;
  }

  /** Convertit une exception inconnue en ProblemDetail (textes FR par défaut). */
  private toProblem(
    exception: unknown,
    instance: string,
    correlationId: string,
  ): ProblemDetail {
    // 1. HttpException Nest
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const problem =
        typeof response === 'object' && response !== null && 'type' in response
          ? (response as ProblemDetail)
          : this.fromHttpResponse(status, response);
      problem.status = status;
      problem.instance = instance;
      problem.correlationId = correlationId;
      return problem;
    }

    // 2. ZodError (validation)
    if (this.isZodError(exception)) {
      const errors = exception.issues.map((i) => ({
        path: i.path.join('.'),
        code: i.code,
        message: i.message,
      }));
      const problem = createProblem(
        HttpStatus.BAD_REQUEST,
        'validation-failed',
        'Requête invalide',
        'Un ou plusieurs champs sont invalides.',
      );
      problem.errors = errors;
      problem.instance = instance;
      problem.correlationId = correlationId;
      return problem;
    }

    // 3. Erreur PostgreSQL (SQLSTATE)
    if (this.isPgError(exception)) {
      const mapping = SQLSTATE_TO_HTTP[exception.code];
      const problem = mapping
        ? createProblem(
            mapping.status,
            mapping.slug,
            mapping.title,
            'Voir les logs serveur pour le détail.',
          )
        : createProblem(
            HttpStatus.INTERNAL_SERVER_ERROR,
            'database-error',
            'Erreur base de données',
            'Une erreur interne est survenue.',
          );
      problem.code = exception.code;
      problem.instance = instance;
      problem.correlationId = correlationId;
      return problem;
    }

    // 3bis. Erreurs réseau pg (connect timeout, DNS, refus…) — pas de SQLSTATE
    if (this.isNetworkError(exception)) {
      const problem = createProblem(
        HttpStatus.SERVICE_UNAVAILABLE, // 503, pas 500
        'service-unavailable',
        'Service indisponible',
      );
      problem.code = 'db.unavailable';
      problem.instance = instance;
      problem.correlationId = correlationId;
      return problem;
    }

    // 4. Error générique
    if (exception instanceof Error) {
      const problem = createProblem(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'internal-error',
        'Erreur interne',
        this.nodeEnv === 'production'
          ? 'Une erreur interne est survenue.'
          : sanitizeDbMessage(exception.message), // ← ajouter sanitize
      );
      problem.instance = instance;
      problem.correlationId = correlationId;
      return problem;
    }

    // 5. Inconnu
    const problem = createProblem(
      HttpStatus.INTERNAL_SERVER_ERROR,
      'unknown-error',
      'Erreur inconnue',
      'Une erreur interne est survenue.',
    );
    problem.instance = instance;
    problem.correlationId = correlationId;
    return problem;
  }

  /** Convertit une réponse HttpException (string ou objet) en ProblemDetail. */
  private fromHttpResponse(
    status: number,
    response: string | object,
  ): ProblemDetail {
    const slug = ERROR_SLUG_BY_STATUS[status] ?? 'error';
    const title = HttpStatus[status] ?? 'Error';

    let detail: string | undefined;
    if (typeof response === 'string') {
      detail = response;
    } else if (
      response &&
      typeof response === 'object' &&
      'message' in response
    ) {
      const msg = (response as { message: unknown }).message;
      detail = Array.isArray(msg) ? msg.join(', ') : String(msg);
    }

    return createProblem(status, slug, title, detail);
  }

  /** Guard : détecte une ZodError sans importer Zod (découplage). */
  private isZodError(e: unknown): e is {
    name: 'ZodError';
    issues: Array<{ path: (string | number)[]; code: string; message: string }>;
  } {
    return (
      typeof e === 'object' &&
      e !== null &&
      (e as { name?: string }).name === 'ZodError' &&
      Array.isArray((e as { issues?: unknown[] }).issues)
    );
  }

  /** Guard : détecte une DatabaseError pg. */
  private isPgError(e: unknown): e is { code: string; message: string } {
    return (
      typeof e === 'object' &&
      e !== null &&
      typeof (e as { code?: unknown }).code === 'string' &&
      /^[0-9A-Z]{5}$/.test((e as { code: string }).code)
    );
  }

  private static readonly NETWORK_CODES = new Set([
    'ENOTFOUND',
    'EAI_AGAIN',
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EPIPE',
    '28P01',
    '3D000',
    '57P03', // auth/db indispo — aussi pertinents
  ]);

  private isNetworkError(e: unknown): e is { code: string; message: string } {
    return (
      typeof e === 'object' &&
      e !== null &&
      typeof (e as { code?: unknown }).code === 'string' &&
      ProblemDetailsFilter.NETWORK_CODES.has((e as { code: string }).code)
    );
  }
}

/**
 * Rôle : Décorateur de paramètre : injecte { userId, organizationIds,
 * permissions } construit par les guards. Évite de relire le cookie et
 * de requêter la base dans chaque handler.
 *
 * Dépend de :
 *   - apps/api/src/database/tenant-context.ts (TenantContext)
 *
 * À respecter :
 *   - `request.context` DOIT avoir été initialisé par au moins
 *     `SessionGuard` ; sinon 500 (guard manquant = bug de configuration).
 *   - L'ordre des guards garantit l'enrichissement progressif :
 *       1. SessionGuard      → userId, user, sessionId, correlationId
 *       2. OrganizationGuard → organizationId, organizationIds, membershipId
 *       3. PermissionsGuard  → permissions
 *   - Les guards mutent `request.context` via `getOrInitContext(request)`.
 *   - Les handlers lisent uniquement — ne JAMAIS muter `permissions`
 *     (le `Set` est mutable pour les guards, read-only par convention
 *     pour les consommateurs).
 *   - Le contexte est compatible structurellement avec `TenantContext`
 *     (userId + organizationIds), donc directement consommable par
 *     `withTenantContext(ctx, fn)`.
 */

import {
  createParamDecorator,
  ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request } from 'express';

import type { TenantContext } from '../../database/tenant-context';

/**
 * Utilisateur authentifié attaché au contexte par `SessionGuard`.
 *
 * Ne contient que les colonnes non sensibles de `users` — jamais
 * `password_hash`, jamais les secrets MFA. Les permissions sont
 * portées séparément dans `RequestContext.permissions`.
 */
export interface AuthenticatedUser {
  /** UUID de la ligne `users.id`. */
  readonly id: string;
  /** Courriel normalisé (minuscules), ou null si non renseigné. */
  readonly email: string | null;
  /** Téléphone au format E.164, ou null si non renseigné. */
  readonly phoneE164: string | null;
  /** Nom complet affiché. */
  readonly fullName: string;
  /** Locale préférée de l'utilisateur (ex. `fr`, `en`). */
  readonly locale: string;
  /**
   * Statut du compte. `active` = utilisable. `locked` = verrouillé après
   * échecs. `disabled` = désactivé par un administrateur.
   */
  readonly status: 'active' | 'locked' | 'disabled';

  /**
   * URL HTTPS de l'avatar de l'utilisateur (`users.avatar_url`).
   *
   * `null` quand l'utilisateur n'a pas téléversé d'avatar — le frontend
   * affiche les initiales à la place (jamais un placeholder distant, pour
   * éviter les requêtes vers des tiers).
   */
  readonly avatarUrl: string | null;
}

/**
 * Contexte de requête unifié, construit par les guards.
 *
 * Compatible structurellement avec `TenantContext` (les champs `userId`
 * et `organizationIds` sont identiques), donc directement passable à
 * `withTenantContext(ctx, fn)` dans un use-case.
 *
 * Champs mutables pour permettre l'enrichissement progressif par les
 * guards ; les consommateurs (services, controllers) les lisent sans les
 * modifier.
 */
export interface RequestContext extends TenantContext {
  /**
   * UUID de l'organisation active portée par la session, ou de l'organisation
   * cible vérifiée par `OrganizationGuard` lorsqu'une route accepte un segment
   * `:organizationId`. Les routes organisationnelles sans identifiant dans
   * l'URL utilisent la valeur de session. `null` sur les routes user-scoped
   * (`/v1/me/*`) et les routes publiques sans tenant.
   */
  organizationId: string | null;

  /**
   * Permissions effectives de l'utilisateur sur l'organisation courante.
   * Calculées depuis `v_user_effective_permissions` par
   * `PermissionsGuard`, en tenant compte des `access_grants` actifs et
   * non expirés.
   */
  permissions: Set<string>;

  /**
   * Utilisateur complet chargé par `SessionGuard`, ou `null` pour les
   * routes anonymes (login, register, password-reset).
   */
  user: AuthenticatedUser | null;

  /**
   * UUID de la session courante (`user_sessions.id`). Utilisé par les
   * endpoints de révocation et par l'audit pour relier une action à une
   * session précise.
   */
  sessionId: string | null;

  /**
   * UUID de l'appartenance courante (`organization_memberships.id`).
   * Nécessaire aux use-cases qui manipulent `access_grants`.
   */
  membershipId: string | null;

  /**
   * Identifiant de corrélation de la requête. Propagé depuis l'en-tête
   * `X-Correlation-Id` s'il s'agit d'un UUID canonique, sinon généré
   * (uuid v7). Utilisé par `AuditInterceptor` et les logs structurés.
   */
  correlationId: string;

  /**
   * Code de la politique de rate-limit (`api_rate_limit_policies.code`)
   * associée à l'installation d'application. `null` pour les routes user
   * et les installations sans policy.
   *
   * Posé par `AppTokenGuard`, lu par `RateLimitInterceptor`.
   */
  rateLimitPolicy: string | null;
}

/**
 * Clé utilisée pour attacher le contexte à l'objet `Request` Express.
 * Une `Symbol` évite les collisions avec d'autres middlewares.
 */
const CONTEXT_KEY = Symbol('guc:request-context');

/**
 * Type interne : `Request` augmentée du contexte GUC.
 * On utilise une `Symbol` pour que la propriété ne soit pas sérialisable
 * accidentellement (pas de fuite dans les logs Express par défaut).
 */
type RequestWithContext = Request & {
  [CONTEXT_KEY]?: RequestContext;
};

/**
 * Génère un UUID v7 (RFC 9562) — trié par temps, compatible OpenTelemetry.
 *
 * Format :
 *   - 48 bits : timestamp Unix ms
 *   - 4 bits  : version (7)
 *   - 12 bits : aléatoire
 *   - 2 bits  : variant (10)
 *   - 62 bits : aléatoire
 *
 * ⚠️ L'ordre temporel garantit qu'un tri lexicographique = tri chronologique,
 * ce qui rend les IDs de corrélation lisibles dans les logs et compatibles
 * avec les systèmes de tracing (Jaeger, Tempo, OTLP).
 */
export function uuidv7(): string {
  const bytes = randomBytes(16);
  let timestamp = BigInt(Date.now());
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = Number(timestamp & 0xffn);
    timestamp >>= 8n;
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Extrait l'identifiant de corrélation depuis les en-têtes de la requête,
 * ou en génère un nouveau si absent.
 *
 * Le header accepté est `X-Correlation-Id` (insensible à la casse).
 * Une valeur qui n'est pas un UUID canonique est ignorée.
 *
 * @param request Requête Express
 * @returns Identifiant de corrélation non vide
 */
export function resolveCorrelationId(request: Request): string {
  const raw = request.headers['x-correlation-id'];
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (
    typeof candidate === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      candidate.trim(),
    )
  ) {
    return candidate.trim();
  }
  return uuidv7();
}

/**
 * Initialise ou récupère le `RequestContext` attaché à la requête.
 *
 * ⚠️ Appelée par les guards uniquement. Les handlers utilisent le
 * décorateur `@CurrentContext()`.
 *
 * Le premier guard qui appelle `getOrInitContext` crée le contexte avec
 * des valeurs neutres ; les guards suivants enrichissent les champs au
 * fur et à mesure.
 *
 * @param request Requête Express (mutée en place)
 * @returns Le contexte, garanti non null
 */
export function getOrInitContext(request: Request): RequestContext {
  const req = request as RequestWithContext;
  if (!req[CONTEXT_KEY]) {
    req[CONTEXT_KEY] = {
      userId: null,
      organizationIds: [],
      taxCountryCode: null,
      organizationId: null,
      permissions: new Set<string>(),
      user: null,
      sessionId: null,
      membershipId: null,
      correlationId: resolveCorrelationId(request),
      rateLimitPolicy: null,
    };
  }
  return req[CONTEXT_KEY]!;
}

/**
 * Décorateur de paramètre injectant le `RequestContext` courant (ou l'un
 * de ses champs si `data` est fourni).
 *
 * ⚠️ Un guard (au minimum `SessionGuard`) DOIT avoir initialisé le
 * contexte. Si `request.context` est absent, c'est une erreur de
 * configuration (route sans guard) → 500 explicite plutôt qu'un
 * comportement silencieux.
 *
 * @example
 * ```ts
 * // Contexte complet
 * @Get()
 * list(@CurrentContext() ctx: RequestContext) {
 *   return this.service.list(ctx);
 * }
 *
 * // Champ spécifique (typage manuel côté paramètre)
 * @Get('me')
 * me(@CurrentContext('userId') userId: string) {
 *   return this.service.getProfile(userId);
 * }

 * ```
 */
export const CurrentContext = createParamDecorator(
  (
    data: keyof RequestContext | undefined,
    ctx: ExecutionContext,
  ): RequestContext | RequestContext[keyof RequestContext] => {
    const request = ctx.switchToHttp().getRequest<RequestWithContext>();
    const context = request[CONTEXT_KEY];

    if (!context) {
      // 500 : bug de configuration (guard manquant), pas une erreur client.
      throw new InternalServerErrorException(
        'RequestContext non initialisé — vérifier que SessionGuard ' +
          '(et, le cas échéant, OrganizationGuard / PermissionsGuard) ' +
          'sont appliqués sur cette route.',
      );
    }

    return data === undefined ? context : context[data];
  },
);

/**
 * Rôle : **Chargement de la session courante** (utilisateur + organisations
 * + activité récente + permissions effectives agrégées, permissions par
 * organisation et permissions plateforme distinctes)
 * — depuis l'API NestJS via le cookie httpOnly `guc_session`. Utilisé par
 * les **Server Components**, **Server Actions** et le **proxy** (protection
 * des routes authentifiées).
 *
 * 3 exports principaux :
 *
 *   1. **`getSession(locale?)`** — vérifie d'abord `/v1/me`, puis charge
 *      en parallèle les organisations et la session courante. Charge ensuite
 *      les permissions de CHAQUE organisation en parallèle
 *      (`/v1/me/permissions?organizationId=X`) et les agrège dans
 *      `Session.permissions` (union org, dédupliquée), conserve les
 *      permissions par organisation et charge séparément les permissions
 *      plateforme. **Cached** par requête
 *      (`React.cache`).
 *
 *   2. **`hasSession(locale?)`** — vérifie uniquement `/v1/me`, pour les
 *      pages publiques qui doivent seulement rediriger un utilisateur connecté.
 *
 *   3. **`requireSession(locale?)`** — redirige vers la reprise de session
 *      si un cookie existe après un 401/403, sinon vers `authPaths.login`.
 *      À utiliser dans les layouts/pages qui exigent une session valide.
 *
 *   4. **`getOrgPermissions(orgId, locale?)`** — charge les permissions
 *      effectives pour UNE organisation. **Cached** par `(orgId, locale)`
 *      — fail-closed sur 401/403 (retourne un Set vide). Source unique de
 *      vérité pour le gating UI **dans le contexte d'une org**.
 *
 * ⚠️ **`Session.permissions` N'EST PAS un gate de sécurité org-scoped** —
 *    c'est l'UNION des permissions de TOUTES les orgs de l'utilisateur.
 *    Un `has(PERMISSION.INVOICES_WRITE)` sur ce Set retourne `true` dès
 *    que l'utilisateur a cette permission dans N'IMPORTE QUELLE org.
 *    Utilisations légitimes :
 *      - afficher/masquer un **menu global** (« Mes factures ») ;
 *      - charger les organisations disponibles après le login
 *        (`/dashboard`) ;
 *      - dériver des **capacités transverses** (« peut créer une org ? »).
 *    Utilisations INTERDITES :
 *      - afficher un bouton « Nouvelle facture » DANS le contexte
 *        `/o/[organizationId]/…` → utiliser `getOrgPermissions(orgId)` ;
 *      - conditionner une server action qui écrit sur une org →
 *        re-vérifier côté backend (la RLS est la défense ultime).
 *
 * ⚠️ **Ne PAS remplacer `getSession` par une lecture directe du cookie** —
 *    le cookie `guc_session` est `httpOnly` (invisible en JS) et contient
 *    un token opaque. La source de vérité est `/v1/me`. Une lecture cookie
 *    sans vérification backend créerait une **faille d'authentification
 *    silencieuse**.
 *
 * ⚠️ **Comportement sur erreurs** :
 *      - `401` / `403` sur `/v1/me` → `getSession` retourne `null` ;
 *        `requireSession` tente la reprise si le cookie existe, sinon
 *        redirige vers `/{locale}/login` ;
 *      - network / timeout / `502` / `503` / `504` → erreur propagée ;
 *        une panne temporaire ne doit pas être interprétée comme une
 *        session absente ni rediriger l'utilisateur vers login ;
 *      - autres erreurs API inattendues → re-throw vers
 *        `app/[locale]/(app)/error.tsx` ;
 *      - `401` / `403` sur les endpoints permissions → Set vide pour le
 *        scope concerné (fail-closed) ; l'agrégation continue.
 *
 * ⚠️ **`redirect()` throw `NEXT_REDIRECT`** — dans `requireSession` et
 *    `requireOrganization`, l'appel à `redirect()` propage un cas spécial
 *    Next.js. Les callers NE DOIVENT PAS catcher ces erreurs dans un
 *    `try/catch` générique. Voir `isNextControlFlowError`.
 *
 * ⚠️ **`React.cache()` — par requête HTTP** — la déduplication est
 *    scope-render-tree. `getSession('fr')` dans 2 Server Components =
 *    1 seul `Promise.all` (y compris les N appels permissions).
 *    `getOrgPermissions(orgId, 'fr')` dans le layout + la page = 1 seul
 *    HTTP call (dédupliqué avec l'agrégation de `getSession` : le cache
 *    React résout `_loadOrgPermissions(orgId)` une seule fois même si
 *    `_loadSession` et `getOrgPermissions` l'appellent tous les deux).
 *
 * ⚠️ **Types contractuels** — `MeControllerProfileResponse`,
 *    `MeControllerMyPermissionsResponse` et `SessionResponseDto` sont
 *    importés de `@workspace/contracts`; les DTO organisations sont
 *    manipulés par `listMyOrganizations`.
 *
 * ⚠️ **Filtrage runtime des permissions** — `isPermission()` filtre les
 *    codes reçus. Un code inconnu (backend en avance sur frontend) est
 *    ignoré. **Fail-closed** : mieux vaut cacher un bouton que l'afficher
 *    pour un user qui n'a pas la perm côté backend.
 *
 * Dépend de :
 *   - `react` (`cache`)
 *   - `next/navigation` (`redirect`)
 *   - `next-intl` (`hasLocale`)
 *   - `@workspace/contracts` (types de réponse API)
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@/lib/api/server` (`serverRequest`)
 *   - `@/lib/api/errors` (`isApiError`)
 *   - `@/lib/constants/routes` (`authPaths`, `mePaths`)
 *   - `@/lib/constants/permissions` (`isPermission`, `PermissionCode`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/layout.tsx` — `requireSession(locale)`
 *   - `app/[locale]/(app)/o/[organizationId]/layout.tsx` —
 *     `requireOrganization(orgId, locale)` + `getOrgPermissions(orgId, locale)`
 *   - `app/[locale]/(app)/me/page.tsx` — `requireSession(locale)`
 *   - `app/[locale]/(auth)/_/page.tsx` — `hasSession(locale)` pour
 *     rediriger rapidement les utilisateurs déjà connectés
 *   - `providers/auth-provider.tsx` — fallback client
 *   - `lib/auth/permissions.server.ts` — `hasOrgPermission()`
 *   - `proxy.ts` — protection des routes authentifiées (via `getSession`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0011_row_level_security` (permissions + access_grants)
 *   - `0024_organization_marketplace` (`/v1/me/organizations`)
 */

import 'server-only';

import { hasLocale } from 'next-intl';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

import type {
  MeControllerProfileResponse,
  MeControllerMyPermissionsResponse,
  MyOrganizationsControllerListResponse,
  MyOrganizationItemDto,
  PlatformTaxScopeResponseDto,
  SessionResponseDto,
} from '@workspace/contracts';

import { listMyOrganizations } from '@/features/auth/api/server-api';
import { routing, type Locale } from '@/i18n/routing';
import { isApiError } from '@/lib/api/errors';
import { serverRequest } from '@/lib/api/server';
import { COOKIE } from '@/lib/constants/config';
import { isPermission, PERMISSION, type PermissionCode } from '@/lib/constants/permissions';
import { adminPaths, authPaths, dashboardPaths } from '@/lib/constants/routes';
import { currentOrganizationPath } from '@/lib/utils/organization-path';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Utilisateur authentifié — projection publique du profil backend.
 * Alias de `MeControllerProfileResponse` (= `UserResponse`).
 */
export type User = MeControllerProfileResponse;

/**
 * Organisation accessible par l'utilisateur (staff, client ou fournisseur).
 *
 * ⚠️ **Un user peut avoir 2 entrées pour la même org** (`kind=staff` +
 *    `kind=customer`). Utiliser `(id, kind)` comme clé de liste, PAS
 *    seulement `id`. L'agrégation des permissions déduplique sur `id`
 *    (une seule requête `/v1/me/permissions` par org).
 */
export type Organization = MyOrganizationItemDto;

/**
 * Session composite — utilisateur + organisations + activité récente et
 * permissions agrégées.
 *
 * ⚠️ **`permissions` = UNION de TOUTES les orgs de l'utilisateur** —
 *    calculée en interrogeant `/v1/me/permissions?organizationId=X`
 *    pour chaque org unique. Ne JAMAIS utiliser pour du gating
 *    org-scoped (voir avertissement en tête de fichier).
 *
 * ⚠️ **Pour du gating DANS une org** (`/o/:organizationId/…`) →
 *    `getOrgPermissions(organizationId)` retourne le Set réel de
 *    l'org courante, mis en cache et partagé avec l'agrégation.
 */
export interface Session {
  user: User;
  organizations: Organization[];
  /** Activité récente autorisée pour le tableau de bord des organisations. */
  recentActivity: MyOrganizationsControllerListResponse['recentActivity'];
  /** Permissions effectives distinctes pour chaque organisation. */
  organizationPermissions: Record<string, PermissionCode[]>;
  /** Permissions issues exclusivement des rôles plateforme actifs. */
  platformPermissions: Set<PermissionCode>;
  /** Organization selected for the current backend session, if any. */
  currentOrganizationId?: string | null;
  /**
   * Union (dédupliquée) des permissions effectives sur toutes les
   * organisations de l'utilisateur. Les permissions plateforme restent
   * distinctes dans `platformPermissions`.
   *
   * ⚠️ Ne pas utiliser pour du gating contextuel d'org.
   */
  permissions: Set<PermissionCode>;
  /**
   * Date d'expiration ISO 8601 de la session courante.
   * Consommée par `use-refresh.ts` (`scheduleRefresh(session.expiresAt)`).
   *
   * ⚠️ **Source** — `expiresAt` de la session marquée `isCurrent: true`
   *    dans `GET /v1/me/sessions`. Le cookie `guc_session` est opaque et
   *    ne permet pas de lire cette valeur directement.
   */
  expiresAt: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Normalise une locale brute (`string | undefined`) vers `Locale` via
 * `hasLocale()` (type guard next-intl).
 *
 * ⚠️ **Pourquoi `hasLocale` et pas `LOCALES` de config** — le routing
 *    next-intl est la SEULE source de vérité pour ce qui est routable.
 */
function normalizeLocale(raw: string | undefined): Locale {
  return hasLocale(routing.locales, raw) ? raw : routing.defaultLocale;
}

// ════════════════════════════════════════════════════════════════════════════
// PERMISSIONS PAR ORGANISATION
// ════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ce bloc DOIT être déclaré AVANT `_loadSession` — `_loadSession`
//    l'utilise pour agréger les permissions. Inverser l'ordre provoque
//    un `ReferenceError: Cannot access '_loadOrgPermissions' before
//    initialization` au premier appel (const non hoisté).

/**
 * Charge les permissions effectives pour UNE organisation — **cached**
 * par `(organizationId, locale)`.
 *
 * ⚠️ **Fail-closed** — 401/403 → Set vide. Réseau / 5xx → propage
 *    (error boundary).
 *
 * ⚠️ **Filtrage runtime** via `isPermission()` — un code inconnu
 *    (backend en avance sur frontend) est ignoré.
 *
 * ⚠️ **Réponse backend** = `{ permissions: string[] }` (voir
 *    `MeControllerMyPermissionsResponse`). PAS `{ items }`.
 *
 * @internal — passer par `getOrgPermissions` (public) ou l'agrégation
 *            dans `_loadSession`.
 */
const _loadOrgPermissions = cache(
  async (organizationId: string, locale: Locale): Promise<Set<PermissionCode>> => {
    try {
      const res = await serverRequest<MeControllerMyPermissionsResponse>('/v1/me/permissions', {
        query: { organizationId },
        locale,
        redirectOn401: false, // fail-closed nous-mêmes
      });

      const out = new Set<PermissionCode>();
      for (const raw of res.permissions) {
        if (isPermission(raw)) out.add(raw);
      }
      return out;
    } catch (err) {
      if (isApiError(err) && (err.status === 401 || err.status === 403)) {
        return new Set<PermissionCode>();
      }
      throw err;
    }
  },
);

const _loadPlatformPermissions = cache(async (locale: Locale): Promise<Set<PermissionCode>> => {
  try {
    const res = await serverRequest<MeControllerMyPermissionsResponse>(
      '/v1/me/platform-permissions',
      { locale, redirectOn401: false },
    );

    const out = new Set<PermissionCode>();
    for (const raw of res.permissions) {
      if (isPermission(raw) && raw.startsWith('platform.')) out.add(raw);
    }
    return out;
  } catch (err) {
    if (isApiError(err) && (err.status === 401 || err.status === 403)) {
      return new Set<PermissionCode>();
    }
    throw err;
  }
});

/** Loads the country currently selected for the platform fiscal session. */
const _loadPlatformTaxScope = cache((locale: Locale): Promise<PlatformTaxScopeResponseDto> =>
  serverRequest<PlatformTaxScopeResponseDto>('/v1/me/tax-scope', { locale }),
);

/**
 * Charge les permissions effectives pour une organisation — **cached**.
 *
 * ⚠️ **Endpoint requis** — `organizationId` est obligatoire (Zod). Un
 *    appel sans query renvoie `400`. C'est pour ça que `getSession` ne
 *    peut PAS charger « toutes les permissions » en un seul appel : il
 *    doit itérer par org.
 *
 * @example Server Component — filtrer les actions selon les perms
 *   ```tsx
 *   export default async function OrgPage({ params }: { params: Promise<{ organizationId: string }> }) {
 *     const { organizationId } = await params;
 *     const perms = await getOrgPermissions(organizationId);
 *     return (
 *       <>
 *         {perms.has(PERMISSION.INVOICES_WRITE) && <NewInvoiceButton />}
 *       </>
 *     );
 *   }
 *   ```
 */
export function getOrgPermissions(
  organizationId: string,
  locale?: string,
): Promise<Set<PermissionCode>> {
  return _loadOrgPermissions(organizationId, normalizeLocale(locale));
}

// ════════════════════════════════════════════════════════════════════════════
// SESSION LOADER
// ════════════════════════════════════════════════════════════════════════════

const _loadCurrentUser = cache((locale: Locale): Promise<MeControllerProfileResponse> =>
  serverRequest<MeControllerProfileResponse>('/v1/me', {
    locale,
    redirectOn401: false,
  }),
);

const _loadCurrentSessions = cache((locale: Locale): Promise<SessionResponseDto[]> =>
  serverRequest<SessionResponseDto[]>('/v1/me/sessions', {
    locale,
    redirectOn401: false,
  }),
);

/**
 * Charge la session (user + organizations + permissions agrégées) —
 * **cached par requête**.
 *
 * Ordre :
 *   1. Vérifie `/v1/me` avant de charger les ressources de session.
 *      Si l'authentification est refusée, retourne `null` sans appeler
 *      inutilement `/v1/me/organizations` et `/v1/me/sessions`.
 *   2. `Promise.all` sur les organisations (activité incluse) et sessions.
 *      Le fetch organisations est partagé avec la page via
 *      `listMyOrganizations` (React.cache).
 *   3. Dédup des `organizationId` (un user peut avoir 2 entrées pour
 *      la même org : staff + customer).
 *   4. `Promise.all` sur `_loadOrgPermissions` par org unique
 *      (N calls parallèles — dédupliqués par le cache React si un
 *      composant enfant appelle aussi `getOrgPermissions`).
 *   5. Conserve les permissions par org et leur union historique.
 *   6. Charge séparément les permissions plateforme.
 *
 * ⚠️ **Coût** — 3 + N HTTP calls par session authentifiée dans le
 *    render-tree (N = nombre d'orgs uniques), et un seul appel `/v1/me`
 *    si le backend refuse la session. Les Server Components
 *    enfants qui appellent `getOrgPermissions(orgId)` **ne re-fetchent
 *    PAS** (cache React dédupliqué).
 *
 * Les erreurs réseau/timeout et les réponses 502/503/504 sont propagées :
 * seul un refus d'authentification explicite peut invalider une session.
 *
 * @throws `ApiError` sur les autres erreurs inattendues de l'API.
 *         Les erreurs 401/403 sur `/v1/me/permissions` sont absorbées
 *         par `_loadOrgPermissions` (fail-closed → Set vide).
 */
const _loadSession = cache(async (locale: Locale): Promise<Session | null> => {
  // ── 1. Vérifier l'identité avant les appels dépendants ──────────────
  let user: User;
  try {
    user = await _loadCurrentUser(locale);
  } catch (error) {
    if (isApiError(error) && [401, 403].includes(error.status)) {
      return null;
    }
    throw error;
  }

  // ── 2. Organisations et sessions en parallèle ───────────────────────
  const [organizationsResult, sessionsResult] = await Promise.allSettled([
    listMyOrganizations(locale),
    _loadCurrentSessions(locale),
  ]);
  // Une réponse 401 d'un endpoint annexe ne signifie pas que /v1/me
  // a refusé la session; conserver le comportement strict existant.
  if (organizationsResult.status === 'rejected') throw organizationsResult.reason;
  if (sessionsResult.status === 'rejected') throw sessionsResult.reason;

  const { value: organizationData } = organizationsResult;
  const { value: sessionsRes } = sessionsResult;
  const { items: organizations, recentActivity } = organizationData;

  const current = sessionsRes.find((session) => session.isCurrent);

  // Fallback 24h si le backend ne retourne pas la session courante
  // (défensif — SessionGuard + listForUser() la garantissent normalement).
  const expiresAt = current?.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  // ── 3. Org ids dédupliqués (staff + customer = 1 seul appel) ────────
  const uniqueOrgIds = Array.from(new Set(organizations.map((o) => o.id)));

  // ── 4. Chargement parallèle des permissions par org ─────────────────
  //         Fail-closed : une erreur 401/403 sur une org → Set vide
  //         pour cette org, sans casser le reste.
  const [perOrgSets, platformPermissions] = await Promise.all([
    Promise.all(uniqueOrgIds.map((orgId) => _loadOrgPermissions(orgId, locale))),
    _loadPlatformPermissions(locale),
  ]);

  // ── 5. Union — dédupliquée ──────────────────────────────────────────
  const permissions = new Set<PermissionCode>();
  const organizationPermissions: Record<string, PermissionCode[]> = {};
  uniqueOrgIds.forEach((organizationId, index) => {
    const set = perOrgSets[index];
    if (!set) return;
    organizationPermissions[organizationId] = [...set];
    for (const code of set) {
      permissions.add(code);
    }
  });

  return {
    user,
    organizations,
    recentActivity,
    organizationPermissions,
    platformPermissions,
    currentOrganizationId: current?.organizationId ?? null,
    expiresAt,
    permissions,
  };
});

/**
 * Vérifie uniquement si l'utilisateur est connecté, sans charger ses
 * organisations, sessions ni permissions. À réserver aux pages publiques
 * qui ne font qu'éviter de réafficher un formulaire d'authentification.
 */
const _hasSession = cache(async (locale: Locale): Promise<boolean> => {
  try {
    await _loadCurrentUser(locale);
    return true;
  } catch (err) {
    if (isApiError(err) && (err.status === 401 || err.status === 403)) {
      return false;
    }
    throw err;
  }
});

/**
 * Charge la session courante (user + organizations + permissions agrégées)
 * — **cached**.
 *
 * ⚠️ **Cached par (locale)** — 2 locales différentes = 2 cache entries.
 *    Rare en pratique (la locale vient de `params.locale`).
 *
 * @param locale - Locale d'affichage. Défaut : `routing.defaultLocale`.
 * @returns `Session` ou `null` si le backend confirme 401/403.
 *
 * @throws `ApiError` sur les autres erreurs inattendues de l'API.
 *
 * @example
 *   ```tsx
 *   export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
 *     const { locale } = await params;
 *     const session = await getSession(locale);
 *     if (!session) return <GuestView />;
 *     return <ProfileView user={session.user} />;
 *   }
 *   ```
 */
export function getSession(locale?: string): Promise<Session | null> {
  return _loadSession(normalizeLocale(locale));
}

/**
 * Vérifie la présence d'une session par `/v1/me` uniquement — **cached**.
 *
 * @param locale - Locale d'affichage. Défaut : `routing.defaultLocale`.
 * @returns `true` si `/v1/me` confirme une session valide.
 * @throws `ApiError` sur les erreurs inattendues de l'API.
 */
export function hasSession(locale?: string): Promise<boolean> {
  return _hasSession(normalizeLocale(locale));
}

/**
 * Destination initiale d'une session authentifiée, sans charger les
 * permissions de chaque organisation, qui ne sont pas nécessaires au routage.
 *
 * @param locale Locale de la requête.
 * @returns Route d'accueil ou `null` si le backend confirme l'absence de session.
 * @throws `ApiError` si la vérification d'identité ou une ressource requise échoue.
 */
export async function getAuthenticatedHomePath(locale?: string): Promise<string | null> {
  const l = normalizeLocale(locale);
  const [userResult, permissionsResult] = await Promise.allSettled([
    _loadCurrentUser(l),
    _loadPlatformPermissions(l),
  ]);
  if (userResult.status === 'rejected') {
    if (isApiError(userResult.reason) && [401, 403].includes(userResult.reason.status)) {
      return null;
    }
    throw userResult.reason;
  }
  if (permissionsResult.status === 'rejected') throw permissionsResult.reason;
  const platformPermissions = permissionsResult.value;
  if (platformPermissions.size > 0) {
    if (platformPermissions.has(PERMISSION.PLATFORM_VALIDATE_RULES)) {
      const taxScope = await _loadPlatformTaxScope(l);
      if (taxScope.roleCode === 'rules_validator') {
        return taxScope.countryCode ? adminPaths.taxCountry(taxScope.countryCode) : adminPaths.tax;
      }
      if (taxScope.countryCode) return adminPaths.countryHome(taxScope.countryCode);
    }
    return adminPaths.home;
  }

  const [organizationData, sessions] = await Promise.all([
    listMyOrganizations(l),
    _loadCurrentSessions(l),
  ]);

  return (
    currentOrganizationPath(
      organizationData.items,
      sessions.find((session) => session.isCurrent)?.organizationId,
    ) ?? dashboardPaths.home
  );
}

/**
 * Exige une session valide — tente une reprise si le cookie est présent,
 * puis redirige vers `/login` si aucune session ne peut être récupérée.
 *
 * ⚠️ **`redirect()` throw `NEXT_REDIRECT`** — ne PAS catcher dans un
 *    `try/catch` générique.
 *
 * ⚠️ **Seul un 401/403 explicite redirige vers login** — une panne
 *    réseau ou backend est propagée vers l'error boundary et ne détruit
 *    pas le contexte d'une session potentiellement encore valide.
 *
 * @throws `NEXT_REDIRECT` si 401/403 → session recovery ou `/{locale}/login`.
 * @throws `ApiError` si l'état de session n'a pas pu être vérifié.
 */
export async function requireSession(locale?: string): Promise<Session> {
  const l = normalizeLocale(locale);
  const session = await getSession(l);
  if (!session) {
    const cookieStore = await cookies();
    if (cookieStore.has(COOKIE.sessionName)) {
      redirect(`/${l}${authPaths.sessionRecovery}`);
    }
    redirect(`/${l}${authPaths.login}`);
  }
  return session;
}

/**
 * Exige une session dotée d'un rôle plateforme actif.
 *
 * L'endpoint de gestion des assignations est protégé par le même
 * `PlatformRoleGuard` que les ressources d'administration : son
 * contrôle serveur évite de déduire un rôle admin des permissions
 * agrégées entre organisations.
 *
 * @throws `NEXT_REDIRECT` si la session est absente.
 * @throws `NEXT_NOT_FOUND` si aucun rôle plateforme actif.
 * @throws `ApiError` sur les erreurs inattendues de l'API.
 */
export async function requirePlatformRole(locale?: string): Promise<void> {
  const session = await requireSession(locale);
  if (session.platformPermissions.size === 0) notFound();
}

/**
 * Garde serveur des pages plateforme : exige le rôle plateforme et la
 * permission exacte du contexte courant.
 */
export async function requirePlatformPermission(
  permissions: PermissionCode | readonly PermissionCode[],
  locale?: string,
): Promise<Session> {
  const session = await requireSession(locale);
  const required = Array.isArray(permissions) ? permissions : [permissions];
  if (required.some((permission) => !session.platformPermissions.has(permission))) {
    notFound();
  }
  return session;
}

// ════════════════════════════════════════════════════════════════════════════
// ORGANISATION GUARD
// ════════════════════════════════════════════════════════════════════════════

/**
 * Exige une session valide **ET** l'accès à une organisation — redirige
 * sinon.
 *
 * ⚠️ **Usage** — `app/[locale]/(app)/o/[organizationId]/layout.tsx`.
 *    Empêche un user d'accéder à une org dont il n'est pas membre (URL
 *    forgée) AVANT que les pages enfants ne tentent un fetch.
 *
 * @throws `NEXT_REDIRECT` :
 *   - vers `/{locale}/login` si 401/403 (via `requireSession`) ;
 *   - vers `/{locale}/dashboard` si l'org n'est pas accessible.
 * @throws `ApiError` sur les erreurs API inattendues.
 */
export async function requireOrganization(
  organizationId: string,
  locale?: string,
): Promise<{ session: Session; organization: Organization }> {
  const session = await requireSession(locale);
  if (session.platformPermissions.size > 0) {
    const l = normalizeLocale(locale);
    const homePath = await getAuthenticatedHomePath(l);
    if (!homePath) redirect(`/${l}${authPaths.login}`);
    redirect(`/${l}${homePath}`);
  }
  const organization = session.organizations.find((o) => o.id === organizationId);

  if (!organization) {
    const l = normalizeLocale(locale);
    redirect(`/${l}${dashboardPaths.home}`);
  }

  return { session, organization };
}

/**
 * Rôle : Dépôt SQL de `user_identity_providers`. Seul point d'accès SQL
 * à la table depuis l'API. Toutes les requêtes **scopées** passent par
 * `TenantContextRunner` (RLS appliquée par la base via
 * `SqlRepository.query/queryOne/execute`). Les requêtes **système**
 * (bypass RLS) passent par `tenantRunner.runAsSystem` directement.
 *
 * ⚠️ **Particularité `user_identity_providers` — 2 modes d'accès** :
 *
 *    1. **Système (`*System`)** — utilisées dans le callback login
 *       (`GET /v1/auth/oauth/:provider/callback`) AVANT que la session
 *       ne soit posée (`ctx.userId === null`). Le pool admin
 *       (`guc_admin`) est utilisé — les policies RLS
 *       `user_identity_providers_*_self` NE S'APPLIQUENT PAS.
 *
 *    2. **Scopées (RLS)** — utilisées dans les flows authentifiés
 *       `link` et `unlink`, où `ctx.userId` est posé par `SessionGuard`.
 *       La RLS filtre automatiquement par `user_id = app_user_id()`.
 *       On ajoute `WHERE user_id = $1` explicitement (défense en
 *       profondeur, si RLS désactivée en dev/test).
 *
 * ⚠️ **Contraintes UNIQUE traduites** — toute violation de :
 *      - `user_identity_providers_user_provider_key` → 409 `oauth.already_linked` ;
 *      - `user_identity_providers_provider_subject_key` → 409 `oauth.identity_linked_elsewhere`.
 *    Traduites en `ConflictException` avec `code` stable via
 *    `isUniqueViolation(err, constraint)`. Un `create` concurrent
 *    produit directement un 409 explicite (vs 500 générique).
 *
 * ⚠️ **`subject` reste interne** — projection typée inclut `subject`
 *    (nécessaire pour les lookups cross-user), mais JAMAIS sérialisé
 *    côté HTTP. Le DTO `OAuthIdentityResponse` (oauth.dto.ts) omet
 *    volontairement ce champ.
 *
 * ⚠️ **`last_used_at` nullable** — reste `NULL` tant que le lien n'a
 *    pas servi à un login. Mise à jour via `markLastUsedSystem` après
 *    login réussi. Le `link` depuis les paramètres NE met PAS à jour
 *    `last_used_at` (création ≠ usage).
 *
 * ⚠️ **Ordre canonique du listing** — `findByUserId` trie par
 *    `CASE provider` (google → facebook → apple). Synchroniser ce
 *    `CASE` + la whitelist DB (`user_identity_providers_provider_check`)
 *    si un provider est ajouté.
 *
 * ⚠️ **Pas de pagination** — `findByUserId` retourne TOUS les liens
 *    d'un user (3 max — un par provider whitelisté).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`SqlRepository`)
 *   - `apps/api/src/database/tenant-context.ts`
 *     (`TenantContext`, `TenantContextRunner`)
 *   - `./oauth.dto.ts` (`OAuthProvider` — union canonique)
 *   - `@nestjs/common` (`ConflictException`, `Injectable`)
 *
 * Ressources DB touchées : `user_identity_providers` uniquement.
 *
 * Migrations d'origine :
 *   - `0002_identity` (CREATE TABLE + CHECK + 2 UNIQUE)
 *   - `0011_row_level_security` (RLS + 4 policies user-scoped)
 *
 * Migrations futures (si ajout de provider) :
 *   - étendre `user_identity_providers_provider_check` ET le `CASE` de
 *     `findByUserId` (ce fichier).
 */

import { ConflictException, Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { OAuthProvider } from './oauth.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée d'un lien OAuth — projection de `user_identity_providers`
 * avec alias camelCase.
 *
 * ⚠️ **`provider` typé `OAuthProvider`** — la DB garantit le domaine
 *    via `user_identity_providers_provider_check`, mais le driver `pg`
 *    retourne `string`. Le cast est implicite via le générique
 *    `this.query<UserIdentityProviderRow>` (sûr grâce à la contrainte
 *    DB — même pattern que `SessionRow.ipAddress: string` pour `inet`).
 *
 * ⚠️ **`subject` inclus** — identifiant immuable chez le provider.
 *    Utilisé pour les lookups cross-user. JAMAIS sérialisé côté HTTP.
 *
 * ⚠️ **`linkedAt` / `lastUsedAt` typés `Date`** — `pg` parse les
 *    timestamptz en `Date` (config driver). `lastUsedAt` nullable
 *    (null = jamais utilisé pour un login).
 */
export interface UserIdentityProviderRow {
  /** UUID v4 du lien (PK). */
  id: string;
  /** UUID du compte utilisateur GUC propriétaire du lien. */
  userId: string;
  /** Provider OAuth (google, facebook, apple). */
  provider: OAuthProvider;
  /** Subject (champ `sub` OIDC ou `id` Facebook) — identifiant immuable. */
  subject: string;
  /** Email retourné par le provider (nullable — Facebook/Apple peuvent l'omettre). */
  email: string | null;
  /** Nom affiché retourné par le provider (nullable — Apple seulement au 1er login). */
  displayName: string | null;
  /** URL HTTPS de l'avatar (nullable — Apple n'en fournit pas). */
  avatarUrl: string | null;
  /** Date/heure de la liaison initiale. */
  linkedAt: Date;
  /** Date/heure de la dernière utilisation (null = jamais utilisé). */
  lastUsedAt: Date | null;
}

/**
 * Paramètres du `create` **scopé** — le `userId` est implicitement
 * `ctx.userId` (via `app_user_id()` dans la requête SQL et la RLS
 * `WITH CHECK user_id = app_user_id()`).
 */
export interface CreateLinkParams {
  readonly provider: OAuthProvider;
  readonly subject: string;
  readonly email: string | null;
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
}

/**
 * Paramètres du `createSystem` — `userId` explicite car le callback
 * OAuth peut créer un lien pour un user qui n'est pas encore
 * authentifié (mode admin).
 */
export interface CreateLinkSystemParams extends CreateLinkParams {
  readonly userId: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Détecte une violation UNIQUE PostgreSQL (SQLSTATE 23505) sur une
 * contrainte NOMMÉE. Utilisé pour traduire les violations
 * `(user_id, provider)` et `(provider, subject)` en
 * `ConflictException` avec un `code` stable.
 *
 * ⚠️ **`err.constraint` est posé par `pg`** — pas besoin de parser
 *    `err.detail`. Retourne `false` si le driver ne l'expose pas
 *    (fallback générique via le `ProblemDetailsFilter`).
 *
 * @param err        Erreur attrapée (inconnue — n'importe quoi).
 * @param constraint Nom EXACT de la contrainte UNIQUE violée.
 * @returns `true` si c'est une violation 23505 sur cette contrainte.
 */
function isUniqueViolation(err: unknown, constraint: string): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: string }).code === '23505' &&
    (err as { constraint?: string }).constraint === constraint
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Colonnes sélectionnées par toutes les requêtes SELECT — factorisé
 * pour éviter les dérives (une colonne ajoutée à la table sans être
 * sélectionnée = bug silencieux de sérialisation).
 *
 * ⚠️ **Alias camelCase entre guillemets** — PostgreSQL lowercase les
 *    identifiants non quotés (`AS userId` → `userid`). Les guillemets
 *    (`AS "userId"`) préservent la casse → projection directe vers
 *    `UserIdentityProviderRow`, pas de `mapRow` nécessaire.
 */
const SELECT_COLUMNS = `
  id,
  user_id              AS "userId",
  provider,
  subject,
  email,
  display_name         AS "displayName",
  avatar_url           AS "avatarUrl",
  linked_at            AS "linkedAt",
  last_used_at         AS "lastUsedAt"
`;

/**
 * Message ConflictException pour `oauth.already_linked` — factorisé
 * (utilisé par `create` et `createSystem`).
 */
function alreadyLinkedError(): ConflictException {
  return new ConflictException({
    type: 'https://guc.cm/errors/conflict',
    title: 'Compte OAuth déjà lié',
    status: 409,
    detail:
      'Un compte de ce provider est déjà lié à votre compte. ' +
      'Utilisez un autre provider ou déliez le compte existant.',
    code: 'oauth.already_linked',
  });
}

/**
 * Message ConflictException pour `oauth.identity_linked_elsewhere` —
 * factorisé (utilisé par `create` et `createSystem`).
 */
function identityLinkedElsewhereError(): ConflictException {
  return new ConflictException({
    type: 'https://guc.cm/errors/conflict',
    title: 'Identité OAuth déjà liée à un autre compte',
    status: 409,
    detail:
      'Cette identité externe est déjà rattachée à un autre compte GUC. ' +
      'Connectez-vous avec l’autre compte ou contactez le support.',
    code: 'oauth.identity_linked_elsewhere',
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Repository de la table `user_identity_providers`.
 *
 * Injecté dans :
 *   - `OAuthCallbackUseCase` (login) → méthodes `*System`
 *   - `OAuthLinkUseCase` (POST /link) → `findByUserAndProvider`,
 *     `findByProviderAndSubjectSystem`, `create`
 *   - `OAuthUnlinkUseCase` (DELETE /unlink) → `findByUserAndProvider`,
 *     `countForUser`, `delete`
 *   - `OAuthListIdentitiesUseCase` (GET /me/oauth/identities) →
 *     `findByUserId`
 */
@Injectable()
export class OAuthRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MÉTHODES SYSTÈME (bypass RLS) — flow LOGIN
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Lookup **cross-user** d'un lien OAuth par `(provider, subject)`.
   *
   * ⚠️ **Bypass RLS** — `runAsSystem` (pool admin). Un lien
   *    appartenant à un AUTRE utilisateur est visible. C'est voulu :
   *    dans le callback login, on ne connaît PAS encore l'utilisateur
   *    (pas de session). On cherche l'identité externe pour savoir à
   *    quel compte GUC elle est rattachée.
   *
   * ⚠️ **Utilisé aussi dans `OAuthLinkUseCase`** — pour vérifier
   *    qu'un `(provider, subject)` n'est pas déjà lié à un AUTRE
   *    utilisateur (`oauth.identity_linked_elsewhere`). Le pool admin
   *    est nécessaire car la RLS `user_identity_providers_select_self`
   *    masquerait les liens des autres users.
   *
   * ⚠️ **`LIMIT 1`** — la contrainte UNIQUE `(provider, subject)`
   *    garantit 0 ou 1 row, mais on ajoute `LIMIT 1` pour un plan
   *    d'exécution optimal.
   *
   * @param ctx      Contexte tenant (traçabilité — `ctx.userId` peut
   *                 être `null` dans le flow login).
   * @param provider Provider OAuth (`google`, `facebook`, `apple`).
   * @param subject  Identifiant immuable chez le provider (`sub`).
   * @returns        La row si trouvée, `null` sinon.
   */
  async findByProviderAndSubjectSystem(
    ctx: TenantContext,
    provider: OAuthProvider,
    subject: string,
  ): Promise<UserIdentityProviderRow | null> {
    return this.runner.runAsSystem(async (client) => {
      const { rows } = await client.query<UserIdentityProviderRow>(
        `SELECT ${SELECT_COLUMNS}
           FROM user_identity_providers
          WHERE provider = $1
            AND subject = $2
          LIMIT 1`,
        [provider, subject],
      );
      return rows[0] ?? null;
    });
  }

  /**
   * Crée un lien OAuth **en mode système** — callback login (session
   * pas encore posée).
   *
   * ⚠️ **`params.userId` explicite** — le user est résolu par lookup
   *    `email` ou créé à la volée (OAuth-only signup).
   *
   * ⚠️ **Traduction UNIQUE 23505** :
   *      - `user_identity_providers_user_provider_key` →
   *        409 `oauth.already_linked` ;
   *      - `user_identity_providers_provider_subject_key` →
   *        409 `oauth.identity_linked_elsewhere`.
   *
   *    Le use-case devrait pré-checker via
   *    `findByProviderAndSubjectSystem`, mais une race entre deux
   *    callbacks simultanés peut produire 23505. Traduit en 409
   *    explicite (vs 500).
   *
   * @param ctx    Contexte tenant (traçabilité).
   * @param params Champs du lien (incl. `userId` explicite).
   * @returns      La row créée.
   *
   * @throws ConflictException (409, `oauth.already_linked`).
   * @throws ConflictException (409, `oauth.identity_linked_elsewhere`).
   */
  async createSystem(
    ctx: TenantContext,
    params: CreateLinkSystemParams,
  ): Promise<UserIdentityProviderRow> {
    try {
      return await this.runner.runAsSystem(async (client) => {
        const { rows } = await client.query<UserIdentityProviderRow>(
          `INSERT INTO user_identity_providers
             (user_id, provider, subject, email, display_name, avatar_url)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING ${SELECT_COLUMNS}`,
          [
            params.userId,
            params.provider,
            params.subject,
            params.email,
            params.displayName,
            params.avatarUrl,
          ],
        );
        return rows[0];
      });
    } catch (err) {
      if (isUniqueViolation(err, 'user_identity_providers_user_provider_key')) {
        throw alreadyLinkedError();
      }
      if (
        isUniqueViolation(err, 'user_identity_providers_provider_subject_key')
      ) {
        throw identityLinkedElsewhereError();
      }
      throw err;
    }
  }

  /**
   * Met à jour `last_used_at` du lien après un login OAuth réussi.
   *
   * ⚠️ **Bypass RLS** — appelé dans le callback login, session pas
   *    encore posée. Le lien est déjà connu (findByProviderAndSubjectSystem
   *    l'a retourné), donc pas besoin de re-vérifier `user_id`.
   *
   * ⚠️ **No-op si la row n'existe plus** — un unlink concurrent (autre
   *    session) a pu supprimer le lien entre le lookup et l'UPDATE.
   *    L'UPDATE affecte 0 row → pas d'erreur. La session a déjà été
   *    créée, l'utilisateur peut continuer.
   *
   * @param ctx Contexte tenant (traçabilité).
   * @param id  UUID du lien à mettre à jour.
   */
  async markLastUsedSystem(ctx: TenantContext, id: string): Promise<void> {
    await this.runner.runAsSystem(async (client) => {
      await client.query(
        `UPDATE user_identity_providers
            SET last_used_at = now()
          WHERE id = $1`,
        [id],
      );
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MÉTHODES SCOPÉES (RLS) — flows authentifiés
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste **tous les liens** de l'utilisateur courant, triés dans
   * l'ordre canonique `google → facebook → apple`.
   *
   * ⚠️ **RLS** — policy `user_identity_providers_select_self` filtre
   *    par `user_id = app_user_id()`. `WHERE user_id = $1` ajouté en
   *    défense en profondeur (si RLS désactivée en dev/test).
   *
   * ⚠️ **Ordre CASE** — reproduit `OAUTH_PROVIDERS` (oauth.dto.ts).
   *    Un provider non listé tombe en `ELSE 99`. Synchroniser si un
   *    provider est ajouté.
   *
   * ⚠️ **Pas de pagination** — 3 rows max (un lien par provider).
   *
   * @param ctx Contexte tenant (`ctx.userId` requis).
   * @returns   Liste triée (vide si aucun lien).
   */
  async findByUserId(ctx: TenantContext): Promise<UserIdentityProviderRow[]> {
    return this.query<UserIdentityProviderRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM user_identity_providers
        WHERE user_id = $1
        ORDER BY
          CASE provider
            WHEN 'google'   THEN 1
            WHEN 'facebook' THEN 2
            WHEN 'apple'    THEN 3
            ELSE 99
          END ASC,
          linked_at ASC`,
      [ctx.userId],
    );
  }

  /**
   * Liste **tous les liens** d'un utilisateur arbitraire — **scope admin**
   * (`PlatformUsersController.listUserOAuthIdentities`).
   *
   * ⚠️ **Bypass RLS** — `runAsSystem` (pool admin). Les policies
   *    `user_identity_providers_*_self` filtrent par
   *    `user_id = app_user_id()`. Un admin qui consulte un AUTRE
   *    compte doit bypasser la RLS, sinon `findByUserId(ctx)` retourne
   *    les liens de l'ADMIN (pas du compte ciblé).
   *
   * ⚠️ **Tri identique à `findByUserId`** — `CASE provider` (google →
   *    facebook → apple) puis `linked_at ASC`. Cohérence visuelle entre
   *    la vue self-service et la vue admin.
   *
   * ⚠️ **Pas de pagination** — 3 rows max (un lien par provider
   *    whitelisté). Le `LIMIT` serait superflu.
   *
   * ⚠️ **Permission check en amont** — c'est `PlatformRoleGuard` au
   *    niveau du contrôleur qui filtre (`platform_admin` /
   *    `support_agent`). Le repo ne re-vérifie pas — il fait confiance
   *    au contexte déjà validé.
   *
   * @param ctx    Contexte tenant (traçabilité — `ctx.userId` = admin).
   * @param userId UUID du compte cible (PAS `ctx.userId`).
   * @returns Liste triée (vide si aucun lien).
   */
  async findByUserIdSystem(userId: string): Promise<UserIdentityProviderRow[]> {
    return this.runner.runAsSystem(async (client) => {
      const { rows } = await client.query<UserIdentityProviderRow>(
        `SELECT ${SELECT_COLUMNS}
           FROM user_identity_providers
          WHERE user_id = $1
          ORDER BY
            CASE provider
              WHEN 'google'   THEN 1
              WHEN 'facebook' THEN 2
              WHEN 'apple'    THEN 3
              ELSE 99
            END ASC,
            linked_at ASC`,
        [userId],
      );
      return rows;
    });
  }

  /**
   * Récupère **un lien spécifique** de l'utilisateur courant par
   * provider.
   *
   * ⚠️ **RLS** — policy SELECT. `WHERE user_id = $1 AND provider = $2`
   *    explicite (défense en profondeur).
   *
   * ⚠️ **UNIQUE (user_id, provider) garantit 0 ou 1 row** — `LIMIT 1`
   *    ajouté pour clarté + plan optimal.
   *
   * ⚠️ **Utilisé par** :
   *      - `OAuthLinkUseCase` — vérifie que le user n'a pas DÉJÀ ce
   *        provider (409 `already_linked`) ;
   *      - `OAuthUnlinkUseCase` — récupère le lien à délier
   *        (404 `not_linked` si absent).
   *
   * @param ctx      Contexte tenant (`ctx.userId` requis).
   * @param provider Provider OAuth.
   * @returns        La row si liée, `null` sinon.
   */
  async findByUserAndProvider(
    ctx: TenantContext,
    provider: OAuthProvider,
  ): Promise<UserIdentityProviderRow | null> {
    return this.queryOne<UserIdentityProviderRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM user_identity_providers
        WHERE user_id = $1
          AND provider = $2
        LIMIT 1`,
      [ctx.userId, provider],
    );
  }

  /**
   * Compte le nombre de liens OAuth de l'utilisateur courant.
   *
   * ⚠️ **Utilisé par `OAuthUnlinkUseCase`** — garde-fou
   *    `last_auth_method` : si `users.password_hash IS NULL` ET
   *    `countForUser() === 1`, on refuse le unlink (422
   *    `oauth.last_auth_method`) — sinon le compte devient
   *    inaccessible.
   *
   * ⚠️ **`COUNT(*)::text`** — `pg` retourne les `bigint` en string.
   *    Parse en number via `Number.parseInt`.
   *
   * @param ctx Contexte tenant (`ctx.userId` requis).
   * @returns   Nombre de liens (0–3).
   */
  async countForUser(ctx: TenantContext): Promise<number> {
    const row = await this.queryOne<{ count: string }>(
      ctx,
      `SELECT COUNT(*)::text AS count
         FROM user_identity_providers
        WHERE user_id = $1`,
      [ctx.userId],
    );
    return Number.parseInt(row?.count ?? '0', 10);
  }

  /**
   * Crée un lien OAuth **scopé** (RLS) — `POST /v1/auth/oauth/:provider/link`.
   *
   * ⚠️ **`user_id = app_user_id()`** — pas de `userId` en paramètre
   *    (implicite). La RLS `WITH CHECK user_id = app_user_id()`
   *    rejette tout INSERT avec un autre `user_id`.
   *
   * ⚠️ **Traduction UNIQUE 23505** — voir `createSystem`. Les
   *    use-cases devraient pré-checker via
   *    `findByUserAndProvider` (409 `already_linked` propre) et
   *    `findByProviderAndSubjectSystem` (409 `identity_linked_elsewhere`
   *    cross-user) AVANT. Le catch ici est un filet anti-race.
   *
   * @param ctx    Contexte tenant (`ctx.userId` = propriétaire).
   * @param params Champs du lien (sans `userId` — implicite).
   * @returns      La row créée.
   *
   * @throws ConflictException (409, `oauth.already_linked`).
   * @throws ConflictException (409, `oauth.identity_linked_elsewhere`).
   */
  async create(
    ctx: TenantContext,
    params: CreateLinkParams,
  ): Promise<UserIdentityProviderRow> {
    try {
      const row = await this.queryOne<UserIdentityProviderRow>(
        ctx,
        `INSERT INTO user_identity_providers
           (user_id, provider, subject, email, display_name, avatar_url)
         VALUES (app_user_id(), $1, $2, $3, $4, $5)
         RETURNING ${SELECT_COLUMNS}`,
        [
          params.provider,
          params.subject,
          params.email,
          params.displayName,
          params.avatarUrl,
        ],
      );
      if (!row) {
        throw new Error('user_identity_providers: INSERT sans RETURNING');
      }
      return row;
    } catch (err) {
      if (isUniqueViolation(err, 'user_identity_providers_user_provider_key')) {
        throw alreadyLinkedError();
      }
      if (
        isUniqueViolation(err, 'user_identity_providers_provider_subject_key')
      ) {
        throw identityLinkedElsewhereError();
      }
      throw err;
    }
  }

  /**
   * Supprime **un lien scopé** de l'utilisateur courant.
   *
   * ⚠️ **RLS** — policy `user_identity_providers_delete_self`. Un `id`
   *    appartenant à un autre user ne match aucune row → retour
   *    `false` (le use-case traduit en 404 `oauth.not_linked`).
   *
   * ⚠️ **`execute` retourne `rowCount`** — pas de `RETURNING *`
   *    (inutile). `WHERE id = $1 AND user_id = $2` pour défense en
   *    profondeur.
   *
   * ⚠️ **Anti-fingerprinting** — `false` ne distingue pas « id
   *    inexistant » de « id appartenant à un autre user » (déjà
   *    masqué par RLS côté SQL).
   *
   * @param ctx Contexte tenant (`ctx.userId` = propriétaire).
   * @param id  UUID du lien à supprimer.
   * @returns   `true` si une row a été supprimée, `false` sinon.
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const affected = await this.execute(
      ctx,
      `DELETE FROM user_identity_providers
        WHERE id = $1
          AND user_id = $2`,
      [id, ctx.userId],
    );
    return affected > 0;
  }
}

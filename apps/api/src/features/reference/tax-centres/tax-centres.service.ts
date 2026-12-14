/**
 * Rôle : Règles métier du référentiel `tax_centres` (feature
 * reference). Aucune requête SQL ici — tout est délégué à
 * `TaxCentresRepository`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - La lecture est ouverte à tout utilisateur authentifié (référentiel
 *      public — un client consulte les centres disponibles pour le
 *      rattachement fiscal d'une organisation).
 *    - Les **écritures** (create / update / delete) sont réservées aux
 *      admins plateforme via `PlatformRoleGuard` (local `@UseGuards`) au
 *      niveau du contrôleur. La RLS de `tax_centres` (policy
 *      `tax_centres_platform_admin_write`) refuse l'écriture si
 *      `app.user_id()` n'a pas de rôle plateforme actif →
 *      `42501 insufficient_privilege` → **403** mappé par le filtre.
 *    Aucun `requireOrgId` — `ctx.organizationId = null` est attendu.
 *
 * ⚠️ **PK = `id` (UUID) + unicité composite `(authority_id, code)`** —
 *    deux administrations peuvent avoir un centre de même code (ex.
 *    `cge_douala` pour DGI CM ET pour Douanes CM). Cette unicité
 *    composite impose une méthode `findByAuthorityAndCode` — utilisée
 *    par les seed scripts et les tests d'intégration. **Ne PAS
 *    confondre avec `findByCode` d'une table `code`-PK**.
 *
 * ⚠️ **`findByAuthorityAndCode` retourne `TaxCentreResponse | null`**
 *    (pas de 404) — c'est une méthode de **lookup interne** (seed
 *    scripts, tests) qui a besoin de distinguer « absent » (retourner
 *    null pour insérer) de « erreur » (throw). Les routes HTTP
 *    n'exposent PAS cette méthode directement — elles utilisent
 *    `findById` (404) ou `list`/`findByAuthority` (tableaux).
 *
 * ⚠️ **Pas de soft-disable côté flag global** — mais il y a `isActive`
 *    par centre. Une administration parente reste visible même si tous
 *    ses centres sont désactivés. Un centre inactif n'est plus proposé
 *    pour le rattachement fiscal, mais reste référencé par les
 *    rattachements existants (FK `organization_authorities.centre_id`).
 *
 * ⚠️ **Pas de `created_at`** — la liste générale n'a pas de pagination
 *    keyset et conserve son plafond de sécurité (`limit` défaut 200,
 *    max 500). La liste d'une administration est keyset-paginée par
 *    `code`, unique dans ce périmètre.
 *
 * ⚠️ **`findByAuthority` retourne `{ items, nextCursor }`** — méthode
 *    dédiée pour les centres d'une administration (trié par
 *    `code ASC`, paginée par curseur). Utilisée par le formulaire de
 *    rattachement fiscal (`GET /reference/tax-centres/authority/:id`).
 *
 * ⚠️ **Conventions de retour** :
 *    - `findById` → `TaxCentreResponse` (404 si absent)
 *    - `findByAuthorityAndCode` → `TaxCentreResponse | null`
 *      (**pas de throw** — usage interne)
 *    - `findByAuthority` → `{ items, nextCursor }` (jamais de throw)
 *    - `list` → `{ items, count }` (jamais de throw — pas de
 *      `nextCursor`, voir note ci-dessus)
 *    - `create` → `TaxCentreResponse` (le repo jette 23505 → 409 /
 *      23503 → 400 — pas de pré-check applicatif)
 *    - `update` → `TaxCentreResponse` (404 si absent)
 *    - `delete` → `void` (404 si absent, 409 si FK bloque — contrôleur
 *      fera `@HttpCode(204)`)
 *
 * Dépend de :
 *   - `./tax-centres.repository.ts` (`findById`,
 *     `findByAuthorityAndCode`, `findByAuthority`, `list`, `create`,
 *     `update`, `delete`)
 *   - `./tax-centres.dto.ts` (`TaxCentreResponse`,
 *     `ListTaxCentresResponseDto`, `ListTaxCentresQuery`,
 *     `CreateTaxCentreDto`, `UpdateTaxCentreDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext` — porte `userId` pour la RLS)
 *
 * Ressources DB touchées : `tax_centres` (via repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`, `0057_organization_authorites`
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateTaxCentreDto,
  FindTaxCentresByAuthorityQuery,
  ListTaxCentresQuery,
  ListTaxCentresResponseDto,
  TaxCentreResponse,
  TaxCentresByAuthorityResponseDto,
  UpdateTaxCentreDto,
} from './tax-centres.dto';
import {
  TaxCentresRepository,
  type TaxCentresRow,
} from './tax-centres.repository';

@Injectable()
export class TaxCentresService {
  private readonly logger = new Logger(TaxCentresService.name);

  constructor(private readonly repo: TaxCentresRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un centre fiscal par son UUID (PK).
   *
   * Utilisé par `GET /reference/tax-centres/:id` (SessionGuard-only) et
   * par les validateurs de rattachement fiscal
   * (`organization_authorities.centre_id`).
   *
   * @param ctx Contexte tenant
   * @param id  UUID du centre (server-generated)
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `tax_centres.not_found`) si
   *         l'identifiant n'existe pas
   */
  async findById(ctx: RequestContext, id: string): Promise<TaxCentreResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Cherche un centre par son couple unique composite
   * `(authorityId, code)`.
   *
   * ⚠️ **Retourne `null` (pas de 404)** — méthode de lookup **interne**
   *    (seed scripts, tests d'intégration, migration). Elle doit
   *    distinguer « absent » (retourner null pour insérer) de « erreur
   *    DB » (propager l'exception). Cette méthode N'EST PAS exposée
   *    par une route HTTP directe — le seed script l'appelle
   *    directement.
   *
   *    Les routes HTTP utilisent `findById` (404) ou `findByAuthority`
   *    (tableau).
   *
   * @param ctx         Contexte tenant
   * @param authorityId UUID de l'administration fiscale parente
   * @param code        Code technique du centre (snake_case, ex.
   *                    `cge_douala`)
   * @returns Le DTO si trouvé, `null` sinon
   */
  async findByAuthorityAndCode(
    ctx: RequestContext,
    authorityId: string,
    code: string,
  ): Promise<TaxCentreResponse | null> {
    const row = await this.repo.findByAuthorityAndCode(ctx, authorityId, code);
    return row ? this.toResponse(row) : null;
  }

  /**
   * Liste paginée des centres d'une administration, triés par `code ASC`.
   *
   * Utilisé par `GET /reference/tax-centres/authority/:authorityId`
   * (SessionGuard-only) — le formulaire de rattachement fiscal affiche
   * les centres de l'administration sélectionnée.
   *
   * ⚠️ **Aucun throw** — un tableau vide est un résultat valide (pas
   *    de centre pour cette administration → config error côté admin,
   *    mais pas 404).
   *
   * @param ctx         Contexte tenant
   * @param authorityId UUID de l'administration fiscale parente
   * @returns `{ items, nextCursor }`; le curseur est null sur la dernière page
   */
  async findByAuthority(
    ctx: RequestContext,
    authorityId: string,
    query: FindTaxCentresByAuthorityQuery = { limit: 50 },
  ): Promise<TaxCentresByAuthorityResponseDto> {
    const { rows, nextCursor } = await this.repo.findByAuthority(
      ctx,
      authorityId,
      query,
    );
    return { items: rows.map((r) => this.toResponse(r)), nextCursor };
  }

  /**
   * Liste plafonnée avec filtres (admin ou public authentifié).
   *
   * Filtres :
   *   - `authorityId` — restreindre à une administration
   *   - `isActive` — centres actifs uniquement
   *
   * ⚠️ **Pas de pagination keyset globale** — cette table n'a pas de
   *    `created_at`. Le repo retourne TOUS les résultats filtrés avec
   *    un plafond de sécurité (`limit` défaut 200, max 500). Le service
   *    expose `{ items, count }` (pas de `nextCursor`). Pour un volume
   *    important, utiliser `findByAuthority` pour la pagination scoped
   *    à une administration.
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + limite (validés par Zod au contrôleur)
   * @returns `{ items, count }` — `count === items.length`
   */
  async list(
    ctx: RequestContext,
    query: ListTaxCentresQuery,
  ): Promise<ListTaxCentresResponseDto> {
    const rows = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      count: rows.length,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme uniquement — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau centre fiscal.
   *
   * ⚠️ **Conflits DB gérés par le filtre global** :
   *    - `(authorityId, code)` déjà existant → SQLSTATE 23505 →
   *      **409 Conflict**
   *    - `authorityId` inexistant dans `tax_authorities` → SQLSTATE
   *      23503 → **400/409**
   *
   * ⚠️ **`isActive` défaut DB `TRUE`** — un centre créé est
   *    **immédiatement sélectionnable** pour le rattachement fiscal.
   *    Pour préparer un centre non utilisable, passer `isActive: false`
   *    explicitement.
   *
   * @param ctx   Contexte tenant — `userId` requis (policy admin)
   * @param input Champs validés par `CreateTaxCentreSchema`
   * @returns Le DTO créé
   *
   * @throws ConflictException (409) si `(authorityId, code)` existe
   *         déjà (SQLSTATE 23505 mappé par le filtre global)
   * @throws BadRequestException (400) si `authorityId` invalide
   *         (SQLSTATE 23503)
   * @throws ForbiddenException (403) si l'appelant n'a pas de rôle
   *         plateforme actif (42501)
   */
  async create(
    ctx: RequestContext,
    input: CreateTaxCentreDto,
  ): Promise<TaxCentreResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Centre fiscal créé (id=${row.id}, authority=${row.authorityId}, ` +
        `code=${row.code}, active=${row.isActive}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement un centre fiscal (patch).
   *
   * ⚠️ **`authorityId` et `code` immuables** — exclus du
   *    `UpdateTaxCentreDto` par construction. Le client ne peut
   *    modifier que `name`, `category`, `city`, `isActive`.
   *
   * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
   *    retourne l'état courant SANS exécuter d'UPDATE inutile.
   *
   * ⚠️ **`category: null` / `city: null`** — passer `null`
   *    explicitement retire la valeur. Attention : un client qui
   *    envoie un body sans `category` ne la supprime PAS (patch
   *    partiel — `category` reste inchangée).
   *
   * ⚠️ **`isActive: false`** = soft-disable. Le centre reste visible
   *    sur les organisations existantes (FK
   *    `organization_authorities.centre_id`) mais n'est plus proposé aux
   *    nouvelles saisies.
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param id   UUID du centre à modifier (PK)
   * @param dto  Champs à modifier (validés par
   *             `UpdateTaxCentreSchema`)
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404, `tax_centres.not_found`) si
   *         l'identifiant n'existe pas
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateTaxCentreDto,
  ): Promise<TaxCentreResponse> {
    const row = await this.repo.update(ctx, id, dto);
    if (!row) throw this.notFound();
    this.logger.log(`Centre fiscal mis à jour (id=${id}, by=${ctx.userId})`);
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement un centre fiscal (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si le centre est référencé par au moins une
   *    ligne de `organization_authorities.centre_id` (composite
   *    `(centre_id, authority_id)`), le DELETE échoue avec
   *    SQLSTATE 23503 → **409 Conflict** via le filtre global.
   *
   *    En pratique, un centre seedé et utilisé est immortel. Pour
   *    "retirer" un centre d'usage, préférer
   *    `update({ isActive: false })` (soft-disable) — le centre reste
   *    visible sur les organisations existantes mais n'est plus
   *    proposé aux nouvelles.
   *
   * ⚠️ **Aucun retour de body** — `void` (204 No Content au
   *    contrôleur).
   *
   * @param ctx Contexte tenant — `userId` requis (policy admin)
   * @param id  UUID du centre à supprimer (PK)
   *
   * @throws NotFoundException (404, `tax_centres.not_found`) si
   *         l'identifiant n'existe pas
   * @throws ConflictException (409) si le centre est référencé
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, id);
    if (!deleted) throw this.notFound();
    this.logger.log(`Centre fiscal supprimé (id=${id}, by=${ctx.userId})`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de centre
   * fiscal. Centralisé pour ne pas dupliquer le format ProblemDetails
   * entre `findById`, `update` et `delete`.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Centre fiscal introuvable',
      status: 404,
      detail:
        'Aucun centre fiscal ne correspond à cet identifiant. Utiliser ' +
        'GET /reference/tax-centres pour la liste complète.',
      code: 'tax_centres.not_found',
    });
  }

  /**
   * Mapping exhaustif `TaxCentresRow → TaxCentreResponse`.
   *
   * Aucune colonne sensible sur cette table (référentiel public). Le
   * mapping est explicite (7 champs) pour garantir la type safety et
   * la cohérence avec les autres services du module.
   *
   * ⚠️ `category` / `city` : `string | null` préservé tel quel
   *    (pas de `?? ''` — sémantique `null` = absent, `''` = chaîne
   *    vide, différente pour le frontend).
   *
   * ⚠️ `isActive` : booléen strict (pas de cast string).
   *
   * ⚠️ Pas de `createdAt` — cette table n'a pas de colonne de date
   *    (référentiel pur, voir dictionnaire de données).
   */
  private toResponse(row: TaxCentresRow): TaxCentreResponse {
    return {
      id: row.id,
      authorityId: row.authorityId,
      code: row.code,
      name: row.name,
      category: row.category,
      city: row.city,
      isActive: row.isActive,
    };
  }
}

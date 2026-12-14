/**
 * Rôle : Règles métier du référentiel `tax_authorities` (feature
 * reference). Aucune requête SQL ici — tout est délégué à
 * `TaxAuthoritiesRepository`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - La lecture est ouverte à tout utilisateur authentifié (référentiel
 *      public — un client consulte les administrations disponibles pour
 *      le rattachement fiscal d'une organisation).
 *    - Les **écritures** (create / update / delete) sont réservées aux
 *      admins plateforme via `PlatformRoleGuard` (local `@UseGuards`) au
 *      niveau du contrôleur. La RLS de `tax_authorities` (policy
 *      `tax_authorities_platform_admin_write`) refuse l'écriture si
 *      `app.user_id()` n'a pas de rôle plateforme actif →
 *      `42501 insufficient_privilege` → **403** mappé par le filtre.
 *    Aucun `requireOrgId` — `ctx.organizationId = null` est attendu.
 *
 * ⚠️ **PK = `id` (UUID)** — contrairement à `countries` / `currencies`
 *    / `locales` où `code` est la PK. Cette table a un UUID
 *    server-generated ET un `code` unique séparé (stable technical
 *    code, snake_case, préfixé par pays). Le service expose **deux
 *    méthodes de lookup** :
 *      - `findById(id)` — utilisé par les routes HTTP (`GET /:id`)
 *      - `findByCode(code)` — utilisé par les seed scripts et les
 *        lookups cross-feature (`tax_rule_sets.authority_id` résolu
 *        par `authority_code`)
 *
 * ⚠️ **`code` et `countryCode` modifiables** — l’UUID reste la clé
 *    stable des références. Le code technique demeure globalement unique
 *    et le pays doit correspondre à un pays existant.
 *
 * ⚠️ **Pas de soft-disable** — contrairement à `countries` /
 *    `currencies` / `locales` qui ont `isEnabled`, cette table n'a pas
 *    de colonne de flag. La seule voie de retrait est le hard DELETE,
 *    qui échouera sur FK `ON DELETE NO ACTION` si l'administration est
 *    référencée (`organization_authorities.authority_id`,
 *    `tax_centres.authority_id`, `tax_rule_sets.authority_id`). En
 *    pratique, une administration seedée est immortelle.
 *
 * ⚠️ **`createdAt` (Date → ISO 8601)** — le driver `pg` retourne
 *    `created_at` comme `Date`. Le mapping `toResponse` le convertit en
 *    ISO 8601 (le DTO expose `createdAt: string`).
 *
 * ⚠️ **Conventions de retour** — identiques aux autres services du
 *    module :
 *    - `findById` / `findByCode` → `TaxAuthorityResponse` (404 si
 *      absent — message distinct selon id vs code)
 *    - `listByCountry` → `TaxAuthorityResponse[]` (jamais de throw)
 *    - `list` → `{ items, nextCursor }` (jamais de throw)
 *    - `create` → `TaxAuthorityResponse` (le repo jette 23505 → 409 /
 *      23503 → 400 — pas de pré-check applicatif)
 *    - `update` → `TaxAuthorityResponse` (404 si absent)
 *    - `delete` → `void` (404 si absent, 409 si FK bloque — contrôleur
 *      fera `@HttpCode(204)`)
 *
 * Dépend de :
 *   - `./tax-authorities.repository.ts` (`findById`, `findByCode`,
 *     `listByCountry`, `list`, `create`, `update`, `delete`)
 *   - `./tax-authorities.dto.ts` (`TaxAuthorityResponse`,
 *     `ListTaxAuthoritiesResponseDto`, `ListTaxAuthoritiesQuery`,
 *     `CreateTaxAuthorityDto`, `UpdateTaxAuthorityDto`,
 *     `TaxAuthorityKind`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext` — porte `userId` pour la RLS)
 *
 * Ressources DB touchées : `tax_authorities` (via repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`, `0057_organization_authorites`
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateTaxAuthorityDto,
  ListTaxAuthoritiesQuery,
  ListTaxAuthoritiesResponseDto,
  TaxAuthorityResponse,
  UpdateTaxAuthorityDto,
} from './tax-authorities.dto';
import {
  TaxAuthoritiesRepository,
  type TaxAuthoritiesRow,
} from './tax-authorities.repository';

@Injectable()
export class TaxAuthoritiesService {
  private readonly logger = new Logger(TaxAuthoritiesService.name);

  constructor(private readonly repo: TaxAuthoritiesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une administration fiscale par son UUID (PK).
   *
   * Utilisé par `GET /reference/tax-authorities/:id` (SessionGuard-only)
   * et par les validateurs de rattachement fiscal au moment de la
   * création d'une organisation (`organization_authorities.authority_id`).
   *
   * @param ctx Contexte tenant (RLS — `userId` requis pour la policy
   *            SELECT, même si `USING (TRUE)`)
   * @param id  UUID de l'administration (server-generated)
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `tax_authorities.not_found`) si
   *         l'identifiant n'existe pas
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<TaxAuthorityResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFoundBy('id');
    return this.toResponse(row);
  }

  /**
   * Retourne une administration fiscale par son code technique unique
   * global (ex. `cm_dgi`).
   *
   * Utilisé par :
   *   - Les seed scripts (`tax_rule_sets.authority_id` résolu depuis
   *     `authority_code`)
   *   - Les validateurs cross-feature (déterminer `country_code` à
   *     partir du préfixe code)
   *   - Les tests d'intégration
   *   - `GET /reference/tax-authorities/code/:code` (SessionGuard-only,
   *     dédié à la résolution par code sans exposer l'UUID)
   *
   * @param ctx  Contexte tenant
   * @param code Code technique (snake_case, ex. `cm_dgi`, `ga_dgi`)
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `tax_authorities.not_found`) si le
   *         code n'existe pas
   */
  async findByCode(
    ctx: RequestContext,
    code: string,
  ): Promise<TaxAuthorityResponse> {
    const row = await this.repo.findByCode(ctx, code);
    if (!row) throw this.notFoundBy('code');
    return this.toResponse(row);
  }

  /**
   * Liste les administrations fiscales d'un pays donné (toutes les
   * `kind` confondues — DGI, douanes, CNPS, trésor).
   *
   * Utilisé par `GET /reference/tax-authorities/country/:countryCode`
   * (SessionGuard-only) — le formulaire de rattachement fiscal affiche
   * uniquement les administrations du pays de l'organisation.
   *
   * Pas de pagination — un pays a typiquement 1 à 5 administrations.
   *
   * ⚠️ **Aucun throw** — un tableau vide est un résultat valide (pas
   *    d'administration enregistrée pour ce pays → config error côté
   *    admin, mais pas 404).
   *
   * @param ctx         Contexte tenant
   * @param countryCode Code pays ISO 3166-1 alpha-2 (2 lettres
   *                    majuscules)
   * @returns Tableau de DTOs (vide si aucun pays ne matche)
   */
  async listByCountry(
    ctx: RequestContext,
    countryCode: string,
  ): Promise<TaxAuthorityResponse[]> {
    const rows = await this.repo.listByCountry(ctx, countryCode);
    return rows.map((r) => this.toResponse(r));
  }

  /**
   * Liste paginée avec filtres (admin ou public authentifié).
   *
   * Filtres :
   *   - `countryCode` — restreindre à un pays
   *   - `kind` — restreindre à un type d'administration
   *
   * Tri : `createdAt DESC, id DESC` — curseur keyset opaque base64url
   * (encodé par `encodeCursor` côté repo).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide (pas de
   *    404).
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod au contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière
   *          page (ou si la page est vide)
   */
  async list(
    ctx: RequestContext,
    query: ListTaxAuthoritiesQuery,
  ): Promise<ListTaxAuthoritiesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme uniquement — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle administration fiscale.
   *
   * ⚠️ **Conflits DB gérés par le filtre global** :
   *    - `code` déjà existant → SQLSTATE 23505 → **409 Conflict**
   *    - `countryCode` inexistant dans `countries` → SQLSTATE 23503
   *      → **400/409** (traduit par le filtre global)
   *    - `kind` hors énumération → Zod a déjà validé (400)
   *
   * ⚠️ **Aucun défaut de flag** — pas d'`isEnabled` sur cette table.
   *    Une administration créée est **immédiatement utilisable** pour
   *    le rattachement fiscal. La seule façon de la "retirer" est le
   *    hard DELETE (impossible si référencée) — d'où l'importance de
   *    ne créer que des administrations réelles.
   *
   * @param ctx   Contexte tenant — `userId` requis (policy admin)
   * @param input Champs validés par `CreateTaxAuthoritySchema`
   * @returns Le DTO créé
   *
   * @throws ConflictException (409) si `code` existe déjà (SQLSTATE
   *         23505 mappé par le filtre global)
   * @throws BadRequestException (400) si `countryCode` invalide
   *         (SQLSTATE 23503)
   * @throws ForbiddenException (403) si l'appelant n'a pas de rôle
   *         plateforme actif (42501)
   */
  async create(
    ctx: RequestContext,
    input: CreateTaxAuthorityDto,
  ): Promise<TaxAuthorityResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Administration fiscale créée (id=${row.id}, code=${row.code}, ` +
        `country=${row.countryCode}, kind=${row.kind}, ` +
        `by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement une administration fiscale (patch).
   *
   * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
   *    retourne l'état courant SANS exécuter d'UPDATE inutile
   *    (sémantique PATCH idempotente).
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param id   UUID de l'administration à modifier (PK)
   * @param dto  Champs à modifier (validés par
   *             `UpdateTaxAuthoritySchema`)
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404, `tax_authorities.not_found`) si
   *         l'identifiant n'existe pas
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateTaxAuthorityDto,
  ): Promise<TaxAuthorityResponse> {
    const row = await this.repo.update(ctx, id, dto);
    if (!row) throw this.notFoundBy('id');
    this.logger.log(
      `Administration fiscale mise à jour (id=${id}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement une administration fiscale (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si l'administration est référencée par au
   *    moins une ligne des tables suivantes, le DELETE échoue avec
   *    SQLSTATE 23503 → **409 Conflict** via le filtre global :
   *    - `organization_authorities.authority_id`
   *    - `tax_centres.authority_id`
   *    - `tax_rule_sets.authority_id`
   *    - `declaration_cases.tax_authority_id`
   *
   *    En pratique, les 6 administrations CEMAC seedées sont
   *    référencées — leur suppression est impossible. Seules les
   *    administrations jamais utilisées peuvent être hard-deleted.
   *
   * ⚠️ **Pas de soft-disable** — contrairement à `countries` /
   *    `currencies` / `locales`, cette table n'a pas d'`isEnabled`.
   *    Une administration obsolète doit être DELETE (si possible) ou
   *    masquée côté UI via un flag applicatif (hors périmètre API).
   *
   * ⚠️ **Aucun retour de body** — `void` (204 No Content au
   *    contrôleur).
   *
   * @param ctx Contexte tenant — `userId` requis (policy admin)
   * @param id  UUID de l'administration à supprimer (PK)
   *
   * @throws NotFoundException (404, `tax_authorities.not_found`) si
   *         l'identifiant n'existe pas
   * @throws ConflictException (409) si l'administration est référencée
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, id);
    if (!deleted) throw this.notFoundBy('id');
    this.logger.log(
      `Administration fiscale supprimée (id=${id}, by=${ctx.userId})`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404.
   *
   * Le message diffère selon que la lookup était par `id` (route HTTP
   * `GET /:id`) ou par `code` (route HTTP `GET /code/:code` ou seed
   * script) — le client doit savoir quel identifiant est introuvable
   * pour corriger sa requête.
   */
  private notFoundBy(field: 'id' | 'code'): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Administration fiscale introuvable',
      status: 404,
      detail:
        field === 'id'
          ? 'Aucune administration fiscale ne correspond à cet ' +
            'identifiant. Utiliser GET /reference/tax-authorities ' +
            'pour la liste complète.'
          : 'Aucune administration fiscale ne correspond à ce code ' +
            'technique. Utiliser GET /reference/tax-authorities ' +
            'pour la liste complète.',
      code: 'tax_authorities.not_found',
    });
  }

  /**
   * Mapping exhaustif `TaxAuthoritiesRow → TaxAuthorityResponse`.
   *
   * Aucune colonne sensible sur cette table (référentiel public). Le
   * mapping est explicite (8 champs) pour garantir la type safety et
   * la cohérence avec les autres services du module.
   *
   * ⚠️ `createdAt` : `Date` → `string` ISO 8601 (via
   *    `.toISOString()`). Le DTO `TaxAuthorityResponse.createdAt` est
   *    typé `string`, pas `Date` — la conversion est obligatoire.
   *
   * ⚠️ `logoUrl` / `websiteUrl` : `string | null` préservé tel quel
   *    (pas de `?? ''` — sémantique `null` = absent, `''` = URL vide).
   *
   * ⚠️ `kind` : énumération `TaxAuthorityKind` préservée (pas de cast
   *    string générique).
   */
  private toResponse(row: TaxAuthoritiesRow): TaxAuthorityResponse {
    return {
      id: row.id,
      countryCode: row.countryCode,
      code: row.code,
      name: row.name,
      kind: row.kind,
      logoUrl: row.logoUrl,
      websiteUrl: row.websiteUrl,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

/**
 * Rôle : Règles métier du référentiel `countries` (feature reference).
 * Aucune requête SQL ici — tout est délégué à `CountriesRepository`.
 *
 * ⚠️ **Table globale plateforme-managed** :
 *    - La lecture est ouverte à tout utilisateur authentifié (référentiel
 *      public — un client peut voir les pays dans les formulaires).
 *    - Les **écritures** (create / update / delete) sont réservées aux
 *      admins plateforme via `PlatformRoleGuard` (local `@UseGuards`) au
 *      niveau du contrôleur. La RLS de `countries` (policy
 *      `countries_platform_admin_write`) refuse l'écriture si
 *      `app.user_id()` n'a pas de rôle plateforme actif →
 *      `42501 insufficient_privilege` → **403** mappé par le filtre.
 *
 * ⚠️ **Services exposent CRUD** — le module est **extensible** (le
 *    système doit permettre l'ajout de nouveaux pays via l'API admin).
 *    Le seed `0004_reference_data` charge les 6 pays CEMAC par défaut ;
 *    l'admin plateforme peut ajouter des pays supplémentaires (nouvelle
 *    juridiction, expansion géographique future).
 *
 * ⚠️ **Aucun `requireOrgId`** — cette table n'est PAS org-scoped
 *    (`ctx.organizationId` est `null` sur les routes `/reference/*`).
 *    Le `ctx.userId` suffit : il est lu par la RLS pour la policy
 *    admin plateforme. Une absence de `userId` (bug de câblage
 *    `SessionGuard`) serait rejetée par la RLS (42501 → 403), pas par
 *    un pré-check applicatif. Le service ne fait PAS de vérification
 *    explicite de `ctx.userId` — defense-in-depth inutile (la DB
 *    rejette déjà, et le `SessionGuard` garantit `userId` non null).
 *
 * ⚠️ **Conventions de retour** :
 *    - `findByCode` → `CountryResponse` (404 si absent)
 *    - `list` → `{ items, nextCursor }` (jamais de throw — liste vide OK)
 *    - `listEnabled` / `listCemac` → `CountryResponse[]` (jamais de
 *      throw — tableau vide OK, le frontend affiche « aucun pays
 *      activé » si nécessaire)
 *    - `create` → `CountryResponse` (le repo jette 23505 → 409 si
 *      conflit, 23503 → 400 si FK invalide — pas de pré-check
 *      applicatif, la DB est la source de vérité)
 *    - `update` → `CountryResponse` (404 si absent)
 *    - `delete` → `void` (404 si absent, 409 si FK bloque — le
 *      contrôleur fera `@HttpCode(204)`)
 *
 * ⚠️ **Mapping `toResponse`** — passage explicite champ par champ de
 *    `CountriesRow` vers `CountryResponse`. Aucune colonne sensible
 *    n'existe sur cette table, donc le mapping est mécanique. Il est
 *    néanmoins explicite (pas un spread) pour garantir que tout
 *    changement futur du DTO de réponse casse la compilation avant
 *    d'atteindre la prod.
 *
 * Dépend de :
 *   - `./countries.repository.ts` (`findByCode`, `list`, `listEnabled`,
 *     `listCemac`, `create`, `update`, `delete`)
 *   - `./countries.dto.ts` (`CountryResponse`, `ListCountriesResponseDto`,
 *     `ListCountriesQuery`, `CreateCountryDto`, `UpdateCountryDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext` — porte `userId` pour la RLS)
 *
 * Ressources DB touchées : `countries` (via repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`, `0024_organization_marketplace`
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CountryResponse,
  CreateCountryDto,
  ListCountriesQuery,
  ListCountriesResponseDto,
  UpdateCountryDto,
} from './countries.dto';
import { CountriesRepository, type CountriesRow } from './countries.repository';

@Injectable()
export class CountriesService {
  private readonly logger = new Logger(CountriesService.name);

  constructor(private readonly repo: CountriesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un pays par son code ISO 3166-1 alpha-2.
   *
   * Utilisé par `GET /reference/countries/:code` (SessionGuard-only),
   * et par les validateurs de pays (register, create-organization) qui
   * vérifient qu'un code correspond à un pays activé.
   *
   * ⚠️ **Pas de vérification `isEnabled`** ici — un admin peut vouloir
   *    consulter un pays désactivé (historique). L'appelant qui a besoin
   *    de restreindre aux pays activés doit soit filtrer côté service
   *    (`listEnabled`), soit vérifier `response.isEnabled` explicitement.
   *
   * @param ctx  Contexte tenant (RLS — `userId` requis pour la policy
   *             SELECT des pays, même publics — la policy est
   *             `USING (TRUE)` mais documentée pour l'audit)
   * @param code Code ISO 3166-1 alpha-2 (2 lettres majuscules)
   * @returns Le DTO complet du pays
   *
   * @throws NotFoundException (404, `countries.not_found`) si le code
   *         n'existe pas dans `countries`
   */
  async findByCode(
    ctx: RequestContext,
    code: string,
  ): Promise<CountryResponse> {
    const row = await this.repo.findByCode(ctx, code);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres (admin ou public authentifié).
   *
   * Filtres :
   *   - `isCemac` — pays membre de la CEMAC
   *   - `isOhada` — pays membre de l'OHADA
   *   - `isEnabled` — pays activé
   *   - `q` — recherche ILIKE sur `name_fr`/`name_en`
   *
   * Tri : `code ASC` (curseur keyset = dernier `code`).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide (pas de
   *    404). Le frontend affiche « aucun pays ne correspond aux
   *    filtres » si `items.length === 0`.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod au contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière
   *          page (ou si la page est vide)
   */
  async list(
    ctx: RequestContext,
    query: ListCountriesQuery,
  ): Promise<ListCountriesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste des pays **activés** (`is_enabled = TRUE`), triés par `code
   * ASC`.
   *
   * Utilisé par les endpoints publics (`GET /reference/countries/enabled`)
   * et par les validateurs de pays (register, create-organization).
   * Un pays désactivé ne peut pas être choisi à l'inscription.
   *
   * Pas de pagination — un référentiel pays activé < 50 lignes.
   *
   * ⚠️ **Aucun throw** — un tableau vide est un résultat valide (pas de
   *    pays activé — config error côté admin, mais pas 404).
   *
   * @param ctx Contexte tenant
   * @returns Tableau de DTOs (vide si aucun pays activé)
   */
  async listEnabled(ctx: RequestContext): Promise<CountryResponse[]> {
    const rows = await this.repo.listEnabled(ctx);
    return rows.map((r) => this.toResponse(r));
  }

  /**
   * Liste des pays **membres de la CEMAC** (`is_cemac = TRUE`), triés
   * par `code ASC`.
   *
   * Utilisé par la page marketing « zone CEMAC », par les rapports
   * régionaux, et par les règles fiscales CEMAC.
   *
   * ⚠️ **Aucun throw** — tableau vide si aucun pays CEMAC activé (ne
   *    devrait jamais arriver — le seed charge 6 pays, mais le repo
   *    peut retourner vide si un admin a désactivé tous les CEMAC).
   *
   * @param ctx Contexte tenant
   * @returns Tableau de DTOs (6 pays seedés par défaut)
   */
  async listCemac(ctx: RequestContext): Promise<CountryResponse[]> {
    const rows = await this.repo.listCemac(ctx);
    return rows.map((r) => this.toResponse(r));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme uniquement — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau pays.
   *
   * ⚠️ **Conflits DB gérés par le filtre global** (pas de pré-check
   *    applicatif — la DB est la source de vérité) :
   *    - `code` déjà existant → SQLSTATE 23505 → **409 Conflict**
   *    - `default_currency` inexistant → SQLSTATE 23503 → **400/409**
   *    - `default_locale` inexistant → SQLSTATE 23503 → **400/409**
   *
   * ⚠️ **Défauts du DTO Zod appliqués** — `isCemac`, `isOhada`,
   *    `isEnabled` ont `default(false)` dans `CreateCountrySchema`. Un
   *    nouveau pays créé est donc **désactivé par défaut** — il faut un
   *    `PATCH { isEnabled: true }` explicite pour l'activer. Ce
   *    comportement est volontaire (un pays fraîchement ajouté ne doit
   *    pas être immédiatement proposé aux utilisateurs sans validation
   *    admin).
   *
   * @param ctx   Contexte tenant — `userId` requis pour la policy
   *              `countries_platform_admin_write` (sinon 42501 → 403)
   * @param input Champs validés par `CreateCountrySchema`
   * @returns Le DTO du pays créé
   *
   * @throws ConflictException (409) si `code` existe déjà (SQLSTATE
   *         23505 mappé par le filtre global)
   * @throws BadRequestException (400) si une FK est invalide
   *         (`defaultCurrency`/`defaultLocale` inexistants)
   * @throws ForbiddenException (403) si l'appelant n'a pas de rôle
   *         plateforme actif (42501 mappé par le filtre global)
   */
  async create(
    ctx: RequestContext,
    input: CreateCountryDto,
  ): Promise<CountryResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Pays créé (code=${row.code}, name=${row.nameFr}, ` +
        `enabled=${row.isEnabled}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement un pays (patch).
   *
   * ⚠️ **`code` immuable** — exclu du `UpdateCountryDto` par
   *    construction. Le client ne peut pas changer la PK d'un pays
   *    existant. Pour changer un code, supprimer + recréer.
   *
   * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
   *    retourne l'état courant SANS exécuter d'UPDATE inutile
   *    (sémantique PATCH idempotente).
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code ISO du pays à modifier (PK, 2 lettres majuscules)
   * @param dto  Champs à modifier (validés par `UpdateCountrySchema`)
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404, `countries.not_found`) si le code
   *         n'existe pas
   * @throws ConflictException (409) si `code` changeait (impossible par
   *         construction) — ou si une FK invalide
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async update(
    ctx: RequestContext,
    code: string,
    dto: UpdateCountryDto,
  ): Promise<CountryResponse> {
    const row = await this.repo.update(ctx, code, dto);
    if (!row) throw this.notFound();
    this.logger.log(`Pays mis à jour (code=${code}, by=${ctx.userId})`);
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement un pays (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si le pays est référencé par au moins une
   *    ligne des tables suivantes, le DELETE échoue avec SQLSTATE
   *    23503 → **409 Conflict** via le filtre global :
   *    - `organizations.country_code`
   *    - `exchange_rates.base_currency` / `quote_currency` (indirect
   *      via `currencies`)
   *    - `users.locale` (indirect via `countries.default_locale`)
   *    - `business_parties.country_code`
   *    - `tax_authorities.country_code`
   *    - `identifier_schemes.country_code`
   *
   * ⚠️ **Préférer `update({ isEnabled: false })`** pour "retirer" un
   *    pays d'usage (soft-disable). Le hard DELETE n'est utile que pour
   *    les pays jamais utilisés (ajout par erreur, test).
   *
   * ⚠️ **Aucun retour de body** — `void` (204 No Content au contrôleur).
   *    Le client ne reçoit pas de payload, juste une confirmation HTTP.
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code ISO du pays à supprimer (PK)
   *
   * @throws NotFoundException (404, `countries.not_found`) si le code
   *         n'existe pas
   * @throws ConflictException (409) si le pays est référencé
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async delete(ctx: RequestContext, code: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, code);
    if (!deleted) throw this.notFound();
    this.logger.log(`Pays supprimé (code=${code}, by=${ctx.userId})`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de pays.
   * Centralisé pour ne pas dupliquer le format ProblemDetails entre
   * `findByCode`, `update` et `delete`.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Pays introuvable',
      status: 404,
      detail:
        'Aucun pays ne correspond à ce code ISO. Utiliser GET ' +
        '/reference/countries pour la liste complète.',
      code: 'countries.not_found',
    });
  }

  /**
   * Mapping exhaustif `CountriesRow → CountryResponse`.
   *
   * Aucune colonne sensible sur cette table (référentiel public). Le
   * mapping est explicite (champ par champ) pour :
   *   1. **Type safety** — si `CountryResponse` change, la compilation
   *      échoue ici avant la prod.
   *   2. **Documentation** — le mapper sert de référence visuelle pour
   *      les développeurs qui cherchent à savoir quelle colonne est
   *      exposée.
   *   3. **Cohérence** — même pattern que `OrganizationsService.toResponse`
   *      (pas un spread direct `{ ...row }`).
   *
   * ⚠️ Pas de conversion de Date → ISO string nécessaire — la table
   *    `countries` n'a aucune colonne `timestamptz` (référentiel pur).
   */
  private toResponse(row: CountriesRow): CountryResponse {
    return {
      code: row.code,
      nameFr: row.nameFr,
      nameEn: row.nameEn,
      phonePrefix: row.phonePrefix,
      defaultCurrency: row.defaultCurrency,
      defaultLocale: row.defaultLocale,
      timezone: row.timezone,
      logoUrl: row.logoUrl,
      isCemac: row.isCemac,
      isOhada: row.isOhada,
      isEnabled: row.isEnabled,
    };
  }
}

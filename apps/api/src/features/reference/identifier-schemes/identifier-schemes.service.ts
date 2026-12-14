/**
 * Rôle : Règles métier du référentiel `identifier_schemes` (feature
 * reference). Aucune requête SQL ici — tout est délégué à
 * `IdentifierSchemesRepository`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - La lecture est ouverte à tout utilisateur authentifié (référentiel
 *      public — un client consulte les schémas disponibles pour
 *      l'affichage des identifiants sur la fiche organisation).
 *    - Les **écritures** (create / update / delete) sont réservées aux
 *      admins plateforme via `PlatformRoleGuard` (local `@UseGuards`) au
 *      niveau du contrôleur. La RLS de `identifier_schemes` (policy
 *      `identifier_schemes_platform_admin_write`) refuse l'écriture si
 *      `app.user_id()` n'a pas de rôle plateforme actif →
 *      `42501 insufficient_privilege` → **403** mappé par le filtre.
 *    Aucun `requireOrgId` — `ctx.organizationId = null` est attendu.
 *
 * ⚠️ **PK = `code` (string, snake_case)** — comme `countries` /
 *    `currencies` / `locales`. Le path param du contrôleur est
 *    `:code`. Un code existe en un seul exemplaire globalement (pas
 *    de scope par pays — un schéma national porte son préfixe pays
 *    dans le code lui-même, ex. `cm_niu`).
 *
 * ⚠️ **`countryCode` nullable** — un schéma peut être **global**
 *    (`countryCode: null`, applicable à tous les pays — ex. `iban`,
 *    `swift`) ou **national** (`countryCode: 'CM'`, ex. `cm_niu`).
 *    Conséquence côté service :
 *      - `list({ countryCode: 'CM' })` filtre strictement sur
 *        `country_code = 'CM'` (les schémas globaux ne sont **pas**
 *        inclus — choix explicite du repo).
 *      - `listByCountry(ctx, 'CM')` retourne uniquement les schémas
 *        nationaux du Cameroun.
 *      - Pour obtenir TOUS les schémas (nationaux + globaux), appeler
 *        `list({})` sans filtre.
 *
 * ⚠️ **Invariant `formatRegex` / `formatConfirmed`** — CHECK DB
 *    `identifier_schemes_regex_needs_confirmation` :
 *    `format_regex IS NULL OR format_confirmed = TRUE`.
 *    **Cet invariant est appliqué par Zod** (`CreateIdentifierSchemeSchema.refine()`
 *    et `UpdateIdentifierSchemeSchema.refine()`) **au contrôleur**, PAS
 *    par le service. Le service se contente de transmettre le DTO au
 *    repo. Si un appel direct au repo (bypass du pipe) tente un
 *    `formatRegex` non null avec `formatConfirmed: false`, la DB
 *    rejette avec SQLSTATE 23514 → **409** via le filtre global.
 *    **Défense en profondeur** — pas de pré-check applicatif
 *    supplémentaire dans le service (Zod + DB suffisent).
 *
 * ⚠️ **Conventions de retour** — identiques aux autres services du
 *    module :
 *    - `findByCode` → `IdentifierSchemeResponse` (404 si absent)
 *    - `listByCountry` → `IdentifierSchemeResponse[]` (jamais de
 *      throw — tableau vide OK)
 *    - `list` → `{ items, nextCursor }` (jamais de throw)
 *    - `create` → `IdentifierSchemeResponse` (le repo jette 23505 →
 *      409 si conflit, 23503 → 400 si FK invalide — pas de pré-check)
 *    - `update` → `IdentifierSchemeResponse` (404 si absent)
 *    - `delete` → `void` (404 si absent, 409 si FK bloque — contrôleur
 *      fera `@HttpCode(204)`)
 *
 * ⚠️ **Mapping `toResponse`** — passage explicite champ par champ de
 *    `IdentifierSchemesRow` vers `IdentifierSchemeResponse` (7 champs
 *    dont `countryCode` nullable, `formatRegex` nullable, et
 *    `formatConfirmed` / `isEnabled` booléens). Le mapping explicite
 *    (pas un spread) garantit que tout changement futur du DTO de
 *    réponse casse la compilation avant la prod.
 *
 * Dépend de :
 *   - `./identifier-schemes.repository.ts` (`findByCode`, `list`,
 *     `listByCountry`, `create`, `update`, `delete`)
 *   - `./identifier-schemes.dto.ts` (`IdentifierSchemeResponse`,
 *     `ListIdentifierSchemesResponseDto`, `ListIdentifierSchemesQuery`,
 *     `CreateIdentifierSchemeDto`, `UpdateIdentifierSchemeDto`,
 *     `IdentifierSchemeKind`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext` — porte `userId` pour la RLS)
 *
 * Ressources DB touchées : `identifier_schemes` (via repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateIdentifierSchemeDto,
  IdentifierSchemeResponse,
  ListIdentifierSchemesQuery,
  ListIdentifierSchemesResponseDto,
  UpdateIdentifierSchemeDto,
} from './identifier-schemes.dto';
import {
  IdentifierSchemesRepository,
  type IdentifierSchemesRow,
} from './identifier-schemes.repository';

@Injectable()
export class IdentifierSchemesService {
  private readonly logger = new Logger(IdentifierSchemesService.name);

  constructor(private readonly repo: IdentifierSchemesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un schéma d'identifiant par son code technique.
   *
   * Utilisé par `GET /reference/identifier-schemes/:code`
   * (SessionGuard-only) et par les validateurs de saisie d'identifiant
   * d'organisation (`organization_identifiers.scheme_code`).
   *
   * ⚠️ **Pas de vérification `isEnabled`** ici — un admin peut vouloir
   *    consulter un schéma désactivé (historique, debug). L'appelant
   *    qui a besoin de restreindre aux schémas activés doit soit
   *    filtrer via `list({ isEnabled: true })`, soit vérifier
   *    `response.isEnabled` explicitement.
   *
   * @param ctx  Contexte tenant (RLS — `userId` requis pour la policy
   *             SELECT, même si `USING (TRUE)`)
   * @param code Code technique (snake_case, ex. `cm_niu`, `iban`)
   * @returns Le DTO complet du schéma
   *
   * @throws NotFoundException (404, `identifier_schemes.not_found`) si
   *         le code n'existe pas dans `identifier_schemes`
   */
  async findByCode(
    ctx: RequestContext,
    code: string,
  ): Promise<IdentifierSchemeResponse> {
    const row = await this.repo.findByCode(ctx, code);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres (admin ou public authentifié).
   *
   * Filtres :
   *   - `countryCode` — schémas d'un pays donné (⚠️ exclut les
   *                     schémas globaux `country_code = NULL`)
   *   - `kind` — type d'identifiant (`tax_id`, `company_registry`,
   *              `national_id`, `social_security`, `other`)
   *   - `isEnabled` — schémas activés
   *
   * Tri : `code ASC` (curseur keyset = dernier `code` brut — pas
   * d'encodage, la clé est déjà URL-safe).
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
    query: ListIdentifierSchemesQuery,
  ): Promise<ListIdentifierSchemesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste les schémas d'identifiant d'un pays donné (**nationaux
   * uniquement** — les schémas globaux `country_code = NULL` ne sont
   * PAS inclus).
   *
   * Utilisé par `GET /reference/identifier-schemes/country/:countryCode`
   * (SessionGuard-only) — le formulaire de saisie d'identifiant
   * d'organisation n'affiche que les schémas du pays de l'organisation
   * (plus les schémas globaux côté frontend si nécessaire).
   *
   * Pas de pagination — un pays a typiquement 2 à 6 schémas.
   *
   * ⚠️ **Aucun throw** — un tableau vide est un résultat valide (pas
   *    de schéma national pour ce pays → config error côté admin, mais
   *    pas 404).
   *
   * @param ctx         Contexte tenant
   * @param countryCode Code pays ISO 3166-1 alpha-2 (2 lettres
   *                    majuscules)
   * @returns Tableau de DTOs (vide si aucun schéma national pour ce
   *          pays)
   */
  async listByCountry(
    ctx: RequestContext,
    countryCode: string,
  ): Promise<IdentifierSchemeResponse[]> {
    const rows = await this.repo.listByCountry(ctx, countryCode);
    return rows.map((r) => this.toResponse(r));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme uniquement — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau schéma d'identifiant.
   *
   * ⚠️ **Conflits DB gérés par le filtre global** :
   *    - `code` déjà existant → SQLSTATE 23505 → **409 Conflict**
   *    - `countryCode` inexistant dans `countries` → SQLSTATE 23503
   *      → **400/409**
   *    - Invariant `formatRegex`/`formatConfirmed` violé (si le Zod
   *      pipe a été bypassé) → SQLSTATE 23514 → **409**
   *
   * ⚠️ **Défauts du DTO Zod appliqués** — `isEnabled` a
   *    `default(true)` dans `CreateIdentifierSchemeSchema` (comme
   *    `currencies` / `locales`, contrairement à `countries` qui
   *    défaut `false`). Un schéma créé est **immédiatement activé** —
   *    utilisable pour les nouvelles saisies.
   *
   * ⚠️ **`formatConfirmed` défaut `false`** — un schéma créé sans
   *    confirmation explicite (`formatConfirmed: true`) n'appliquera
   *    PAS de validation de format (saisie libre côté frontend). Le
   *    `formatRegex` doit être fourni ET `formatConfirmed: true` dans
   *    le même body pour activer la validation — sinon l'invariant
   *    `.refine()` du Zod pipe rejette (400) avant d'atteindre le
   *    service.
   *
   * ⚠️ **`countryCode` nullable** — pour créer un schéma **global**
   *    (ex. `iban`), passer `countryCode: null` (ou omettre le champ
   *    si le schéma Zod le permet). Pour un schéma national, passer un
   *    code pays existant.
   *
   * @param ctx   Contexte tenant — `userId` requis (policy admin)
   * @param input Champs validés par `CreateIdentifierSchemeSchema`
   * @returns Le DTO créé
   *
   * @throws ConflictException (409) si `code` existe déjà
   * @throws BadRequestException (400) si `countryCode` invalide
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async create(
    ctx: RequestContext,
    input: CreateIdentifierSchemeDto,
  ): Promise<IdentifierSchemeResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Schéma d'identifiant créé (code=${row.code}, ` +
        `country=${row.countryCode ?? 'global'}, kind=${row.kind}, ` +
        `formatConfirmed=${row.formatConfirmed}, ` +
        `enabled=${row.isEnabled}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement un schéma d'identifiant (patch).
   *
   * ⚠️ **`code` et `countryCode` immuables** — exclus du
   *    `UpdateIdentifierSchemeDto` par construction. Le client ne peut
   *    modifier que `kind`, `label`, `formatRegex`,
   *    `formatConfirmed`, `isEnabled`.
   *
   * ⚠️ **Invariant `formatRegex` / `formatConfirmed`** — enforcé par
   *    le Zod pipe (`UpdateIdentifierSchemeSchema.refine()`). Le
   *    client doit respecter les deux règles suivantes :
   *      - Si `formatRegex` est fourni (non null) → `formatConfirmed`
   *        DOIT être `true` dans le **même patch**.
   *      - Si `formatConfirmed` est `false` → `formatRegex` DOIT être
   *        explicitement `null` dans le **même patch** (effacer
   *        l'ancienne regex).
   *    Sans cette double fourniture, le `.refine()` rejette en 400
   *    avant d'atteindre le service.
   *
   * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
   *    retourne l'état courant SANS exécuter d'UPDATE inutile
   *    (sémantique PATCH idempotente).
   *
   * ⚠️ **`formatRegex: null` explicite (clear)** — passer `null` seul
   *    est accepté SI `formatConfirmed` est déjà `true` en base ET
   *    qu'on veut juste effacer la regex (garde le flag à `true` mais
   *    enlève la validation de format). Attention : si on passe
   *    `formatRegex: null` SANS passer `formatConfirmed`, le flag
   *    reste inchangé. Si on passe `formatConfirmed: false` sans
   *    `formatRegex: null`, le `.refine()` rejette.
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code technique du schéma à modifier (PK)
   * @param dto  Champs à modifier (validés par
   *             `UpdateIdentifierSchemeSchema` — le `.refine()`
   *             applique l'invariant `formatRegex ⇔ formatConfirmed`)
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404, `identifier_schemes.not_found`)
   *         si le code n'existe pas
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async update(
    ctx: RequestContext,
    code: string,
    dto: UpdateIdentifierSchemeDto,
  ): Promise<IdentifierSchemeResponse> {
    const row = await this.repo.update(ctx, code, dto);
    if (!row) throw this.notFound();
    this.logger.log(
      `Schéma d'identifiant mis à jour (code=${code}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement un schéma d'identifiant (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si le schéma est référencé par au moins une
   *    ligne des tables suivantes, le DELETE échoue avec SQLSTATE
   *    23503 → **409 Conflict** via le filtre global :
   *    - `organization_identifiers.scheme_code` (identifiants actifs
   *      d'organisations)
   *    - `business_parties.tax_identifier_scheme` (identifiants
   *      fiscaux de tiers)
   *
   *    En pratique, les 6 schémas seedés sont référencés dès qu'une
   *    organisation a saisi un identifiant — leur suppression est
   *    alors impossible. Seuls les schémas jamais utilisés peuvent
   *    être hard-deleted.
   *
   * ⚠️ **Préférer `update({ isEnabled: false })`** pour "retirer" un
   *    schéma d'usage (soft-disable — le schéma disparaît des
   *    propositions pour les nouvelles saisies, mais reste visible sur
   *    les identifiants existants).
   *
   * ⚠️ **Aucun retour de body** — `void` (204 No Content au
   *    contrôleur).
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code technique du schéma (PK)
   *
   * @throws NotFoundException (404, `identifier_schemes.not_found`)
   *         si le code n'existe pas
   * @throws ConflictException (409) si le schéma est référencé
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async delete(ctx: RequestContext, code: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, code);
    if (!deleted) throw this.notFound();
    this.logger.log(
      `Schéma d'identifiant supprimé (code=${code}, by=${ctx.userId})`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de schéma.
   * Centralisé pour ne pas dupliquer le format ProblemDetails entre
   * `findByCode`, `update` et `delete`.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: "Schéma d'identifiant introuvable",
      status: 404,
      detail:
        "Aucun schéma d'identifiant ne correspond à ce code technique. " +
        'Utiliser GET /reference/identifier-schemes pour la liste ' +
        'complète.',
      code: 'identifier_schemes.not_found',
    });
  }

  /**
   * Mapping exhaustif `IdentifierSchemesRow → IdentifierSchemeResponse`.
   *
   * Aucune colonne sensible sur cette table (référentiel public). Le
   * mapping est explicite pour garantir la type safety et
   * la cohérence avec les autres services du module.
   *
   * ⚠️ `countryCode` : `string | null` préservé tel quel (pas de
   *    `?? ''` — sémantique `null` = schéma global, `'CM'` = schéma
   *    national camerounais, très différent pour le frontend).
   *
   * ⚠️ `exampleValue` : `string | null` préservé tel quel; il s'agit
   *    d'un exemple fictif, jamais d'une valeur personnelle réelle.
   *
   * ⚠️ `formatRegex` : `string | null` préservé tel quel (pas de
   *    fallback — `null` signifie "pas de validation de format
   *    activée", sémantique différente de `''`).
   *
   * ⚠️ `formatConfirmed` / `isEnabled` : booléens stricts (pas de cast
   *    string `'true'`/`'false'`).
   */
  private toResponse(row: IdentifierSchemesRow): IdentifierSchemeResponse {
    return {
      code: row.code,
      countryCode: row.countryCode,
      authorityId: row.authorityId,
      logoUrl: row.logoUrl,
      authority: row.authority,
      kind: row.kind,
      label: row.label,
      exampleValue: row.exampleValue,
      formatRegex: row.formatRegex,
      formatConfirmed: row.formatConfirmed,
      isEnabled: row.isEnabled,
    };
  }
}

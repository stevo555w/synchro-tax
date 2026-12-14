/**
 * Rôle : Dépôt SQL de la table `business_parties` (feature accounting).
 * Seul point d'accès à la table depuis l'API. Toutes les requêtes
 * passent par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table ORG-SCOPED** — chaque tiers appartient à UNE organisation.
 *    RLS `business_parties_org_isolation` (migration 0011) filtre par
 *    `organization_id = ANY(app_organization_ids())`.
 *
 * ⚠️ **Deux modes de création** :
 *      - `create(ctx, organizationId, dto)` — **admin** crée un tiers
 *        sans compte (saisie manuelle, import, prospect). Force
 *        `signupSource = 'manual'`, `userId = null`, `invitedBy = null`,
 *        `signupAt = null`. Retourne la row complète.
 *      - `createForUser(ctx, input)` — **use-case** lie un compte à un
 *        tiers (via inscription landing/marketplace ou acceptation
 *        d'invitation). Le caller fournit `signupSource`, `invitedBy`,
 *        `signupAt` (implicite `now()`). Retourne la row minimale
 *        `{id, isCustomer, isSupplier}` — suffisant pour les use-cases
 *        consommateurs (RegisterForOrg, AcceptInvitation).
 *
 * ⚠️ **Soft-delete (`archived_at`)** — `archive()` positionne
 *    `archived_at = now()`. Opération terminale (aucun
 *    `unarchive` en V1). `list()` exclut les archivés par défaut
 *    (`includeArchived: false`). `findById()` retourne les archivés
 *    (le caller décide). `delete()` reste disponible pour un hard
 *    reset admin — bloqué par FK `accounting_entries_party_id_...`
 *    si référencé → 23503 → 409.
 *
 * ⚠️ **`findByOrgAndUser` — lookup portail** — retourne
 *    `{id, isCustomer, isSupplier}` pour les tiers **actifs** liés à
 *    un compte dans une org. Utilisé par `LoginByOrgUseCase`
 *    (détermination du flag `isCustomer` dans la session) et
 *    `AcceptInvitationUseCase` (anti-doublon). `archived_at IS NULL`
 *    est forcé (un tiers archivé n'est pas « déjà inscrit »).
 *
 * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — clé
 *    composite stable. Le curseur encode `{c: ISO, i: uuid}` en
 *    base64url. Index `business_parties_org_idx (organization_id)
 *    WHERE archived_at IS NULL` sert de hot path pour la liste
 *    par défaut.
 *
 * ⚠️ **Recherche `q`** — ILIKE sur `name`. L'index trigram
 *    `business_parties_name_trgm_idx` accélère les recherches par
 *    sous-chaîne. Le repo échappe `%` et `_` avant l'ILIKE.
 *
 * ⚠️ **Verrou optimiste V2 (optionnel)** :
 *      - `update(ctx, id, dto, expectedRowVersion?)` — si
 *        `expectedRowVersion` est fourni, le WHERE inclut
 *        `AND row_version = $N`. Si 0 rows → soit 404 (introuvable),
 *        soit 409 (version périmée). Le service distingue via
 *        `findById`.
 *      - Le trigger `business_parties_row_version` incrémente
 *        `row_version` à chaque UPDATE — le client lit la nouvelle
 *        valeur dans la réponse pour son cache/ETag.
 *
 * ⚠️ **FK `country_code` / `tax_identifier_scheme`** — si les codes
 *    référencés n'existent pas dans `countries` / `identifier_schemes`,
 *    SQLSTATE 23503 → 409 via le filtre. Le use-case peut pré-checker
 *    pour un message plus clair (rare).
 *
 * ⚠️ **`tax_identifier` UPPERCASE — enforced par DB** — le Zod
 *    `.toUpperCase()` normalise côté API. Si un appelant bypass le
 *    pipe, la contrainte `business_parties_niu_check` rejette →
 *    23514 → 422.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`, `encodeCursor`)
 *   - `./business-parties.dto.ts` (`ListBusinessPartiesQuery`,
 *     `CreateBusinessPartyDto`, `UpdateBusinessPartyDto`, `SignupSource`)
 *
 * Ressources DB touchées : `business_parties`.
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
 *   - `0024_organization_marketplace`
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateBusinessPartyDto,
  ListBusinessPartiesQuery,
  SignupSource,
  UpdateBusinessPartyDto,
} from './business-parties.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `business_parties` — projection exacte des
 * colonnes métier (camelCase). Aucun champ sensible.
 *
 * ⚠️ **Camel cases posés par `SELECT_COLUMNS`** — les `_snake_case`
 *    SQL sont mappés en `camelCase` via les alias `AS "nom"`.
 */
export interface BusinessPartiesRow {
  id: string;
  organizationId: string;
  name: string;
  isCustomer: boolean;
  isSupplier: boolean;
  phone: string | null;
  email: string | null;
  city: string | null;
  address: string | null;
  logoUrl: string | null;
  taxIdentifier: string | null;
  taxIdentifierScheme: string | null;
  countryCode: string | null;
  notes: string | null;
  userId: string | null;
  signupSource: SignupSource | null;
  invitedBy: string | null;
  signupAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
  rowVersion: number;
}

/**
 * Projection minimale `{id, isCustomer, isSupplier}` — utilisée par
 * `findByOrgAndUser` et `createForUser`.
 *
 * ⚠️ **Pourquoi minimal** — ces méthodes sont appelées par des
 *    use-cases (`LoginByOrgUseCase`, `AcceptInvitationUseCase`) qui
 *    n'ont besoin que de ces 3 champs. Réduire la projection évite
 *    de transporter des PII inutiles entre couches.
 */
export interface BusinessPartyMinimalRow {
  id: string;
  isCustomer: boolean;
  isSupplier: boolean;
}

/**
 * Colonnes sélectionnées par tous les SELECT **full**. Centralisé pour
 * garantir qu'on n'oublie pas une colonne.
 */
const SELECT_COLUMNS = `
  id,
  organization_id         AS "organizationId",
  name,
  is_customer             AS "isCustomer",
  is_supplier             AS "isSupplier",
  phone,
  email,
  city,
  address,
  logo_url                AS "logoUrl",
  tax_identifier          AS "taxIdentifier",
  tax_identifier_scheme   AS "taxIdentifierScheme",
  country_code            AS "countryCode",
  notes,
  user_id                 AS "userId",
  signup_source           AS "signupSource",
  invited_by              AS "invitedBy",
  signup_at               AS "signupAt",
  created_at              AS "createdAt",
  updated_at              AS "updatedAt",
  archived_at             AS "archivedAt",
  row_version             AS "rowVersion"
`;

/**
 * Projection minimale `{id, isCustomer, isSupplier}` pour les lookups
 * portail (`findByOrgAndUser` / `createForUser`).
 */
const SELECT_COLUMNS_MINIMAL = `
  id,
  is_customer  AS "isCustomer",
  is_supplier  AS "isSupplier"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `business_parties`.
 */
@Injectable()
export class BusinessPartiesRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un tiers par son UUID (PK).
   *
   * ⚠️ **Inclut les tiers archivés** — `WHERE id = $1` sans filtre sur
   *    `archived_at`. C'est volontaire : un `findById` retourne
   *    toujours l'état complet (le caller, typiquement un use-case qui
   *    a déjà un id et qui veut le contenu, décide s'il accepte un
   *    tiers archivé).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID du tiers
   * @returns La row complète, ou `null`
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<BusinessPartiesRow | null> {
    return this.queryOne<BusinessPartiesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM business_parties WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche le tiers **actif** lié à un compte utilisateur dans une
   * organisation donnée.
   *
   * ⚠️ **Projeté minimal** — `{id, isCustomer, isSupplier}`. Utilisé
   *    par :
   *      - `LoginByOrgUseCase` — détermination du flag `isCustomer`
   *        dans la session (portail client).
   *      - `AcceptInvitationUseCase` — anti-doublon avant acceptation.
   *
   * ⚠️ **`user_id IS NULL` (tiers sans compte) est EXCLU** — la
   *    requête filtre implicitement par `user_id = $2`.
   *
   * ⚠️ **`archived_at IS NULL` forcé** — un tiers archivé n'est pas
   *    « déjà inscrit ». Le user peut donc redemander une invitation
   *    (l'ancien tiers est mort, un nouveau sera créé).
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation
   * @param userId         UUID du compte
   * @returns La projection minimale, ou `null` si non liée
   */
  async findByOrgAndUser(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
  ): Promise<BusinessPartyMinimalRow | null> {
    return this.queryOne<BusinessPartyMinimalRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS_MINIMAL}
         FROM business_parties
        WHERE organization_id = $1
          AND user_id = $2
          AND archived_at IS NULL`,
      [organizationId, userId],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `(created_at DESC, id DESC)` — clé composite stable, alignée
   * sur l'index `business_parties_org_idx (organization_id)
   * WHERE archived_at IS NULL` pour le cas par défaut
   * (`includeArchived: false`).
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant (RLS filtre par `organization_id`)
   * @param query Filtres + pagination (validés par Zod côté contrôleur)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListBusinessPartiesQuery,
  ): Promise<{ rows: BusinessPartiesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    // ── Filtre archivés : exclure par défaut ────────────────────────
    if (query.includeArchived !== true) {
      where.push('archived_at IS NULL');
    }

    if (query.isCustomer !== undefined) {
      where.push(`is_customer = ${addParam(query.isCustomer)}`);
    }
    if (query.isSupplier !== undefined) {
      where.push(`is_supplier = ${addParam(query.isSupplier)}`);
    }
    if (query.hasUser !== undefined) {
      where.push(query.hasUser ? 'user_id IS NOT NULL' : 'user_id IS NULL');
    }
    if (query.q) {
      // Escape `%` et `_` pour éviter le pattern injection ILIKE.
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(`name ILIKE ${p} ESCAPE '\\'`);
    }
    if (query.countryCode) {
      where.push(`country_code = ${addParam(query.countryCode)}`);
    }

    // Pagination keyset (created_at, id) DESC.
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<BusinessPartiesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM business_parties
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — CREATE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un tiers **sans compte** (saisie manuelle admin).
   *
   * ⚠️ **Force `signupSource = 'manual'`, `userId = null`,
   *    `invitedBy = null`, `signupAt = null`** — le repo ne fait PAS
   *    confiance au client pour ces champs (traçabilité d'attribution).
   *
   * ⚠️ **`is_customer OR is_supplier`** — enforced par Zod
   *    (`.superRefine()`). Si bypass, CHECK DB → 23514 → 422.
   *
   * ⚠️ **`taxIdentifier` / `taxIdentifierScheme` pair** — même logique.
   *
   * ⚠️ **Unicité composite `(organizationId, userId)`** — non
   *    applicable ici (`userId = null`). Aucune collision possible
   *    avec `createForUser`.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation propriétaire
   * @param input          Champs validés par `CreateBusinessPartySchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    input: CreateBusinessPartyDto,
  ): Promise<BusinessPartiesRow> {
    const row = await this.queryOne<BusinessPartiesRow>(
      ctx,
      `INSERT INTO business_parties (
         organization_id, name, is_customer, is_supplier,
         phone, email, city, address, logo_url,
         tax_identifier, tax_identifier_scheme, country_code, notes,
         user_id, signup_source, invited_by, signup_at
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, $8, $9,
         $10, $11, $12, $13,
         NULL, 'manual', NULL, NULL
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        organizationId,
        input.name,
        input.isCustomer,
        input.isSupplier,
        input.phone ?? null,
        input.email ?? null,
        input.city ?? null,
        input.address ?? null,
        input.logoUrl ?? null,
        input.taxIdentifier ?? null,
        input.taxIdentifierScheme ?? null,
        input.countryCode ?? null,
        input.notes ?? null,
      ],
    );
    if (!row) {
      throw new Error('business_parties: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Crée un tiers **lié à un compte utilisateur** — appelé uniquement
   * par les use-cases d'inscription (`RegisterForOrgUseCase`) et
   * d'acceptation d'invitation (`AcceptInvitationUseCase`).
   *
   * ⚠️ **`signupSource` explicite** — le caller (use-case) fournit la
   *    valeur (`landing`, `marketplace`, `invitation`). Ce repo
   *    l'insère telle quelle (le caller est la source de vérité).
   *
   * ⚠️ **`signupAt = now()`** — timestamp serveur, jamais client.
   *
   * ⚠️ **Unicité active `(organizationId, userId)`** — une fiche
   *    archivée ne bloque pas une nouvelle inscription. En cas de
   *    requêtes concurrentes, la fiche active créée par la première
   *    requête est retournée à la seconde.
   *
   * ⚠️ **`taxIdentifier` / `taxIdentifierScheme` non renseignés ici**
   *    — un compte qui s'inscrit via landing/invitation n'a pas
   *    encore de NIU validé (l'admin le complètera via `update`).
   *
   * @param ctx   Contexte tenant (RLS : organizationIds doit inclure
   *              `input.organizationId`)
   * @param input Champs minimaux + attribution
   * @returns `{id, isCustomer, isSupplier}` — suffisant pour les
   *          use-cases consommateurs
   */
  async createForUser(
    ctx: TenantContext,
    input: {
      organizationId: string;
      userId: string;
      name: string;
      email: string | null;
      phone: string | null;
      isCustomer: boolean;
      isSupplier: boolean;
      signupSource: SignupSource;
      invitedBy: string | null;
    },
  ): Promise<BusinessPartyMinimalRow> {
    const row = await this.queryOne<BusinessPartyMinimalRow>(
      ctx,
      `INSERT INTO business_parties (
         organization_id, user_id, name, email, phone,
         is_customer, is_supplier,
         signup_source, invited_by, signup_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
       ON CONFLICT (organization_id, user_id)
         WHERE user_id IS NOT NULL AND archived_at IS NULL
       DO NOTHING
       RETURNING ${SELECT_COLUMNS_MINIMAL}`,
      [
        input.organizationId,
        input.userId,
        input.name,
        input.email,
        input.phone,
        input.isCustomer,
        input.isSupplier,
        input.signupSource,
        input.invitedBy,
      ],
    );
    if (row) return row;

    const existing = await this.findByOrgAndUser(
      ctx,
      input.organizationId,
      input.userId,
    );
    if (existing) return existing;

    throw new Error(
      'business_parties: INSERT sans RETURNING ni fiche active existante',
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — UPDATE / ARCHIVE / DELETE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement un tiers (patch).
   *
   * ⚠️ **Champs IMMUABLES exclus** — `id`, `organization_id`, `user_id`,
   *    `signup_source`, `invited_by`, `signup_at`, `created_at` ne sont
   *    JAMAIS dans le SET. Exclus du `UpdateBusinessPartyDto` par
   *    construction.
   *
   * ⚠️ **Verrou optimiste optionnel** — si `expectedRowVersion` est
   *    fourni, `AND row_version = $N` est ajouté au WHERE. Si 0 rows
   *    retournées, le service distingue 404 vs 409 via `findById`.
   *    Si absent, plain UPDATE (last-write-wins).
   *
   * ⚠️ **Body vide** — si aucun champ fourni (pas de SET), retourne
   *    l'état courant via `findById`. Sémantique PATCH idempotente.
   *
   * ⚠️ **`business_parties_has_role` — CHECK DB** — si `isCustomer` et
   *    `isSupplier` deviennent tous les deux `false`, la DB rejette
   *    (23514 → 422).
   *
   * ⚠️ **`business_parties_identifier_pair` — CHECK DB** — si un seul
   *    des `taxIdentifier` / `taxIdentifierScheme` change, la DB
   *    rejette (23514 → 422). Le service peut pré-valider.
   *
   * @param ctx                Contexte tenant (RLS)
   * @param id                 UUID du tiers à modifier
   * @param dto                Champs validés par `UpdateBusinessPartySchema`
   * @param expectedRowVersion Si fourni, verrou optimiste (WHERE ... AND row_version = $N)
   * @returns La ligne mise à jour, ou `null` si introuvable / version
   *          périmée / body vide introuvable
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateBusinessPartyDto,
    expectedRowVersion?: number,
  ): Promise<BusinessPartiesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.name !== undefined) {
      sets.push(`name = ${addParam(dto.name)}`);
    }
    if (dto.isCustomer !== undefined) {
      sets.push(`is_customer = ${addParam(dto.isCustomer)}`);
    }
    if (dto.isSupplier !== undefined) {
      sets.push(`is_supplier = ${addParam(dto.isSupplier)}`);
    }
    if (dto.phone !== undefined) {
      sets.push(`phone = ${addParam(dto.phone)}`);
    }
    if (dto.email !== undefined) {
      sets.push(`email = ${addParam(dto.email)}`);
    }
    if (dto.city !== undefined) {
      sets.push(`city = ${addParam(dto.city)}`);
    }
    if (dto.address !== undefined) {
      sets.push(`address = ${addParam(dto.address)}`);
    }
    if (dto.logoUrl !== undefined) {
      sets.push(`logo_url = ${addParam(dto.logoUrl)}`);
    }
    if (dto.taxIdentifier !== undefined) {
      sets.push(`tax_identifier = ${addParam(dto.taxIdentifier)}`);
    }
    if (dto.taxIdentifierScheme !== undefined) {
      sets.push(`tax_identifier_scheme = ${addParam(dto.taxIdentifierScheme)}`);
    }
    if (dto.countryCode !== undefined) {
      sets.push(`country_code = ${addParam(dto.countryCode)}`);
    }
    if (dto.notes !== undefined) {
      sets.push(`notes = ${addParam(dto.notes)}`);
    }

    if (sets.length === 0) {
      // Body vide — retourne l'état courant sans UPDATE.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);
    let where = `WHERE id = ${idParam}`;

    if (expectedRowVersion !== undefined) {
      const vParam = addParam(expectedRowVersion);
      where += ` AND row_version = ${vParam}`;
    }

    return this.queryOne<BusinessPartiesRow>(
      ctx,
      `UPDATE business_parties
          SET ${sets.join(', ')}
        ${where}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Archive un tiers (soft-delete).
   *
   * ⚠️ **`WHERE archived_at IS NULL`** — idempotence SQL : un second
   *    appel retourne `null` (déjà archivé). Le service distingue 404
   *    (introuvable) de 409 (déjà archivé) via `findById`.
   *
   * ⚠️ **Terminale** — aucun `unarchive` en V1. Un tiers archivé
   *    reste en base (FK historiques), mais est exclu de `list` par
   *    défaut. Sa réactivation nécessite un ticket admin + UPDATE
   *    manuel en base (pas d'API).
   *
   * @param ctx Contexte tenant
   * @param id  UUID du tiers
   * @returns La ligne archivée (`archived_at` renseigné), ou `null`
   *          si introuvable / déjà archivée
   */
  async archive(
    ctx: TenantContext,
    id: string,
  ): Promise<BusinessPartiesRow | null> {
    return this.queryOne<BusinessPartiesRow>(
      ctx,
      `UPDATE business_parties
          SET archived_at = now()
        WHERE id = $1
          AND archived_at IS NULL
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /**
   * Supprime **définitivement** un tiers (hard DELETE).
   *
   * ⚠️ **Usage très rare** — préférer `archive()`. Ce DELETE est
   *    prévu pour un hard reset admin (tiers créé par erreur, jamais
   *    référencé par une facture / écriture / déclaration).
   *
   * ⚠️ **FK bloquante** — si le tiers est référencé par
   *    `accounting_entries.party_id`,
   *    `invoices.party_id_organization_id_fkey`,
   *    `customer_advances.party_id_organization_id_fkey`, ou tout
   *    autre FK composite NO ACTION, le DELETE échoue avec SQLSTATE
   *    23503 → **409** via le filtre. Aucune alternative (pas de
   *    bypass) — c'est par design (intégrité référentielle).
   *
   * @param ctx Contexte tenant
   * @param id  UUID du tiers
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM business_parties WHERE id = $1`,
      [id],
    );
    return count > 0;
  }
}

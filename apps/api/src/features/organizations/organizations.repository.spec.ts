/**
 * Rôle : Tests unitaires de `OrganizationsRepository` — **dépôt SQL
 * canonique unique** de `organizations`, `v_public_organizations` et
 * `v_public_catalog_items`. Les 3 helpers (`query`, `queryOne`,
 * `queryOneAsSystem`) sont espionnés — aucune connexion DB, aucun
 * réseau.
 *
 * ⚠️ **Périmètre consolidé — spec unique** — couvre à la fois les
 *    méthodes **admin** (profil fiscal, branding, publication, curation,
 *    soft-close) ET les méthodes **publiques** (marketplace via
 *    `v_public_organizations` + `v_public_catalog_items`). Les anciennes
 *    `listPlatformOrgs` (fusionnée dans `list`) et `update` (curation,
 *    remplacée par `updateFeature`) n'existent plus — anti-régression
 *    testée.
 *
 * ⚠️ **Stratégie harness — 3 mocks indépendants** :
 *    - `query(ctx, sql, params)` → SELECT multi-rows (listings, JOIN
 *      memberships, catalogue). Retourne `[]` par défaut.
 *    - `queryOne(ctx, sql, params)` → SELECT 1 row, INSERT/UPDATE ...
 *      RETURNING. Retourne `null` par défaut (mocké par test pour les
 *      happy paths).
 *    - `queryOneAsSystem(sql, params)` → bypass RLS (`findByIdSystem`
 *      uniquement). **PAS de `ctx`** — signature différente des deux
 *      autres. Retourne `null` par défaut.
 *
 *    Chaque test mock la valeur de retour via `.mockResolvedValue(...)`
 *    puis vérifie (a) que le bon helper a été appelé (query vs
 *    queryOne vs queryOneAsSystem), (b) le SQL construit, (c) les
 *    params envoyés (ordre + values), (d) le retour mappé (pagination,
 *    nextCursor, etc.).
 *
 * ⚠️ **Pas d'intégration DB** — les erreurs PostgreSQL (23505 unique
 *    violation, 23503 FK violation, 23514 CHECK violation) NE SONT PAS
 *    testées ici. Elles remontent au service (traduites en codes
 *    stables) ou au filtre global (`SQLSTATE_TO_HTTP`). Couverture
 *    d'intégration dans les tests e2e.
 *
 * ⚠️ **Curseurs — 2 formats distincts** :
 *    - **`(created_at DESC, id DESC)`** — `list` (admin unifié) +
 *      `listStaffForUser` (pas de pagination). Curseur standard via
 *      `buildCursorClause` / `encodeCursor` (helpers de
 *      `common/pagination/cursor.ts`). Format base64url `{createdAt,
 *      id}`.
 *    - **`(is_featured DESC, sort_order ASC, id ASC)`** mixed-direction
 *      — `listPublic` uniquement. Curseur local via
 *      `encodeOrganizationCursor` / `decodeOrganizationCursor` (helpers
 *      module-level exportés). Format base64url `{f, so, i}`.
 *
 * ⚠️ **Couverture exhaustive — ~74 tests** :
 *
 *    **ADMIN — LECTURE (23 tests)** :
 *    - `findById` (2) — happy, absent.
 *    - `findByIdSystem` (3) — bypass RLS vérifié (`queryOneAsSystem`
 *      appelé ; `query`/`queryOne` PAS), happy, absent.
 *    - `findBySlug` (3) — happy (SELECT complet), absent, filtre
 *      `closed_at IS NULL` présent.
 *    - `list` (13) — aucun filtre (`WHERE closed_at IS NULL`),
 *      `includeClosed=true` (pas de filtre), `kind` (cast
 *      `::organization_kind`), `verificationStatus` (cast
 *      `::verification_status`), `countryCode`, `isPublished=false`
 *      (filtre explicite — pas undefined), `isFeatured=true`,
 *      `q` (ILIKE 5 colonnes — COALESCE trade/legal, legal_name,
 *      trade_name, sector, slug), `q` escape `%`/`_`, `cursor` (clause
 *      keyset), `hasMore=false` (nextCursor null), `hasMore=true`
 *      (nextCursor encodé), vide.
 *    - `listStaffForUser` (2) — jointure memberships + status active,
 *      vide.
 *
 *    **PUBLIC MARKETPLACE — LECTURE (18 tests)** :
 *    - `listPublic` (11) — aucun filtre (ORDER BY mixed-direction),
 *      `countryCode`, `featured=true` (`WHERE is_featured = TRUE`),
 *      `featured=false` (pas de filtre), `search` (escape), `cursor`
 *      featured=true (clause mixed-direction), `cursor` featured=false,
 *      `cursor` malformé (traité comme absent), pagination (nextCursor
 *      3-tuple décodable), dernière page (nextCursor null), vide.
 *    - `findPublicBySlug` (2) — happy (SELECT details), absent.
 *    - `findPublicBySlugForLookup` (2) — happy (SELECT minimal),
 *      absent.
 *    - `listCatalogItemsForOrg` (3) — happy (ORDER BY 3 critères),
 *      vide, limit transmis.
 *
 *    **ADMIN — ÉCRITURE (23 tests)** :
 *    - `create` (3) — happy (params ordonnés), défaut
 *      `fiscalYearStartMonth=1`, throws si RETURNING vide.
 *    - `update` (5) — happy (SET partiel), plusieurs champs (ordre
 *      `PROFILE_COLUMNS`), patch vide → `findById`, org fermée →
 *      `null` (WHERE `closed_at IS NULL`), whitelist stricte (champs
 *      hors `PROFILE_COLUMNS` ignorés).
 *    - `updateBranding` (5) — happy (slug + logo), thème JSONB, slug
 *      null accepté (dépublication), patch vide → `findById`, org
 *      fermée → `null`.
 *    - `setMarketplacePublished` (3) — publish + isFeatured + sortOrder
 *      (défauts appliqués si fournis), défauts NON appliqués si
 *      `undefined` (curation préservée — fix dette V0), org fermée →
 *      `null`.
 *    - `updateFeature` (4) — isFeatured seul, sortOrder seul, les deux
 *      combinés, sets vide → `findById` (défensif — si un appelant
 *      contourne le `.refine()` Zod).
 *    - `softClose` (3) — happy (SET closed_*), org déjà fermée →
 *      `null`, `closedReason` null préservé.
 *
 *    **CURSOR HELPERS (7 tests)** :
 *    - `encodeOrganizationCursor` (2) — encode 3-tuple, roundtrip avec
 *      decode.
 *    - `decodeOrganizationCursor` (5) — happy, undefined, base64
 *      invalide, JSON invalide, shape invalide (mauvais type).
 *
 *    **Anti-régression (3 tests)** :
 *    - `listPlatformOrgs` N'EXISTE PLUS (fusionnée dans `list`).
 *    - `updateFeature` existe (méthode dédiée curation).
 *    - Helpers cursor exportés (module-level).
 *
 * Dépend de :
 *   - `./organizations.repository.ts` (`OrganizationsRepository`,
 *     `OrganizationsRow`, `PublicOrganizationRow`,
 *     `PublicOrganizationDetailsRow`, `PublicOrganizationLookupRow`,
 *     `PublicCatalogItemForOrgRow`, `encodeOrganizationCursor`,
 *     `decodeOrganizationCursor`)
 *   - `./organizations.dto.ts` (`ListOrganizationsQuery`,
 *     `ListMarketplaceOrganizationsQuery`, `UpdateOrganizationDto`,
 *     `UpdateOrganizationBrandingDto`, `UpdateFeatureDto`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `vitest` (`describe`, `it`, `expect`, `vi`, `beforeEach`)
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0013_cemac_multicountry`
 *   - `0021_rls_supabase_hardening`
 *   - `0024_organization_marketplace`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../database/tenant-context';
import {
  OrganizationsRepository,
  decodeOrganizationCursor,
  encodeOrganizationCursor,
  type OrganizationsRow,
  type PublicCatalogItemForOrgRow,
  type PublicOrganizationDetailsRow,
  type PublicOrganizationLookupRow,
  type PublicOrganizationRow,
} from './organizations.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS — contexte + rows (admin + public)
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';

/** Contexte admin org-scoped (posé par `SessionGuard` + `OrganizationGuard`). */
function makeAdminCtx(): TenantContext {
  return { userId: USER_ID, organizationIds: [ORG_ID] };
}

/** Contexte `@Public()` — userId null, aucune org (RLS n'en dépend pas ici). */
function makePublicCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

/** Row `organizations` (admin) par défaut — surchargée par test. */
function makeOrgRow(
  overrides: Partial<OrganizationsRow> = {},
): OrganizationsRow {
  return {
    id: ORG_ID,
    kind: 'legal_entity',
    legalName: 'Acme SARL',
    tradeName: null,
    sector: null,
    countryCode: 'CM',
    region: null,
    city: null,
    address: null,
    baseCurrency: 'XAF',
    verificationStatus: 'to_complete',
    verifiedAt: null,
    requireDeclarationReview: false,
    createdBy: USER_ID,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    closedAt: null,
    closedBy: null,
    closedReason: null,
    taxAuthorityId: null,
    taxCentreId: null,
    fiscalYearStartMonth: 1,
    accountPlanId: null,
    rowVersion: 1,
    slug: null,
    logoUrl: null,
    coverUrl: null,
    websiteUrl: null,
    contactEmail: null,
    contactPhone: null,
    shortDescription: null,
    longDescription: null,
    loginHeroText: null,
    loginBackgroundUrl: null,
    theme: {},
    isMarketplacePublic: false,
    isFeatured: false,
    sortOrder: 0,
    marketplacePublishedAt: null,
    ...overrides,
  };
}

/** Row `v_public_organizations` — projection liste publique. */
function makePublicListRow(
  overrides: Partial<PublicOrganizationRow> = {},
): PublicOrganizationRow {
  return {
    id: ORG_ID,
    slug: 'acme-cm',
    displayName: 'Acme Distribution',
    logoUrl: 'https://cdn.guc.cm/logos/acme.png',
    coverUrl: 'https://cdn.guc.cm/covers/acme.jpg',
    shortDescription: 'Leader agroalimentaire au Cameroun',
    countryCode: 'CM',
    region: 'Centre',
    city: 'Yaoundé',
    isFeatured: false,
    sortOrder: 100,
    ...overrides,
  };
}

/** Row `v_public_organizations` — projection détails publique. */
function makePublicDetailsRow(
  overrides: Partial<PublicOrganizationDetailsRow> = {},
): PublicOrganizationDetailsRow {
  return {
    ...makePublicListRow(),
    longDescription: 'Description longue markdown',
    websiteUrl: 'https://www.acme.cm',
    contactEmail: 'contact@acme.cm',
    contactPhone: '+237655000000',
    theme: { primaryColor: '#2563eb' },
    loginHeroText: 'Bienvenue chez Acme',
    loginBackgroundUrl: 'https://cdn.guc.cm/bg/acme.jpg',
    marketplacePublishedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

/** Row `v_public_organizations` — projection lookup. */
function makePublicLookupRow(
  overrides: Partial<PublicOrganizationLookupRow> = {},
): PublicOrganizationLookupRow {
  return {
    id: ORG_ID,
    slug: 'acme-cm',
    displayName: 'Acme Distribution',
    logoUrl: 'https://cdn.guc.cm/logos/acme.png',
    coverUrl: 'https://cdn.guc.cm/covers/acme.jpg',
    legalName: 'Acme SARL',
    tradeName: 'Acme Distribution',
    sector: 'commerce',
    city: 'Douala',
    countryNameFr: 'Cameroun',
    countryNameEn: 'Cameroon',
    theme: { primaryColor: '#2563eb' },
    loginHeroText: 'Bienvenue chez Acme',
    loginBackgroundUrl: 'https://cdn.guc.cm/bg/acme.jpg',
    countryCode: 'CM',
    ...overrides,
  };
}

/** Row `v_public_catalog_items` — projection fiche org. */
function makeCatalogRow(
  overrides: Partial<PublicCatalogItemForOrgRow> = {},
): PublicCatalogItemForOrgRow {
  return {
    id: ITEM_ID,
    slug: 'tshirt-noir-m',
    name: 'T-shirt coton noir (M)',
    kind: 'product',
    unit: 'pièce',
    unitPrice: '12500.0000',
    currency: 'XAF',
    primaryImageUrl: 'https://cdn.guc.cm/items/tshirt.jpg',
    categoryCode: 'vetements',
    productTypeCode: 'tshirt',
    tags: ['coton', 'homme'],
    isFeatured: false,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS — 3 mocks indépendants (query, queryOne, queryOneAsSystem)
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  queryOneAsSystem: ReturnType<typeof vi.fn>;
  transactionQuery: ReturnType<typeof vi.fn>;
  repo: OrganizationsRepository;
}

function createHarness(): Harness {
  const transactionQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
  const runner = {
    run: vi.fn(
      (
        _ctx: TenantContext,
        fn: (q: { query: typeof transactionQuery }) => Promise<unknown>,
      ) => fn({ query: transactionQuery }),
    ),
  } as unknown as TenantContextRunner;
  const repo = new OrganizationsRepository(runner);

  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const queryOneAsSystem = vi.fn().mockResolvedValue(null);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (
    repo as unknown as { queryOneAsSystem: typeof queryOneAsSystem }
  ).queryOneAsSystem = queryOneAsSystem;

  return { query, queryOne, queryOneAsSystem, transactionQuery, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationsRepository', () => {
  let h: Harness;

  beforeEach(() => {
    h = createHarness();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  describe('ADMIN — LECTURE', () => {
    // ──────────────────────────────────────────────────────────────────────
    // findById
    // ──────────────────────────────────────────────────────────────────────

    describe('findById', () => {
      it('happy path — SELECT complet WHERE id = $1', async () => {
        const row = makeOrgRow();
        h.queryOne.mockResolvedValue(row);

        const result = await h.repo.findById(makeAdminCtx(), ORG_ID);

        expect(result).toEqual(row);
        const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
        expect(ctxArg).toEqual(makeAdminCtx());
        expect(sql).toContain('FROM organizations');
        expect(sql).toContain('WHERE id = $1');
        expect(params).toEqual([ORG_ID]);
        // query / queryOneAsSystem PAS appelés
        expect(h.query).not.toHaveBeenCalled();
        expect(h.queryOneAsSystem).not.toHaveBeenCalled();
      });

      it('absent → null', async () => {
        h.queryOne.mockResolvedValue(null);
        const result = await h.repo.findById(makeAdminCtx(), 'ghost');
        expect(result).toBeNull();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findByIdSystem
    // ──────────────────────────────────────────────────────────────────────

    describe('findByIdSystem', () => {
      it('bypass RLS — utilise queryOneAsSystem (PAS query ni queryOne)', async () => {
        h.queryOneAsSystem.mockResolvedValue(makeOrgRow());

        await h.repo.findByIdSystem(makeAdminCtx(), ORG_ID);

        expect(h.queryOneAsSystem).toHaveBeenCalledTimes(1);
        expect(h.query).not.toHaveBeenCalled();
        expect(h.queryOne).not.toHaveBeenCalled();
      });

      it('signature queryOneAsSystem = (sql, params) — PAS de ctx', async () => {
        h.queryOneAsSystem.mockResolvedValue(makeOrgRow());

        await h.repo.findByIdSystem(makePublicCtx(), ORG_ID);

        const [sql, params] = h.queryOneAsSystem.mock.calls[0];
        expect(sql).toContain('WHERE id = $1');
        expect(params).toEqual([ORG_ID]);
      });

      it('absent → null', async () => {
        h.queryOneAsSystem.mockResolvedValue(null);
        const result = await h.repo.findByIdSystem(makePublicCtx(), 'ghost');
        expect(result).toBeNull();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findBySlug
    // ──────────────────────────────────────────────────────────────────────

    describe('findBySlug', () => {
      it('happy path — WHERE slug = $1 AND closed_at IS NULL', async () => {
        const row = makeOrgRow({ slug: 'acme-cm' });
        h.queryOne.mockResolvedValue(row);

        const result = await h.repo.findBySlug(makeAdminCtx(), 'acme-cm');

        expect(result).toEqual(row);
        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('WHERE slug = $1');
        expect(sql).toContain('closed_at IS NULL');
        expect(params).toEqual(['acme-cm']);
      });

      it('absent → null', async () => {
        h.queryOne.mockResolvedValue(null);
        const result = await h.repo.findBySlug(makeAdminCtx(), 'ghost');
        expect(result).toBeNull();
      });

      it('filtre closed_at IS NULL explicite (org fermée non retournée)', async () => {
        h.queryOne.mockResolvedValue(null);
        await h.repo.findBySlug(makeAdminCtx(), 'closed-org');
        const [, sql] = h.queryOne.mock.calls[0];
        expect(sql).toContain('closed_at IS NULL');
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // list (unifié — admin + plateforme)
    // ──────────────────────────────────────────────────────────────────────

    describe('list', () => {
      it('aucun filtre → WHERE closed_at IS NULL + LIMIT N+1', async () => {
        h.query.mockResolvedValue([makeOrgRow()]);

        const { rows, nextCursor } = await h.repo.list(makeAdminCtx(), {
          limit: 50,
          includeClosed: false,
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('WHERE closed_at IS NULL');
        expect(sql).toContain('ORDER BY created_at DESC, id DESC');
        expect(sql).toContain('LIMIT $1');
        expect(params).toEqual([51]); // limit + 1
        expect(rows).toHaveLength(1);
        expect(nextCursor).toBeNull();
      });

      it('includeClosed=true → PAS de filtre closed_at', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: true,
        });

        const [, sql] = h.query.mock.calls[0];
        expect(sql).not.toContain('closed_at IS NULL');
      });

      it('kind → cast explicite ::organization_kind', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          kind: 'legal_entity',
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('kind = $1::organization_kind');
        expect(params).toEqual(['legal_entity', 11]);
      });

      it('verificationStatus → cast explicite ::verification_status', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          verificationStatus: 'verified',
        });

        const [, sql] = h.query.mock.calls[0];
        expect(sql).toContain('verification_status = $1::verification_status');
      });

      it('countryCode → clause = $n (pas de cast)', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          countryCode: 'CM',
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('country_code = $1');
        expect(params).toEqual(['CM', 11]);
      });

      it('isPublished=false → filtre explicite (PAS undefined → PAS de filtre)', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          isPublished: false,
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('is_marketplace_public = $1');
        expect(params).toContain(false);
      });

      it('isFeatured=true → filtre explicite', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          isFeatured: true,
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('is_featured = $1');
        expect(params).toContain(true);
      });

      it('q → ILIKE sur 5 colonnes + COALESCE trade/legal', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          q: 'acme',
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('COALESCE(trade_name, legal_name) ILIKE');
        expect(sql).toContain('legal_name ILIKE');
        expect(sql).toContain('trade_name ILIKE');
        expect(sql).toContain('sector ILIKE');
        expect(sql).toContain('slug ILIKE');
        expect(sql).toContain("ESCAPE '\\'");
        expect(params[0]).toBe('%acme%');
      });

      it('q avec % et _ → escape correct', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          q: '50%_off',
        });

        expect(h.query.mock.calls[0][2][0]).toBe('%50\\%\\_off%');
      });

      it('cursor → clause keyset buildCursorClause', async () => {
        h.query.mockResolvedValue([]);

        await h.repo.list(makeAdminCtx(), {
          limit: 10,
          includeClosed: false,
          cursor:
            'eyJjcmVhdGVkQXQiOiIyMDI2LTAxLTAxVDAwOjAwOjAwLjAwMFoiLCJpZCI6Im9yZy0xIn0',
        });

        const [, sql] = h.query.mock.calls[0];
        expect(sql).toContain('(created_at, id) <');
      });

      it('hasMore=false → nextCursor null', async () => {
        h.query.mockResolvedValue([makeOrgRow()]);

        const { nextCursor } = await h.repo.list(makeAdminCtx(), {
          limit: 50,
          includeClosed: false,
        });

        expect(nextCursor).toBeNull();
      });

      it('hasMore=true → nextCursor encodé (base64url)', async () => {
        const rows = [
          makeOrgRow({
            id: 'org-1',
            createdAt: new Date('2026-03-01T00:00:00Z'),
          }),
          makeOrgRow({
            id: 'org-2',
            createdAt: new Date('2026-02-01T00:00:00Z'),
          }),
          makeOrgRow({
            id: 'org-3',
            createdAt: new Date('2026-01-01T00:00:00Z'),
          }),
        ];
        h.query.mockResolvedValue(rows);

        const { rows: pageRows, nextCursor } = await h.repo.list(
          makeAdminCtx(),
          { limit: 2, includeClosed: false },
        );

        expect(pageRows).toHaveLength(2);
        expect(nextCursor).not.toBeNull();
        // Le curseur encode le dernier row RETOURNÉ (org-2)
        const decoded = JSON.parse(
          Buffer.from(nextCursor!, 'base64url').toString('utf-8'),
        );
        expect(decoded.id).toBe('org-2');
      });

      it('vide → rows=[], nextCursor=null', async () => {
        h.query.mockResolvedValue([]);

        const result = await h.repo.list(makeAdminCtx(), {
          limit: 50,
          includeClosed: false,
        });

        expect(result.rows).toEqual([]);
        expect(result.nextCursor).toBeNull();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // listStaffForUser
    // ──────────────────────────────────────────────────────────────────────

    describe('listStaffForUser', () => {
      it('JOIN organization_memberships + status active', async () => {
        h.query.mockResolvedValue([makeOrgRow()]);

        const result = await h.repo.listStaffForUser(makeAdminCtx(), USER_ID);

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('JOIN organization_memberships m');
        expect(sql).toContain("m.status = 'active'");
        expect(sql).toContain('m.user_id = $1');
        expect(sql).toContain('o.closed_at IS NULL');
        expect(params).toEqual([USER_ID]);
        expect(result).toHaveLength(1);
      });

      it('vide → []', async () => {
        h.query.mockResolvedValue([]);
        const result = await h.repo.listStaffForUser(makeAdminCtx(), 'ghost');
        expect(result).toEqual([]);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC MARKETPLACE — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  describe('PUBLIC MARKETPLACE — LECTURE', () => {
    // ──────────────────────────────────────────────────────────────────────
    // listPublic
    // ──────────────────────────────────────────────────────────────────────

    describe('listPublic', () => {
      it('aucun filtre → ORDER BY is_featured DESC, sort_order ASC, id ASC + LIMIT N+1', async () => {
        h.query.mockResolvedValue([]);

        const { nextCursor } = await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('FROM v_public_organizations');
        expect(sql).toContain(
          'ORDER BY is_featured DESC, sort_order ASC, id ASC',
        );
        expect(sql).toContain('LIMIT $1');
        expect(params).toEqual([21]);
        expect(nextCursor).toBeNull();
      });

      it('countryCode → WHERE country_code = $1', async () => {
        await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
          countryCode: 'CM',
        });
        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('country_code = $1');
        expect(params).toEqual(['CM', 21]);
      });

      it('featured=true → WHERE is_featured = TRUE', async () => {
        await h.repo.listPublic(makePublicCtx(), {
          featured: true,
          limit: 20,
        });
        const [, sql] = h.query.mock.calls[0];
        expect(sql).toContain('is_featured = TRUE');
      });

      it('featured=false → PAS de filtre is_featured', async () => {
        await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
        });
        const [, sql] = h.query.mock.calls[0];
        expect(sql).not.toContain('is_featured = TRUE');
      });

      it('search → ILIKE display_name (escape % et _)', async () => {
        await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
          search: 'acme_%',
        });
        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain(`display_name ILIKE $1 ESCAPE '\\'`);
        expect(params[0]).toBe('%acme\\_\\%%');
      });

      it('cursor featured=true → clause mixed-direction (is_featured < $1 OR ...)', async () => {
        const cursor = encodeOrganizationCursor(true, 50, ORG_ID);
        await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
          cursor,
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('is_featured < $1');
        expect(sql).toContain('is_featured = $1');
        expect(sql).toContain('(sort_order, id) > ($2, $3)');
        expect(params).toEqual([true, 50, ORG_ID, 21]);
      });

      it('cursor featured=false → même clause mixed-direction', async () => {
        const cursor = encodeOrganizationCursor(false, 100, ORG_ID);
        await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
          cursor,
        });

        const [, sql, params] = h.query.mock.calls[0];
        expect(sql).toContain('is_featured < $1');
        expect(sql).toContain('is_featured = $1');
        expect(params).toEqual([false, 100, ORG_ID, 21]);
      });

      it('cursor malformé → traité comme absent', async () => {
        await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
          cursor: 'invalid-base64-json',
        });
        const [, sql] = h.query.mock.calls[0];
        expect(sql).not.toContain('is_featured < $');
      });

      it('pagination → nextCursor encodé 3-tuple', async () => {
        const rows = Array.from({ length: 21 }, (_, i) =>
          makePublicListRow({
            id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
            isFeatured: i < 5,
            sortOrder: 100 + i,
          }),
        );
        h.query.mockResolvedValue(rows);

        const { rows: pageRows, nextCursor } = await h.repo.listPublic(
          makePublicCtx(),
          { featured: false, limit: 20 },
        );

        expect(pageRows).toHaveLength(20);
        expect(nextCursor).not.toBeNull();
        const decoded = JSON.parse(
          Buffer.from(nextCursor!, 'base64url').toString('utf-8'),
        );
        expect(decoded.f).toBe(pageRows[19].isFeatured);
        expect(decoded.so).toBe(pageRows[19].sortOrder);
        expect(decoded.i).toBe(pageRows[19].id);
      });

      it('dernière page → nextCursor null', async () => {
        h.query.mockResolvedValue([makePublicListRow()]);
        const { rows, nextCursor } = await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
        });
        expect(rows).toHaveLength(1);
        expect(nextCursor).toBeNull();
      });

      it('vide → rows=[], nextCursor=null', async () => {
        h.query.mockResolvedValue([]);
        const { rows, nextCursor } = await h.repo.listPublic(makePublicCtx(), {
          featured: false,
          limit: 20,
        });
        expect(rows).toEqual([]);
        expect(nextCursor).toBeNull();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findPublicBySlug
    // ──────────────────────────────────────────────────────────────────────

    describe('findPublicBySlug', () => {
      it('happy path — SELECT details WHERE slug = $1', async () => {
        const row = makePublicDetailsRow();
        h.queryOne.mockResolvedValue(row);

        const result = await h.repo.findPublicBySlug(
          makePublicCtx(),
          'acme-cm',
        );

        expect(result).toEqual(row);
        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('FROM v_public_organizations public_org');
        expect(sql).toContain('JOIN countries country');
        expect(sql).toContain("CASE WHEN org.kind = 'legal_entity'");
        expect(sql).toContain('WHERE public_org.slug = $1');
        // Colonnes details présentes
        expect(sql).toContain('long_description');
        expect(sql).toContain('login_hero_text');
        expect(sql).toContain('marketplace_published_at');
        // Colonnes admin ABSENTES
        expect(sql).not.toContain('kind::text');
        expect(sql).not.toContain('verification_status::text');
        expect(params).toEqual(['acme-cm']);
      });

      it('absent → null', async () => {
        h.queryOne.mockResolvedValue(null);
        const result = await h.repo.findPublicBySlug(makePublicCtx(), 'ghost');
        expect(result).toBeNull();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findPublicBySlugForLookup
    // ──────────────────────────────────────────────────────────────────────

    describe('findPublicBySlugForLookup', () => {
      it('happy path — SELECT minimal WHERE slug = $1', async () => {
        const row = makePublicLookupRow();
        h.queryOne.mockResolvedValue(row);

        const result = await h.repo.findPublicBySlugForLookup(
          makePublicCtx(),
          'acme-cm',
        );

        expect(result).toEqual(row);
        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('FROM v_public_organizations');
        expect(sql).toContain('WHERE public_org.slug = $1');
        // Colonnes minimales UNIQUEMENT
        expect(sql).toContain('theme');
        expect(sql).toContain('login_hero_text');
        expect(sql).not.toContain('long_description');
        expect(sql).not.toContain('contact_email');
        expect(params).toEqual(['acme-cm']);
      });

      it('absent → null', async () => {
        h.queryOne.mockResolvedValue(null);
        const result = await h.repo.findPublicBySlugForLookup(
          makePublicCtx(),
          'ghost',
        );
        expect(result).toBeNull();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // listCatalogItemsForOrg
    // ──────────────────────────────────────────────────────────────────────

    describe('listCatalogItemsForOrg', () => {
      it('happy path — WHERE organization_id = $1 + ORDER BY 3 critères', async () => {
        h.query.mockResolvedValue([
          makeCatalogRow({ isFeatured: true }),
          makeCatalogRow({ isFeatured: false }),
        ]);

        const result = await h.repo.listCatalogItemsForOrg(
          makePublicCtx(),
          ORG_ID,
          30,
        );

        const [ctxArg, sql, params] = h.query.mock.calls[0];
        expect(ctxArg).toEqual(makePublicCtx());
        expect(sql).toContain('FROM v_public_catalog_items');
        expect(sql).toContain('WHERE organization_id = $1');
        expect(sql).toContain(
          'ORDER BY is_featured DESC, created_at DESC, id DESC',
        );
        expect(sql).toContain('LIMIT $2');
        expect(params).toEqual([ORG_ID, 30]);
        expect(result).toHaveLength(2);
      });

      it('vide → []', async () => {
        h.query.mockResolvedValue([]);
        expect(
          await h.repo.listCatalogItemsForOrg(makePublicCtx(), ORG_ID, 30),
        ).toEqual([]);
      });

      it('limit transmis', async () => {
        h.query.mockResolvedValue([]);
        await h.repo.listCatalogItemsForOrg(makePublicCtx(), ORG_ID, 5);
        const [, , params] = h.query.mock.calls[0];
        expect(params[1]).toBe(5);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  describe('ADMIN — ÉCRITURE', () => {
    // ──────────────────────────────────────────────────────────────────────
    // create
    // ──────────────────────────────────────────────────────────────────────

    describe('create', () => {
      it('happy path — params ordonnés + défauts appliqués', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [makeOrgRow()], rowCount: 1 });

        await h.repo.create(makeAdminCtx(), {
          id: ORG_ID,
          kind: 'legal_entity',
          legalName: 'Acme SARL',
          countryCode: 'CM',
          baseCurrency: 'XAF',
          createdBy: USER_ID,
          authorities: [],
        });

        const [sql, params] = h.transactionQuery.mock.calls[0];
        expect(sql).toContain('INSERT INTO organizations');
        expect(sql).toContain('$2::organization_kind');
        expect(params).toEqual([
          ORG_ID,
          'legal_entity',
          'Acme SARL',
          null,
          null,
          'CM',
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          '{}',
          'XAF',
          USER_ID,
          1, // défaut fiscalYearStartMonth
          false, // défaut requireDeclarationReview
        ]);
      });

      it('persiste l’administration fiscale et le centre sélectionnés', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({
            rows: [{ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }],
            rowCount: 1,
          })
          .mockResolvedValueOnce({ rows: [makeOrgRow()], rowCount: 1 });

        await h.repo.create(makeAdminCtx(), {
          id: ORG_ID,
          kind: 'legal_entity',
          legalName: 'Acme SARL',
          countryCode: 'CM',
          baseCurrency: 'XAF',
          createdBy: USER_ID,
          authorities: [
            {
              authorityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              centreId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              isPrimary: true,
              identifiers: [],
              regimes: [],
            },
          ],
        });

        const [sql, params] = h.transactionQuery.mock.calls[1];
        expect(sql).toContain('INSERT INTO organization_authorities');
        expect(sql).toContain(
          '(organization_id, authority_id, centre_id, is_primary, registered_at)',
        );
        expect(params).toEqual([
          ORG_ID,
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          true,
          null,
        ]);
      });

      it('change l’autorité dans une transaction et libère l’identifiant primaire précédent', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [makeOrgRow()], rowCount: 1 });

        await h.repo.update(makeAdminCtx(), ORG_ID, {
          taxAuthorityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        });

        expect(h.transactionQuery).toHaveBeenCalledTimes(5);
        expect(h.transactionQuery.mock.calls[1][0]).toContain(
          'UPDATE organization_identifiers',
        );
        expect(h.transactionQuery.mock.calls[1][0]).toContain(
          'SET is_primary = false',
        );
        expect(h.transactionQuery.mock.calls[2][0]).toContain(
          "status = 'deregistered'",
        );
        expect(h.transactionQuery.mock.calls[3][0]).toContain(
          'INSERT INTO organization_authorities',
        );
      });

      it('fiscalYearStartMonth fourni → respecté', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [makeOrgRow()], rowCount: 1 });

        await h.repo.create(makeAdminCtx(), {
          id: ORG_ID,
          kind: 'individual',
          legalName: 'Amina Fotso',
          countryCode: 'CM',
          baseCurrency: 'XAF',
          createdBy: USER_ID,
          fiscalYearStartMonth: 4,
          authorities: [],
        });

        expect(h.transactionQuery.mock.calls[0][1][22]).toBe(4);
      });

      it('persiste le slug, le branding, le thème et le contrôle de déclaration', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [makeOrgRow()], rowCount: 1 });

        await h.repo.create(makeAdminCtx(), {
          id: ORG_ID,
          kind: 'legal_entity',
          legalName: 'Acme SARL',
          countryCode: 'CM',
          baseCurrency: 'XAF',
          createdBy: USER_ID,
          slug: 'acme-cm',
          logoUrl: 'https://cdn.example.cm/acme/logo.png',
          coverUrl: 'https://cdn.example.cm/acme/cover.jpg',
          longDescription: 'Description détaillée.',
          loginHeroText: 'Bienvenue chez Acme.',
          loginBackgroundUrl: 'https://cdn.example.cm/acme/login.jpg',
          theme: { primaryColor: '#2563eb' },
          requireDeclarationReview: true,
          authorities: [],
        });

        const [sql, params] = h.transactionQuery.mock.calls[0];
        expect(sql).toContain('slug, website_url');
        expect(sql).toContain('long_description, logo_url, cover_url');
        expect(sql).toContain('theme, base_currency');
        expect(params).toEqual([
          ORG_ID,
          'legal_entity',
          'Acme SARL',
          null,
          null,
          'CM',
          null,
          null,
          null,
          'acme-cm',
          null,
          null,
          null,
          null,
          'Description détaillée.',
          'https://cdn.example.cm/acme/logo.png',
          'https://cdn.example.cm/acme/cover.jpg',
          'Bienvenue chez Acme.',
          'https://cdn.example.cm/acme/login.jpg',
          JSON.stringify({ primaryColor: '#2563eb' }),
          'XAF',
          USER_ID,
          1,
          true,
        ]);
      });

      it('RETURNING vide → throws "INSERT sans RETURNING"', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [], rowCount: 0 });

        await expect(
          h.repo.create(makeAdminCtx(), {
            id: ORG_ID,
            kind: 'legal_entity',
            legalName: 'Acme SARL',
            countryCode: 'CM',
            baseCurrency: 'XAF',
            createdBy: USER_ID,
            authorities: [],
          }),
        ).rejects.toThrow(/INSERT sans RETURNING/);
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // update (profil fiscal)
    // ──────────────────────────────────────────────────────────────────────

    describe('update', () => {
      it('happy path — SET uniquement les champs fournis', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({
            rows: [makeOrgRow({ legalName: 'Acme SA' })],
            rowCount: 1,
          });

        const result = await h.repo.update(makeAdminCtx(), ORG_ID, {
          legalName: 'Acme SA',
        });

        expect(result?.legalName).toBe('Acme SA');
        const [sql, params] = h.transactionQuery.mock.calls[0];
        expect(sql).toContain('UPDATE organizations');
        expect(sql).toContain('legal_name = $1');
        expect(sql).not.toContain('trade_name');
        expect(sql).not.toContain('kind =');
        expect(sql).toContain('closed_at IS NULL');
        expect(params).toEqual(['Acme SA', ORG_ID]);
      });

      it('plusieurs champs → ordre selon PROFILE_COLUMNS', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [makeOrgRow()], rowCount: 1 });

        await h.repo.update(makeAdminCtx(), ORG_ID, {
          legalName: 'X',
          city: 'Yaoundé',
          fiscalYearStartMonth: 6,
        });

        const [sql, params] = h.transactionQuery.mock.calls[0];
        expect(sql).toContain('legal_name = $1');
        expect(sql).toContain('city = $2');
        expect(sql).toContain('fiscal_year_start_month = $3');
        expect(params).toEqual(['X', 'Yaoundé', 6, ORG_ID]);
      });

      it('patch vide {} → appelle findById (pas UPDATE)', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow());

        await h.repo.update(makeAdminCtx(), ORG_ID, {});

        expect(h.queryOne).toHaveBeenCalledTimes(1);
        const [, sql] = h.queryOne.mock.calls[0];
        expect(sql).toContain('FROM organizations');
        expect(sql).not.toContain('UPDATE');
      });

      it('org fermée → null (WHERE closed_at IS NULL)', async () => {
        h.transactionQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

        const result = await h.repo.update(makeAdminCtx(), ORG_ID, {
          legalName: 'X',
        });

        expect(result).toBeNull();
        const [sql] = h.transactionQuery.mock.calls[0];
        expect(sql).toContain('closed_at IS NULL');
      });

      it('whitelist stricte — champs hors PROFILE_COLUMNS ignorés', async () => {
        h.transactionQuery
          .mockResolvedValueOnce({ rows: [{ id: ORG_ID }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [makeOrgRow()], rowCount: 1 });

        // Force un champ non listé (cast never pour bypass TS)
        await h.repo.update(makeAdminCtx(), ORG_ID, {
          legalName: 'X',
          kind: 'individual', // ← pas dans PROFILE_COLUMNS
        } as never);

        const [sql] = h.transactionQuery.mock.calls[0];
        expect(sql).not.toContain('kind =');
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // updateBranding
    // ──────────────────────────────────────────────────────────────────────

    describe('updateBranding', () => {
      it('happy path — slug + logoUrl', async () => {
        h.queryOne.mockResolvedValue(
          makeOrgRow({ slug: 'acme', logoUrl: 'https://x/y.png' }),
        );

        await h.repo.updateBranding(makeAdminCtx(), ORG_ID, {
          slug: 'acme',
          logoUrl: 'https://x/y.png',
        });

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('slug = $1');
        expect(sql).toContain('logo_url = $2');
        expect(params).toEqual(['acme', 'https://x/y.png', ORG_ID]);
      });

      it('thème JSONB accepté (objet Record)', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow());

        await h.repo.updateBranding(makeAdminCtx(), ORG_ID, {
          theme: { primaryColor: '#2563eb', fontFamily: 'inter' },
        });

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('theme = $1');
        expect(params[0]).toEqual({
          primaryColor: '#2563eb',
          fontFamily: 'inter',
        });
      });

      it('slug null accepté (dépublication — CHECK DB garantit published=false)', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow({ slug: null }));

        await h.repo.updateBranding(makeAdminCtx(), ORG_ID, { slug: null });

        expect(h.queryOne.mock.calls[0][2][0]).toBeNull();
      });

      it('patch vide → findById', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow());
        await h.repo.updateBranding(makeAdminCtx(), ORG_ID, {});
        expect(h.queryOne).toHaveBeenCalledTimes(1);
        const [, sql] = h.queryOne.mock.calls[0];
        expect(sql).not.toContain('UPDATE');
      });

      it('org fermée → null', async () => {
        h.queryOne.mockResolvedValue(null);
        const result = await h.repo.updateBranding(makeAdminCtx(), ORG_ID, {
          slug: 'x',
        });
        expect(result).toBeNull();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // setMarketplacePublished
    // ──────────────────────────────────────────────────────────────────────

    describe('setMarketplacePublished', () => {
      it('publish + isFeatured + sortOrder tous fournis → SET complet', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow());

        await h.repo.setMarketplacePublished(makeAdminCtx(), ORG_ID, {
          publish: true,
          isFeatured: true,
          sortOrder: 10,
        });

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('is_marketplace_public = $1');
        expect(sql).toContain('is_featured = $2');
        expect(sql).toContain('sort_order = $3');
        expect(params).toEqual([true, true, 10, ORG_ID]);
      });

      it('curation préservée si isFeatured/sortOrder undefined (fix V0)', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow());

        // Simule un appel service sans curation (ex. unpublish)
        await h.repo.setMarketplacePublished(makeAdminCtx(), ORG_ID, {
          publish: false,
        } as never);

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('is_marketplace_public = $1');
        expect(sql).not.toContain('is_featured');
        expect(sql).not.toContain('sort_order');
        expect(params).toEqual([false, ORG_ID]);
      });

      it('org fermée → null', async () => {
        h.queryOne.mockResolvedValue(null);

        const result = await h.repo.setMarketplacePublished(
          makeAdminCtx(),
          ORG_ID,
          { publish: true, isFeatured: false, sortOrder: 0 },
        );

        expect(result).toBeNull();
        const [, sql] = h.queryOne.mock.calls[0];
        expect(sql).toContain('closed_at IS NULL');
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // updateFeature (curation — méthode DÉDIÉE)
    // ──────────────────────────────────────────────────────────────────────

    describe('updateFeature', () => {
      it('isFeatured seul → SET is_featured + updated_at', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow({ isFeatured: true }));

        await h.repo.updateFeature(makeAdminCtx(), ORG_ID, {
          isFeatured: true,
        });

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('is_featured = $1');
        expect(sql).not.toContain('sort_order');
        expect(params).toEqual([true, ORG_ID]);
      });

      it('sortOrder seul → SET sort_order + updated_at', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow({ sortOrder: 50 }));

        await h.repo.updateFeature(makeAdminCtx(), ORG_ID, {
          sortOrder: 50,
        });

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('sort_order = $1');
        expect(sql).not.toContain('is_featured');
        expect(params).toEqual([50, ORG_ID]);
      });

      it('les deux combinés → SET is_featured + sort_order', async () => {
        h.queryOne.mockResolvedValue(
          makeOrgRow({ isFeatured: true, sortOrder: 100 }),
        );

        await h.repo.updateFeature(makeAdminCtx(), ORG_ID, {
          isFeatured: true,
          sortOrder: 100,
        });

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('is_featured = $1');
        expect(sql).toContain('sort_order = $2');
        expect(params).toEqual([true, 100, ORG_ID]);
      });

      it('dto vide → findById (défensif — si Zod contourné)', async () => {
        h.queryOne.mockResolvedValue(makeOrgRow());

        await h.repo.updateFeature(makeAdminCtx(), ORG_ID, {} as never);

        expect(h.queryOne).toHaveBeenCalledTimes(1);
        const [, sql] = h.queryOne.mock.calls[0];
        expect(sql).toContain('FROM organizations');
        expect(sql).not.toContain('UPDATE');
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // softClose
    // ──────────────────────────────────────────────────────────────────────

    describe('softClose', () => {
      it('happy path — SET closed_at + closed_by + closed_reason', async () => {
        const closedRow = makeOrgRow({
          closedAt: new Date('2026-04-01T00:00:00Z'),
          closedBy: USER_ID,
          closedReason: 'Cessation',
        });
        h.queryOne.mockResolvedValue(closedRow);

        const result = await h.repo.softClose(
          makeAdminCtx(),
          ORG_ID,
          USER_ID,
          'Cessation',
        );

        expect(result).toEqual(closedRow);
        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('UPDATE organizations');
        expect(sql).toContain('closed_at');
        expect(sql).toContain('closed_by = $1');
        expect(sql).toContain('closed_reason = $2');
        expect(sql).toContain('WHERE id = $3');
        expect(sql).toContain('closed_at IS NULL');
        expect(params).toEqual([USER_ID, 'Cessation', ORG_ID]);
      });

      it('org déjà fermée → null (WHERE closed_at IS NULL)', async () => {
        h.queryOne.mockResolvedValue(null);

        const result = await h.repo.softClose(
          makeAdminCtx(),
          ORG_ID,
          USER_ID,
          null,
        );

        expect(result).toBeNull();
        const [, sql] = h.queryOne.mock.calls[0];
        expect(sql).toContain('closed_at IS NULL');
      });

      it('closedReason null préservé', async () => {
        h.queryOne.mockResolvedValue(
          makeOrgRow({ closedAt: new Date(), closedReason: null }),
        );

        await h.repo.softClose(makeAdminCtx(), ORG_ID, USER_ID, null);

        expect(h.queryOne.mock.calls[0][2][1]).toBeNull();
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // CURSOR HELPERS (encode/decode 3-tuple mixed-direction)
  // ══════════════════════════════════════════════════════════════════════════

  describe('CURSOR HELPERS', () => {
    describe('encodeOrganizationCursor', () => {
      it('encode 3-tuple en base64url', () => {
        const cursor = encodeOrganizationCursor(true, 50, ORG_ID);

        expect(typeof cursor).toBe('string');
        const decoded = JSON.parse(
          Buffer.from(cursor, 'base64url').toString('utf-8'),
        );
        expect(decoded).toEqual({ f: true, so: 50, i: ORG_ID });
      });

      it('roundtrip encode → decode', () => {
        const cursor = encodeOrganizationCursor(false, 100, ORG_ID);
        const decoded = decodeOrganizationCursor(cursor);
        expect(decoded).toEqual({
          isFeatured: false,
          sortOrder: 100,
          id: ORG_ID,
        });
      });
    });

    describe('decodeOrganizationCursor', () => {
      it('happy path — décode {f, so, i}', () => {
        const cursor = encodeOrganizationCursor(true, 42, ORG_ID);
        const decoded = decodeOrganizationCursor(cursor);
        expect(decoded).toEqual({
          isFeatured: true,
          sortOrder: 42,
          id: ORG_ID,
        });
      });

      it('undefined → null', () => {
        expect(decodeOrganizationCursor(undefined)).toBeNull();
      });

      it('base64 invalide → null', () => {
        expect(decodeOrganizationCursor('!!!invalid!!!')).toBeNull();
      });

      it('JSON invalide (base64 valide) → null', () => {
        // 'xxx' en base64url = 'xxx' après décodage — JSON.parse throws
        const badJson = Buffer.from('not-json', 'utf-8').toString('base64url');
        expect(decodeOrganizationCursor(badJson)).toBeNull();
      });

      it('shape invalide (f non boolean) → null', () => {
        const cursor = Buffer.from(
          JSON.stringify({ f: 'yes', so: 42, i: ORG_ID }),
          'utf-8',
        ).toString('base64url');
        expect(decodeOrganizationCursor(cursor)).toBeNull();
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Anti-régression — API stabilisée
  // ══════════════════════════════════════════════════════════════════════════

  describe('anti-régression', () => {
    it("listPlatformOrgs N'EXISTE PLUS (fusionnée dans list)", () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).listPlatformOrgs,
      ).toBeUndefined();
    });

    it('updateFeature existe (méthode dédiée curation)', () => {
      expect(typeof h.repo.updateFeature).toBe('function');
    });

    it('helpers cursor exportés (module-level)', () => {
      expect(typeof encodeOrganizationCursor).toBe('function');
      expect(typeof decodeOrganizationCursor).toBe('function');
    });
  });
});

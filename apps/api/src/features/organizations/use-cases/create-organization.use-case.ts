/**
 * Rôle : Cas d'usage « créer une organisation » — bootstrap d'un nouvel
 * espace de travail contribuable. Orchestre :
 *
 *   1. Vérification défensive de l'utilisateur créateur (existence +
 *      statut `active`, bien que `SessionGuard` ait déjà validé).
 *   2. INSERT `organizations` avec `created_by = ctx.userId` (RLS
 *      `created_by = app.user_id()`).
 *   3. Création du membership actif du créateur et de son grant
 *      `org_owner`, scoped sur la nouvelle organisation.
 *      Le rôle provient du `RolesRepository` standard, puis le grant
 *      est créé via `AccessGrantsRepository`.
 *   4. INSERT `fiscal_years` pour l'exercice courant (opt-in via
 *      `createDefaultFiscalYear`, défaut `true`) — ctx scopé
 *      `organizationIds = [org.id]` pour satisfaire la RLS de
 *      `fiscal_years` (`organization_id = ANY(app_organization_ids())`).
 *
 * Le choix du plan comptable n'est volontairement pas inclus dans ce cas
 * d'usage : le parcours web le propose facultativement après création,
 * activation de l'organisation dans la session et acquisition de ses droits.
 * Il réutilise alors `POST /v1/ledger/accounts/plans/:planId/select`, qui
 * réalise l'affectation et le bootstrap Ledger transactionnel. Ainsi, le
 * contrat de création d'organisation reste indépendant des référentiels
 * comptables et le choix « plus tard » laisse `account_plan_id` à `NULL`.
 *
 * ⚠️ **Bootstrap propriétaire** : le créateur reçoit un membership actif
 *    et le rôle système `org_owner`. Sans ce bootstrap, la liste
 *    `/v1/me/organizations` et les permissions restaient vides après
 *    création. La migration 0030 permet à l'utilisateur de découvrir
 *    ses adhésions sous RLS et rattache les créateurs historiques.
 *
 * ⚠️ **Non transactionnel** : les insertions d'organisation, d'appartenance,
 *    d'habilitation et d'exercice fiscal sont des opérations distinctes.
 *    Une erreur en cours de séquence est propagée; les opérations déjà
 *    validées ne sont pas annulées.
 *
 * ⚠️ **`createDefaultFiscalYear = false`** : l'appelant opte pour un
 *    bootstrap « coquille vide » (ex. migration, création manuelle de
 *    l'exercice via l'UI). Défaut `true` = cas le plus courant SaaS.
 *
 * ⚠️ **Label fiscal year** : `{startYear}` (ex. `2026` pour FY
 *    `[2026-01-01, 2027-01-01)`). Voir `computeCurrentFiscalYear()`
 *    pour la règle de sélection de l'année de démarrage (avec gestion
 *    d'un futur `fiscalYearStartMonth != 1`).
 *
 * Dépend de :
 *   - `../organizations/organizations.repository.ts` (create)
 *   - `../memberships/memberships.repository.ts`
 *   - `../access-grants/access-grants.repository.ts` (create grant)
 *   - `../../access-control/roles/roles.repository.ts` (find system owner role)
 *   - `../fiscal-years/fiscal-years.repository.ts` (create)
 *   - `../../auth/users/users.repository.ts` (findById — vérif défensive)
 *
 * Ressources DB touchées : `organizations`, `organization_authorities`,
 *   `organization_memberships`, `access_grants`, `roles`, `fiscal_years`
 *   (via repos).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0013_cemac_multicountry`
 *   - `0057_organization_authorites`
 *   - `0024_organization_marketplace`
 *   - `0030_organization_memberships_self_read`
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import type { TenantContext } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';
import { RolesRepository } from '../../access/roles/roles.repository';
import {
  FiscalYearsRepository,
  type FiscalYearsRow,
} from '../fiscal-years/fiscal-years.repository';
import type { FiscalYearResponse } from '../fiscal-years/fiscal-years.dto';
import type {
  CreateOrganizationDto,
  CreateOrganizationResponse,
  OrganizationResponse,
} from '../organizations.dto';
import {
  OrganizationsRepository,
  type OrganizationsRow,
} from '../organizations.repository';
import { CurrenciesRepository } from '../../reference/currencies/currencies.repository';
import { OrganizationMembershipsRepository } from '../memberships/memberships.repository';
import { AccessGrantsRepository } from '../grants/grants.repository';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
/** Mois de démarrage par défaut, aligné sur le DEFAULT de la table. */
const DEFAULT_FISCAL_YEAR_START_MONTH = 1;

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class CreateOrganizationUseCase {
  private readonly logger = new Logger(CreateOrganizationUseCase.name);

  constructor(
    private readonly orgs: OrganizationsRepository,
    private readonly fiscalYears: FiscalYearsRepository,
    private readonly users: UsersRepository,
    private readonly currencies: CurrenciesRepository,
    private readonly memberships: OrganizationMembershipsRepository,
    private readonly grants: AccessGrantsRepository,
    private readonly roles: RolesRepository,
  ) {}

  /**
   * Crée une organisation (et optionnellement son premier exercice fiscal).
   *
   * @param ctx   Contexte tenant (`userId` requis, `organizationIds` ignoré
   *              — l'org n'existe pas encore, la RLS de `organizations`
   *              s'appuie sur `created_by = app.user_id()`).
   * @param input Champs validés par le contrôleur.
   * @returns `{ organization, fiscalYear }` — `fiscalYear` peut être `null`.
   *
   * @throws UnauthorizedException (401)
   *         - `ctx.userId` absent (bug de câblage : endpoint non protégé)
   *         - utilisateur introuvable en base (session fantôme)
   */
  async execute(
    ctx: TenantContext,
    input: CreateOrganizationDto,
  ): Promise<CreateOrganizationResponse> {
    // ── 1. Garde-fou : ctx.userId obligatoire ──────────────────────────
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-required',
        title: 'Authentification requise',
        status: 401,
        detail:
          'La création d’organisation nécessite une session authentifiée.',
        code: 'auth.required',
      });
    }

    // ── 2. Vérif défensive : utilisateur créateur existe ───────────────
    //    Le SessionGuard a déjà validé la session, mais on vérifie que
    //    l'utilisateur existe toujours (défense contre une session orpheline
    //    si le compte a été anonymisé entre-temps).
    const creator = await this.users.findById(ctx, ctx.userId);
    if (!creator) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-user-not-found',
        title: 'Utilisateur introuvable',
        status: 401,
        detail:
          'Votre compte est introuvable. Reconnectez-vous ou contactez le support.',
        code: 'auth.user_not_found',
      });
    }

    // ── 3. Validation devise de base ───────────────────────────────────
    //    Fail-fast : la FK `organizations_base_currency_fkey` rejetterait
    //    l'INSERT (23503 → 400/409 via le filtre global), mais on préfère
    //    un 400 explicite avec message clair côté client. Pas de check
    //    `isEnabled` — une devise désactivée reste référençable (le
    //    référentiel est immuable pour les orgs existantes).
    const currency = await this.currencies.findByCode(ctx, input.baseCurrency);
    if (!currency) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Devise de base invalide',
        status: 400,
        detail:
          `La devise « ${input.baseCurrency} » n’existe pas dans le ` +
          `référentiel. Utiliser GET /reference/currencies/enabled pour ` +
          `la liste des devises activées.`,
        code: 'organizations.currency_not_found',
      });
    }

    const ownerRole = await this.roles.findByCode(ctx, 'org_owner');
    if (!ownerRole) {
      throw new InternalServerErrorException(
        'Le rôle système org_owner est absent du référentiel.',
      );
    }

    // ── 4. INSERT organizations (RLS: created_by = app.user_id()) ──────
    const organizationId = randomUUID();
    const creationCtx: TenantContext = {
      ...ctx,
      organizationIds: [organizationId],
    };

    const org = await this.orgs.create(creationCtx, {
      id: organizationId,
      kind: input.kind,
      legalName: input.legalName,
      tradeName: input.tradeName ?? null,
      sector: input.sector ?? null,
      countryCode: input.countryCode,
      region: input.region ?? null,
      city: input.city ?? null,
      address: input.address ?? null,
      slug: input.slug ?? null,
      websiteUrl: input.websiteUrl ?? null,
      contactEmail: input.contactEmail ?? null,
      contactPhone: input.contactPhone ?? null,
      shortDescription: input.shortDescription ?? null,
      longDescription: input.longDescription ?? null,
      logoUrl: input.logoUrl ?? null,
      coverUrl: input.coverUrl ?? null,
      loginHeroText: input.loginHeroText ?? null,
      loginBackgroundUrl: input.loginBackgroundUrl ?? null,
      theme: input.theme,
      baseCurrency: input.baseCurrency,
      createdBy: ctx.userId,
      fiscalYearStartMonth:
        input.fiscalYearStartMonth ?? DEFAULT_FISCAL_YEAR_START_MONTH,
      requireDeclarationReview: input.requireDeclarationReview ?? false,
      authorities: input.authorities ?? [],
    });

    this.logger.log(
      `Organisation créée (id=${org.id}, kind=${org.kind}, org=${ctx.userId})`,
    );

    // ── 5. Bootstrap propriétaire ──────────────────────────────────────
    const scopedCtx: TenantContext = {
      ...ctx,
      organizationIds: [org.id],
    };
    const membership = await this.memberships.create(scopedCtx, {
      organizationId: org.id,
      userId: ctx.userId,
    });
    await this.grants.create(scopedCtx, {
      membershipId: membership.id,
      roleId: ownerRole.id,
      periodFrom: null,
      periodTo: null,
      validUntil: null,
      grantedBy: ctx.userId,
    });

    this.logger.log(
      `Propriétaire initial attribué (membership=${membership.id}, org=${org.id})`,
    );

    // ── 6. INSERT fiscal_years (opt-in, ctx scopé [org.id]) ────────────
    let fiscalYear: FiscalYearsRow | null = null;

    if (input.createDefaultFiscalYear !== false) {
      const period = computeCurrentFiscalYear(
        input.fiscalYearStartMonth ?? DEFAULT_FISCAL_YEAR_START_MONTH,
        new Date(),
      );

      fiscalYear = await this.fiscalYears.create(scopedCtx, {
        organizationId: org.id,
        label: period.label,
        from: period.from,
        to: period.to,
      });

      this.logger.log(
        `Exercice fiscal initial créé (id=${fiscalYear.id}, ` +
          `label=${period.label}, org=${org.id})`,
      );
    }

    // ── 7. Réponse ─────────────────────────────────────────────────────
    return {
      organization: toOrganizationResponse(org),
      fiscalYear: fiscalYear ? toFiscalYearResponse(fiscalYear) : null,
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS PRIVÉS (fonctions pures, testables)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Calcule la période d'un exercice fiscal « courant » à partir du mois de
 * démarrage et de la date actuelle.
 *
 * Règle : l'exercice courant est celui qui **contient** `now`.
 *   - Si `month(now) >= startMonth` → l'exercice a démarré cette année :
 *     `from = {year}-{startMonth}-01`, `to = {year+1}-{startMonth}-01`.
 *   - Sinon → l'exercice a démarré l'année précédente :
 *     `from = {year-1}-{startMonth}-01`, `to = {year}-{startMonth}-01`.
 *
 * `label = {startYear}` (ex. `2026` pour `[2026-01-01, 2027-01-01)`).
 *
 * @param startMonth Mois de démarrage (1 = janvier, 12 = décembre).
 * @param now        Date de référence (injectée pour testabilité).
 * @returns `{ from, to, label }` — `from` et `to` au format `YYYY-MM-DD`,
 *          `to` **exclusif** (sémantique daterange PostgreSQL).
 */
function computeCurrentFiscalYear(
  startMonth: number,
  now: Date,
): { from: string; to: string; label: string } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1; // getUTCMonth() est 0-indexé

  // Si on est avant le mois de démarrage, on est encore dans l'exercice
  // qui a démarré l'année précédente.
  const startYear = month < startMonth ? year - 1 : year;

  const mm = startMonth.toString().padStart(2, '0');
  return {
    from: `${startYear}-${mm}-01`,
    to: `${startYear + 1}-${mm}-01`,
    label: `${startYear}`,
  };
}

/**
 * Mappe `OrganizationsRow` → `OrganizationResponse` (DTO OpenAPI).
 *
 * ⚠️ Duplication volontaire du mapping porté par
 *    `OrganizationsService.toResponse` (privé). Ce use-case doit rester
 *    autonome (ne dépend pas de `OrganizationsService` dans son
 *    constructeur). Si le mapping évolue, mettre à jour les deux endroits.
 */
function toOrganizationResponse(row: OrganizationsRow): OrganizationResponse {
  return {
    id: row.id,
    kind: row.kind,
    legalName: row.legalName,
    tradeName: row.tradeName,
    sector: row.sector,
    countryCode: row.countryCode,
    region: row.region,
    city: row.city,
    address: row.address,
    baseCurrency: row.baseCurrency,
    verificationStatus: row.verificationStatus,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    requireDeclarationReview: row.requireDeclarationReview,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
    closedBy: row.closedBy,
    closedReason: row.closedReason,
    taxAuthorityId: row.taxAuthorityId,
    taxCentreId: row.taxCentreId,
    authorities: row.authorities,
    fiscalYearStartMonth: row.fiscalYearStartMonth,
    accountPlanId: row.accountPlanId,
    rowVersion: row.rowVersion,
    slug: row.slug,
    logoUrl: row.logoUrl,
    coverUrl: row.coverUrl,
    websiteUrl: row.websiteUrl,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    shortDescription: row.shortDescription,
    longDescription: row.longDescription,
    loginHeroText: row.loginHeroText,
    loginBackgroundUrl: row.loginBackgroundUrl,
    theme: row.theme,
    isMarketplacePublic: row.isMarketplacePublic,
    isFeatured: row.isFeatured,
    sortOrder: row.sortOrder,
    marketplacePublishedAt: row.marketplacePublishedAt?.toISOString() ?? null,
  };
}

/**
 * Mappe `FiscalYearsRow` → `FiscalYearResponse` (DTO OpenAPI).
 *
 * ⚠️ Duplication volontaire du mapping porté par
 *    `FiscalYearsService.toResponse` (privé). Même remarque que pour
 *    `toOrganizationResponse`.
 */
function toFiscalYearResponse(row: FiscalYearsRow): FiscalYearResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    label: row.label,
    period: row.period,
    status: row.status,
    closedAt: row.closedAt?.toISOString() ?? null,
    closedBy: row.closedBy,
  };
}

/**
 * Rôle : Cas d'usage « cycle de vie d'un exercice fiscal » — ouverture
 * et clôture. Regroupe les deux opérations dans une seule classe
 * (même domaine métier, mêmes dépendances, same lifecycle) tout en
 * exposant deux **méthodes publiques** :
 *
 *   - `open(ctx, dto)`   → INSERT `fiscal_years` (statut `open`) avec
 *                          pré-vérification du chevauchement de période.
 *   - `close(ctx, id, dto)` → UPDATE `fiscal_years` (statut `closed`) +
 *                          `closed_at` + `closed_by` posés ensemble.
 *
 * ⚠️ **Choix de design** : le brief initial suggérait un
 *    `execute(ctx, input)` avec un discriminant `{ action: 'open' | 'close' }`.
 *    Deux méthodes séparées ont été préférées car :
 *      - Chaque endpoint du contrôleur agrégateur (`POST /fiscal-years`
 *        vs `POST /fiscal-years/:id/close`) a des paramètres différents
 *        (path param `id` uniquement sur close) — un discriminant
 *        forcerait à dispatcher dans le controller, ce qui pollue le
 *        handler HTTP.
 *      - Chaque méthode est plus simple à tester isolément (une seule
 *        branche par test, pas de switch sur `action`).
 *      - Chaque méthode retourne `FiscalYearResponse` — pas besoin
 *        d'une union discriminée en sortie.
 *
 * ⚠️ **Pré-check chevauchement (`open`)** : appel à
 *    `repo.findOverlapping` AVANT le `create` pour un message d'erreur
 *    clair → 409. En cas de race condition (deux INSERT simultanés), la
 *    contrainte DB `EXCLUDE USING gist (organization_id WITH =, period
 *    WITH &&)` renvoie SQLSTATE **23P01** (`exclusion_violation`) →
 *    mappé 409 par `ProblemDetailsFilter`.
 *
 * ⚠️ **Clôture terminale (`close`)** : `closed` est un état terminal —
 *    pas de réouverture. Un `close()` sur un exercice déjà clôturé ou
 *    introuvable retourne `null` → 404 (ne pas révéler l'état à un
 *    appelant non autorisé). La correction d'un exercice clôturé passe
 *    par une écriture comptable tracée (`accounting_entries.corrects_entry_id`),
 *    PAS par une réouverture.
 *
 * ⚠️ **Contexte org-scoped** : les deux méthodes exigent
 *    `ctx.organizationId` (posé par `OrganizationGuard`). `requireOrgId`
 *    défensif → 500 si absent (bug de câblage : endpoint non protégé).
 *
 * Dépend de :
 *   - `../fiscal-years/fiscal-years.repository.ts` (`findOverlapping`,
 *     `create`, `close`)
 *   - `../organizations/organizations.repository.ts` (`findById` — vérif
 *     défensive que l'org n'est pas fermée ; la RLS org-scoped suffit
 *     mais un check explicite protège contre un `closed_at` posé entre
 *     deux requêtes)
 *   - `../organizations.dto.ts` (`CreateFiscalYearDto`, `CloseFiscalYearDto`,
 *     `FiscalYearResponse`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `fiscal_years`, `organizations` (via repos).
 *
 * Migrations d'origine : `0013_cemac_multicountry`
 */

import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';

import {
  FiscalYearsRepository,
  type FiscalYearsRow,
} from '../fiscal-years/fiscal-years.repository';
import { OrganizationsRepository } from '../organizations.repository';
import {
  CreateFiscalYearDto,
  FiscalYearResponse,
  CloseFiscalYearDto,
} from '../fiscal-years/fiscal-years.dto';

@Injectable()
export class OpenCloseFiscalYearUseCase {
  private readonly logger = new Logger(OpenCloseFiscalYearUseCase.name);

  constructor(
    private readonly fiscalYears: FiscalYearsRepository,
    private readonly orgs: OrganizationsRepository,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // OUVERTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un exercice fiscal `open` pour l'organisation courante.
   *
   * Pré-vérifie le chevauchement de période → 409 avec message clair.
   * Vérifie que l'organisation est active (`closed_at IS NULL`) — un
   * exercice ne peut pas être ouvert sur une org fermée.
   *
   * @param ctx Contexte tenant (`organizationId` requis)
   * @param dto Label + période `{ from, to }` (validés par Zod au controller)
   * @returns L'exercice créé (row mappée)
   *
   * @throws InternalServerErrorException (500) si `organizationId` absent
   * @throws NotFoundException (404) si l'organisation est introuvable ou fermée
   * @throws ConflictException (409) si la période chevauche un exercice
   *         existant (pré-check) OU si la contrainte EXCLUDE DB déclenche
   *         (race condition, mappé par le filtre global)
   */
  async open(
    ctx: RequestContext,
    dto: CreateFiscalYearDto,
  ): Promise<FiscalYearResponse> {
    const orgId = this.requireOrgId(ctx);

    // ── 1. Vérif défensive : org existe et n'est pas fermée ────────────
    //    La RLS org-scoped de `findById` retourne null si l'org n'est
    //    pas accessible ou est fermée (via `closed_at IS NULL`).
    const org = await this.orgs.findById(ctx, orgId);
    if (!org) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        detail: 'Aucune organisation active ne correspond à cet identifiant.',
        code: 'organizations.not_found_or_closed',
      });
    }

    // ── 2. Pré-check chevauchement de période ─────────────────────────
    const overlapping = await this.fiscalYears.findOverlapping(
      ctx,
      orgId,
      dto.period.from,
      dto.period.to,
    );
    if (overlapping) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Chevauchement d’exercices',
        status: 409,
        detail:
          `La période ${dto.period.from} → ${dto.period.to} chevauche ` +
          `l’exercice existant « ${overlapping.label} » ` +
          `(${overlapping.period.from} → ${overlapping.period.to}).`,
        code: 'fiscal_years.overlap',
      });
    }

    // ── 3. INSERT fiscal_years ────────────────────────────────────────
    const row = await this.fiscalYears.create(ctx, {
      organizationId: orgId,
      label: dto.label,
      from: dto.period.from,
      to: dto.period.to,
    });

    this.logger.log(
      `Exercice ouvert (id=${row.id}, label=${dto.label}, ` +
        `period=[${dto.period.from}, ${dto.period.to}), org=${orgId})`,
    );

    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CLÔTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Clôture un exercice fiscal. La clôture est **terminale** — pas de
   * réouverture. `closed_at` et `closed_by` sont posés ensemble (CHECK
   * DB `fiscal_years_closure`).
   *
   * ⚠️ **`ctx.userId` requis** : `closed_by` doit référencer un utilisateur
   *    réel (FK `fiscal_years.closed_by → users.id`).
   *
   * @param ctx Contexte tenant (`organizationId` + `userId` requis)
   * @param fiscalYearId UUID de l'exercice à clôturer (path param)
   * @param _dto Note optionnelle (journalisée par `AuditInterceptor`,
   *             non stockée en base — pas de colonne dédiée)
   * @returns L'exercice clôturé (row mappée)
   *
   * @throws InternalServerErrorException (500) si `organizationId` ou
   *         `userId` absent (bug de câblage)
   * @throws NotFoundException (404) si l'exercice est introuvable, déjà
   *         clôturé, ou hors périmètre org (RLS)
   */
  async close(
    ctx: RequestContext,
    fiscalYearId: string,
    _dto: CloseFiscalYearDto,
  ): Promise<FiscalYearResponse> {
    const orgId = this.requireOrgId(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'OpenCloseFiscalYearUseCase : userId manquant (SessionGuard ?)',
      );
    }

    const row = await this.fiscalYears.close(ctx, fiscalYearId, ctx.userId);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Exercice fiscal introuvable',
        status: 404,
        detail:
          'Aucun exercice actif ne correspond à cet identifiant ' +
          '(déjà clôturé ou inexistant).',
        code: 'fiscal_years.not_found_or_closed',
      });
    }

    this.logger.log(
      `Exercice clôturé (id=${row.id}, org=${orgId}, by=${ctx.userId})`,
    );

    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par
   * `OrganizationGuard` avant d'atteindre le use-case. Son absence est
   * un bug de câblage (endpoint sans `OrganizationGuard`) → 500.
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'OpenCloseFiscalYearUseCase : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Mappe `FiscalYearsRow` → `FiscalYearResponse`.
   *
   * ⚠️ Duplication volontaire du mapping porté par
   *    `FiscalYearsService.toResponse` (privé). Le use-case reste
   *    autonome — pas de dépendance à `FiscalYearsService`.
   */
  private toResponse(row: FiscalYearsRow): FiscalYearResponse {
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
}

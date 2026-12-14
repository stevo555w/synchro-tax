/**
 * Rôle : Règles métier HTTP-facing de `accounting_periods` — CRUD
 * (create) + lecture (findById, list). La **clôture** (`open → closed`)
 * est orchestrée par `ClosePeriodUseCase` (Vague 3) — le service
 * n'expose PAS `close()` par design.
 *
 * ⚠️ **Pas de `ClosePeriodUseCase` pour `create`** — la création est
 *    de la config pure (INSERT + EXCLUDE constraint). Le service fait
 *    un **pré-check** via `findOverlapping()` pour retourner un 409
 *    `accounting_periods.overlapping` lisible ; le filet de sécurité
 *    est la contrainte `EXCLUDE gist` (23P01 → 409 via le filtre
 *    global en cas de course — TOCTOU acceptable).
 *
 * ⚠️ **Pas de `update`** — les bornes (`periodFrom`/`periodTo`) sont
 *    IMMUABLES après création. Une période fausse doit être clôturée
 *    (et une nouvelle créée si besoin). Le workflow `open → closed`
 *    est **unidirectionnel** (pas de `reopen()`).
 *
 * ⚠️ **Pas de `delete`** — une période se clôt, elle ne se supprime
 *    pas (traçabilité des écritures validées qui la référencent
 *    indirectement via `entry_date`).
 *
 * ⚠️ **`status = 'open'` hardcodé** — le DTO de création n'expose PAS
 *    `status` (Zod `.strict()`). La DB force `'open'` via l'INSERT.
 *
 * ⚠️ **404 vs 400 vs 409** :
 *    - 404 → row absente (id inconnu, ou hors périmètre RLS)
 *    - 400 → query/body invalide (géré par le `ZodValidationPipe` du
 *      contrôleur)
 *    - 409 → chevauchement de période (EXCLUDE `23P01` ou pré-check
 *      `accounting_periods.overlapping`)
 *
 * ⚠️ **Aucun throw pour `list`** — une page vide est un résultat
 *    valide (l'UI affiche « aucune période »).
 *
 * ⚠️ **`closedAt` → ISO 8601** — le repo renvoie un `Date | null` ;
 *    le service le sérialise en ISO 8601 (ou `null` si `open`).
 *
 * Dépend de :
 *   - `./accounting-periods.repository.ts` (`findById`, `list`,
 *     `findOverlapping`, `create`, type `AccountingPeriodsRow`)
 *   - `./accounting-periods.dto.ts` (`AccountingPeriodResponse`,
 *     `ListAccountingPeriodsResponseDto`,
 *     `ListAccountingPeriodsQuery`, `CreateAccountingPeriodDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `accounting_periods` (via repo).
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
 */

import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountingPeriodResponse,
  CreateAccountingPeriodDto,
  ListAccountingPeriodsQuery,
  ListAccountingPeriodsResponseDto,
} from './accounting-periods.dto';
import {
  AccountingPeriodsRepository,
  type AccountingPeriodsRow,
} from './accounting-periods.repository';

@Injectable()
export class AccountingPeriodsService {
  private readonly logger = new Logger(AccountingPeriodsService.name);

  constructor(private readonly repo: AccountingPeriodsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une période par son UUID (PK), scopée à l'organisation
   * courante (RLS).
   *
   * ⚠️ **404 uniforme** — id inconnu ou hors org = même 404
   *    `accounting_periods.not_found` (pas de fuite d'information).
   *
   * @param ctx Contexte requête (RLS + `organizationId` posé par le
   *            `SessionGuard`)
   * @param id  UUID de la période
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `accounting_periods.not_found`)
   *         si introuvable ou hors périmètre RLS
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<AccountingPeriodResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtre `status` (`open` / `closed`).
   *
   * Tri : `lower(period) DESC, id DESC` — les périodes les plus
   * récentes en premier. Curseur opaque base64url (format `{d, i}`).
   *
   * ⚠️ **Aucun throw** — page vide = résultat valide.
   *
   * @param ctx   Contexte requête
   * @param query Filtres + pagination (validés par Zod côté contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: RequestContext,
    query: ListAccountingPeriodsQuery,
  ): Promise<ListAccountingPeriodsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — CREATE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle période (`status = 'open'`) dans l'organisation
   * courante.
   *
   * ⚠️ **Pré-check overlap** — `findOverlapping()` est appelé avant
   *    l'INSERT pour retourner un 409 `accounting_periods.overlapping`
   *    lisible (message : « chevauche N période(s) existante(s) »).
   *    Le filet de sécurité reste l'EXCLUDE `23P01` (course TOCTOU :
   *    une autre requête peut insérer entre notre pré-check et notre
   *    INSERT — le filtre global mappe alors 23P01 → 409, code
   *    légèrement différent mais statut identique).
   *
   * ⚠️ **`status = 'open'` forcé par le repo** — le body Zod n'expose
   *    PAS `status` (`.strict()`). Le workflow `open → closed` est la
   *    seule transition (`ClosePeriodUseCase`).
   *
   * ⚠️ **`periodFrom`/`periodTo` INCLUSIVES** — le repo convertit en
   *    `daterange(periodFrom, periodTo + 1 jour, '[)')`. Le client
   *    pense « du 1er au 31 janvier », la DB stocke `[2026-01-01,
   *    2026-02-01)`.
   *
   * @param ctx   Contexte requête
   * @param input Body validé par `CreateAccountingPeriodSchema`
   * @returns Le DTO créé
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug de câblage — `SessionGuard` manquant)
   * @throws ConflictException (409, `accounting_periods.overlapping`)
   *         si la période chevauche une période existante (open ou
   *         closed — l'EXCLUDE ne filtre pas par statut)
   */
  async create(
    ctx: RequestContext,
    input: CreateAccountingPeriodDto,
  ): Promise<AccountingPeriodResponse> {
    const organizationId = this.requireOrgId(ctx);

    // Pré-check overlap — message d'erreur lisible. TOCTOU acceptable :
    // l'EXCLUDE `23P01` reste le filet de sécurité en cas de course.
    const overlapping = await this.repo.findOverlapping(
      ctx,
      organizationId,
      input.periodFrom,
      input.periodTo,
    );
    if (overlapping.length > 0) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Période chevauchante',
        status: 409,
        detail:
          `La période ${input.periodFrom} → ${input.periodTo} ` +
          `chevauche ${overlapping.length} période(s) existante(s) ` +
          `de cette organisation.`,
        code: 'accounting_periods.overlapping',
      });
    }

    const row = await this.repo.create(ctx, organizationId, input);
    this.logger.log(
      `Période créée (id=${row.id}, ${row.periodFrom} → ` +
        `${row.periodTo}, org=${organizationId})`,
    );
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par `SessionGuard`.
   * Son absence est un bug de câblage (route sans session) → 500.
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'AccountingPeriodsService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par SessionGuard (session active).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de période.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Période comptable introuvable',
      status: 404,
      detail:
        'Aucune période comptable ne correspond à cet identifiant dans ' +
        'cette organisation.',
      code: 'accounting_periods.not_found',
    });
  }

  /**
   * Mapping exhaustif `AccountingPeriodsRow → AccountingPeriodResponse`.
   *
   * ⚠️ **Conversion `Date → ISO 8601`** sur `closedAt` (ou `null` si
   *    `open`).
   */
  private toResponse(row: AccountingPeriodsRow): AccountingPeriodResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      periodFrom: row.periodFrom,
      periodTo: row.periodTo,
      status: row.status,
      closedAt: row.closedAt ? row.closedAt.toISOString() : null,
      closedBy: row.closedBy,
    };
  }
}

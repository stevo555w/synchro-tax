/**
 * Rôle : Règles métier de `organization_verifications` — table
 * **append-only** (trigger `organization_verifications_append_only`).
 * Le service n'expose que `list`, `findLatestByType` et `create` —
 * aucune méthode update ou delete (impossible par conception).
 *
 * ⚠️ **Cohérence `source` ↔ `checkedBy`** (CHECK DB
 *    `organization_verifications_actor`) :
 *      - `source='manual_review'` → `checkedBy = ctx.userId` (posé par
 *        le service)
 *      - `source='integration'`   → `checkedBy = null`
 *    Un contrôle préalable dans le service évite un 500 CHECK DB.
 *
 * ⚠️ **`findLatestByType` (404 si aucune vérification)** : retourne la
 *    dernière vérification d'un `checkType` donné (`niu`, `identity`,
 *    `activity`). Alimente les widgets frontend "dernière vérification
 *    NIU : il y a 3 jours". Si aucune ligne n'existe pour ce type,
 *    lève `NotFoundException` avec un code spécifique
 *    `verifications.none_for_type` — pas 200 avec `null` (l'absence
 *    de vérification est une information utile, pas un état par défaut).
 *
 * Dépend de :
 *   - `./organization-verifications.repository.ts`
 *   - `./organization-verifications.dto.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *
 * Ressources DB touchées : `organization_verifications` (via repo).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateVerificationDto,
  ListVerificationsQuery,
  ListVerificationsResponseDto,
  VerificationCheckType,
  VerificationResponse,
} from './verifications.dto';
import type {
  PlatformListOrganizationVerificationsQuery,
  PlatformListVerificationsResponseDto,
  PlatformVerificationResponse,
} from '../platform.dto';
import {
  OrganizationVerificationsRepository,
  type OrganizationVerificationsRow,
} from './verifications.repository';

@Injectable()
export class OrganizationVerificationsService {
  private readonly logger = new Logger(OrganizationVerificationsService.name);

  constructor(private readonly repo: OrganizationVerificationsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des vérifications de l'organisation courante. Tri
   * `(checked_at DESC, id DESC)` — les plus récentes en tête.
   *
   * @param ctx   Contexte tenant (`organizationId` requis)
   * @param query Filtres + pagination (validés par Zod au contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws InternalServerErrorException (500) si `organizationId`
   *         absent (bug de câblage côté contrôleur)
   */
  async list(
    ctx: RequestContext,
    query: ListVerificationsQuery,
  ): Promise<ListVerificationsResponseDto> {
    const orgId = this.requireOrgId(ctx);
    const { rows, nextCursor } = await this.repo.listByOrganization(
      ctx,
      orgId,
      query,
    );
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Charge une vérification par ID en contexte org-scoped.
   *
   * ⚠️ **`ctx.organizationId`** — posé par `OrganizationGuard`. Son
   *    absence est un bug de câblage (route sans `OrganizationGuard`)
   *    → 500.
   *
   * ⚠️ **Contrôle d'appartenance** — `row.organizationId === ctx.organizationId`
   *    sinon 404. Pas de fuite inter-org.
   *
   * @throws `InternalServerErrorException` (500) si `organizationId` absent.
   * @throws `NotFoundException` (404, `verifications.not_found`).
   */
  async findById(
    ctx: RequestContext,
    verificationId: string,
  ): Promise<VerificationResponse> {
    const orgId = this.requireOrgId(ctx);
    const row = await this.repo.findById(ctx, verificationId);
    if (!row || row.organizationId !== orgId) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Vérification introuvable',
        status: 404,
        detail:
          'Cette vérification n’existe pas ou n’appartient pas à cette organisation.',
        code: 'verifications.not_found',
      });
    }
    return this.toResponse(row);
  }

  /**
   * Liste les vérifications de toutes les organisations pour
   * l'administration plateforme.
   *
   * @param ctx Contexte plateforme validé par les guards et la permission.
   * @param query Filtres transversaux et pagination.
   * @returns Une page de vérifications exposées sous forme de DTO.
   */
  async listForPlatform(
    ctx: RequestContext,
    organizationId: string,
    query: PlatformListOrganizationVerificationsQuery,
  ): Promise<PlatformListVerificationsResponseDto> {
    const { rows, nextCursor } = await this.repo.listForPlatform(
      ctx,
      organizationId,
      query,
    );
    return {
      items: rows.map(({ organizationName, ...row }) => ({
        ...this.toResponse(row),
        organizationName,
      })),
      nextCursor,
    };
  }

  /**
   * Charge une vérification par ID en contexte plateforme.
   *
   * ⚠️ **Contrôle d'appartenance** — La vérification doit appartenir à
   *    `organizationId`. Le repo `findById` ne scope PAS par org (le
   *    pattern repo est pure lookup PK). La vérification est faite
   *    après le fetch (`row.organizationId === organizationId`), sinon
   *    throw 404.
   *
   * @throws `NotFoundException` (404, `verifications.not_found`) —
   *         introuvable OU hors org.
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    organizationId: string,
    verificationId: string,
  ): Promise<PlatformVerificationResponse> {
    const row = await this.repo.findByIdForPlatform(ctx, verificationId);
    if (!row || row.organizationId !== organizationId) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Vérification introuvable',
        status: 404,
        detail:
          'Cette vérification n’existe pas ou n’appartient pas à cette organisation.',
        code: 'verifications.not_found',
      });
    }
    const { organizationName, ...verification } = row;
    return { ...this.toResponse(verification), organizationName };
  }

  /**
   * Retourne la **dernière** vérification d'un `checkType` donné
   * (`niu`, `identity` ou `activity`) pour l'organisation courante.
   *
   * Alimente les widgets de statut "dernière vérification NIU : il y a
   * 3 jours" côté frontend. Retourne la ligne la plus récente
   * (`ORDER BY checked_at DESC LIMIT 1`).
   *
   * @param ctx       Contexte tenant (`organizationId` requis)
   * @param checkType Type de contrôle à rechercher
   * @returns Le DTO de la dernière vérification de ce type
   *
   * @throws InternalServerErrorException (500) si `organizationId`
   *         absent (bug de câblage côté contrôleur)
   * @throws NotFoundException (404, code `verifications.none_for_type`)
   *         si aucune vérification de ce type n'a encore été enregistrée
   *         pour cette organisation
   */
  async findLatestByType(
    ctx: RequestContext,
    checkType: VerificationCheckType,
  ): Promise<VerificationResponse> {
    const orgId = this.requireOrgId(ctx);
    const row = await this.repo.findLatestByType(ctx, orgId, checkType);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Aucune vérification',
        status: 404,
        detail: `Aucune vérification de type "${checkType}" n’a encore été enregistrée pour cette organisation.`,
        code: 'verifications.none_for_type',
      });
    }
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne de vérification (append-only). `checkedBy` est
   * déduit du `source` :
   *   - `manual_review` → `ctx.userId` (l'appelant est authentifié)
   *   - `integration`   → `null` (appel API sans intervention humaine)
   *
   * @param ctx Contexte tenant (`organizationId` + `userId` requis)
   * @param dto Champs validés par Zod au contrôleur
   * @returns Le DTO de la ligne créée
   *
   * @throws InternalServerErrorException (500) si `organizationId`
   *         absent, ou si `source='manual_review'` mais `ctx.userId`
   *         null (bug de câblage côté SessionGuard)
   */
  async create(
    ctx: RequestContext,
    dto: CreateVerificationDto,
  ): Promise<VerificationResponse> {
    const orgId = this.requireOrgId(ctx);

    // Déduit checkedBy selon la source (CHECK DB organization_verifications_actor)
    let checkedBy: string | null = null;
    if (dto.source === 'manual_review') {
      if (!ctx.userId) {
        throw new InternalServerErrorException(
          'OrganizationVerificationsService : checkedBy requis pour ' +
            'source="manual_review" mais ctx.userId est null.',
        );
      }
      checkedBy = ctx.userId;
    }

    const row = await this.repo.create(ctx, orgId, checkedBy, dto);
    this.logger.log(
      `Vérification enregistrée (id=${row.id}, checkType=${dto.checkType}, ` +
        `result=${dto.result}, source=${dto.source})`,
    );
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'OrganizationVerificationsService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Mappe `OrganizationVerificationsRow` → `VerificationResponse`.
   * `checkedAt` (Date) → ISO 8601.
   */
  private toResponse(row: OrganizationVerificationsRow): VerificationResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      checkType: row.checkType,
      result: row.result,
      source: row.source,
      externalReference: row.externalReference,
      checkedBy: row.checkedBy,
      checkedAt: row.checkedAt.toISOString(),
      details: row.details,
    };
  }
}

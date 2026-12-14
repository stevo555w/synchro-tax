/**
 * Rôle : Règles métier HTTP-facing de `business_parties` — CRUD des
 * clients et fournisseurs d'une organisation (UC-03, UC-04, UC-06).
 * Aucune requête SQL ici : tout est délégué à
 * `BusinessPartiesRepository`.
 *
 * ⚠️ **Pas de use-case pour ce module** — les tiers sont de la
 *    configuration relationnelle (pas de workflow multi-tables, pas de
 *    génération de séquence, pas d'audit obligatoire côté application
 *    — les triggers DB `business_parties_row_version` et
 *    `business_parties_set_updated_at` bumpent automatiquement). Le
 *    service fait le **mapping row → DTO**, le **404 mapping**, la
 *    **distinction 404/409 sur le verrou optimiste**, et la
 *    **distinction 404/409 sur l'archivage**.
 *
 * ⚠️ **`findByOrgAndUser` ABSENTE du service** — cette méthode du repo
 *    (`{id, isCustomer, isSupplier}`) est consommée UNIQUEMENT par des
 *    use-cases internes (`LoginByOrgUseCase`, `AcceptInvitationUseCase`)
 *    qui vont directement au repo. Exposer un passthrough dans le
 *    service créerait une surface d'API inutile (aucune route HTTP ne
 *    l'utilise).
 *
 * ⚠️ **`delete` (hard DELETE) ABSENTE du service** — le hard DELETE
 *    est réservé aux scripts de cleanup admin (hors périmètre API).
 *    L'API expose `archive()` (soft-delete), qui préserve les FK
 *    historiques (`accounting_entries.party_id`, `invoices.party_id`,
 *    `customer_advances.party_id`).
 *
 * ⚠️ **Verrou optimiste V2** — `update()` accepte un `rowVersion`
 *    optionnel dans le body. Si fourni :
 *      - `expectedRowVersion` → `WHERE ... AND row_version = $N`
 *      - succès → nouveau `row_version` (bumpé par trigger)
 *      - 0 rows → distinguer 404 (introuvable) de 409 (version
 *        périmée, un autre admin a modifié entre-temps) via un
 *        `findById` de contrôle
 *    Si absent → last-write-wins (V1 par défaut, acceptable pour des
 *    modifications rares et humaines).
 *
 * ⚠️ **`archive()` — distinction 404 / 409** :
 *      - `findById` après `archive()` null → 404 (jamais existé)
 *      - `findById` après `archive()` non-null → 409 (déjà archivé —
 *        un double-archive perdrait le `archived_at` original, la
 *        garde SQL `WHERE archived_at IS NULL` du repo évite cette
 *        perte silencieuse)
 *
 * ⚠️ **404 uniforme** — un id inconnu ET un id d'une autre org
 *    (filtré par RLS) renvoient le même 404 `business_parties.not_found`
 *    (pas de fuite d'information).
 *
 * ⚠️ **`create` — `organizationId` déduit de `ctx`** — le body
 *    `CreateBusinessPartyDto` n'expose PAS `organizationId`
 *    (Zod `.strict()`). Le service le récupère depuis `ctx`.
 *
 * ⚠️ **`create` — attributions forcées côté repo** — `signupSource =
 *    'manual'`, `userId = NULL`, `invitedBy = NULL`, `signupAt = NULL`.
 *    Le service ne peut PAS les override (pas dans le DTO de création).
 *    Le lien compte ↔ tiers se fait UNIQUEMENT via `createForUser`
 *    (interne aux use-cases d'inscription / invitation).
 *
 * ⚠️ **Dates → ISO 8601** — `createdAt`, `updatedAt`, `signupAt`
 *    (nullable), `archivedAt` (nullable) sont des `Date` / `Date | null`
 *    en base. Le service les sérialise en ISO 8601 (ou `null` si
 *    absent).
 *
 * ⚠️ **Aucun throw pour `list`** — une page vide est un résultat
 *    valide (l'UI affiche « aucun tiers »).
 *
 * Dépend de :
 *   - `./business-parties.repository.ts` (`findById`, `list`,
 *     `create`, `update`, `archive`, type `BusinessPartiesRow`)
 *   - `./business-parties.dto.ts` (`BusinessPartyResponse`,
 *     `ListBusinessPartiesResponseDto`,
 *     `ListBusinessPartiesQuery`, `CreateBusinessPartyDto`,
 *     `UpdateBusinessPartyDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `business_parties` (via repo).
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
 *   - `0024_organization_marketplace`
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
  BusinessPartyResponse,
  CreateBusinessPartyDto,
  ListBusinessPartiesQuery,
  ListBusinessPartiesResponseDto,
  UpdateBusinessPartyDto,
} from './business-parties.dto';
import {
  BusinessPartiesRepository,
  type BusinessPartiesRow,
} from './business-parties.repository';

@Injectable()
export class BusinessPartiesService {
  private readonly logger = new Logger(BusinessPartiesService.name);

  constructor(private readonly repo: BusinessPartiesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un tiers par son UUID (PK), scopé à l'organisation
   * courante (RLS).
   *
   * ⚠️ **Inclut les tiers archivés** — le repo `findById` ne filtre
   *    PAS sur `archived_at`. Un client qui veut consulter un tiers
   *    archivé (UI admin historique) peut le faire via GET /:id, même
   *    si `list` l'exclut par défaut. C'est cohérent avec la logique
   *    « soft-delete = caché des listes, pas des détails ».
   *
   * @param ctx Contexte requête (RLS + `organizationId` posé par le
   *            `SessionGuard`)
   * @param id  UUID du tiers
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `business_parties.not_found`) si
   *         introuvable ou hors périmètre RLS
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<BusinessPartyResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres (`isCustomer`, `isSupplier`,
   * `includeArchived`, `hasUser`, `q`, `countryCode`).
   *
   * Tri : `createdAt DESC, id DESC` — les tiers les plus récents en
   * premier. Curseur opaque base64url (format `{c: ISO, i: uuid}`).
   *
   * ⚠️ **`includeArchived` par défaut `false`** — les tiers archivés
   *    sont EXCLUS par défaut (cohérent avec l'index partiel
   *    `business_parties_org_idx WHERE archived_at IS NULL`).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide.
   *
   * @param ctx   Contexte requête
   * @param query Filtres + pagination (validés par Zod côté contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: RequestContext,
    query: ListBusinessPartiesQuery,
  ): Promise<ListBusinessPartiesResponseDto> {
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
   * Crée un nouveau tiers (client et/ou fournisseur) SANS compte
   * applicatif.
   *
   * ⚠️ **`signupSource = 'manual'` forcé** — le repo le pose. Le body
   *    Zod n'expose PAS ce champ (`.strict()` rejette les clés
   *    inconnues). Toute création via cette route est une saisie
   *    admin manuelle (import, prospect, tiers historique).
   *
   * ⚠️ **Contraintes métier enforced par Zod + DB** :
   *    - `isCustomer || isSupplier` (au moins un vrai) — Zod `.superRefine()`
   *      + CHECK DB `business_parties_has_role`
   *    - `taxIdentifier` ⇔ `taxIdentifierScheme` (pair ou absent) —
   *      Zod `.superRefine()` + CHECK DB `business_parties_identifier_pair`
   *    - `taxIdentifier` UPPERCASE — Zod `.toUpperCase()` + CHECK DB
   *      `business_parties_niu_check`
   *
   * ⚠️ **FK composites** — si `countryCode` ou `taxIdentifierScheme`
   *    ne pointent pas vers une ligne existante, SQLSTATE 23503 → 409
   *    via le filtre global (le use-case peut pré-checker pour un
   *    message plus clair, rare).
   *
   * @param ctx   Contexte requête
   * @param input Body validé par `CreateBusinessPartySchema`
   * @returns Le DTO créé (`signupSource = 'manual'`, `userId = null`)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug de câblage — `SessionGuard` manquant)
   * @throws ConflictException (409) si code pays / schéma
   *         d'identifiant inexistant (23503 via filtre)
   */
  async create(
    ctx: RequestContext,
    input: CreateBusinessPartyDto,
  ): Promise<BusinessPartyResponse> {
    const organizationId = this.requireOrgId(ctx);
    const row = await this.repo.create(ctx, organizationId, input);
    this.logger.log(
      `Tiers créé (id=${row.id}, name="${row.name}", org=${organizationId}, ` +
        `manual)`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement un tiers.
   *
   * ⚠️ **Champs IMMUABLES exclus** — `id`, `organizationId`, `userId`,
   *    `signupSource`, `invitedBy`, `signupAt`, `createdAt` ne sont
   *    JAMAIS dans le SET. Exclus du `UpdateBusinessPartyDto` par
   *    construction (`.strict()`).
   *
   * ⚠️ **Verrou optimiste optionnel** — si `dto.rowVersion` est
   *    fourni :
   *      - `WHERE ... AND row_version = $N` sur l'UPDATE
   *      - succès → nouveau `row_version` (bumpé par trigger)
   *      - 0 rows → **re-fetch** `findById` pour distinguer :
   *        - row absente → 404 `business_parties.not_found`
   *        - row présente → 409 `business_parties.version_conflict`
   *          (un autre admin a modifié le tiers entre le fetch du
   *          client et notre UPDATE)
   *    Si `dto.rowVersion` absent → last-write-wins (V1 acceptable).
   *
   * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
   *    UPDATE inutile (PATCH idempotent).
   *
   * ⚠️ **Contraintes métier enforced par DB** — `is_customer ||
   *    is_supplier` et pair `tax_identifier`/`tax_identifier_scheme` :
   *    le DTO ne connaît pas l'état actuel, donc ces invariants sont
   *    délégués aux CHECK DB → 23514 → **422** via le filtre global.
   *
   * @param ctx Contexte requête
   * @param id  UUID du tiers
   * @param dto Champs validés par `UpdateBusinessPartySchema`
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404) si le tiers est introuvable
   * @throws ConflictException (409) si `dto.rowVersion` fourni et
   *         version périmée (`business_parties.version_conflict`)
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateBusinessPartyDto,
  ): Promise<BusinessPartyResponse> {
    const expectedRowVersion = dto.rowVersion;

    const row = await this.repo.update(ctx, id, dto, expectedRowVersion);
    if (!row) {
      // Distinguer 404 (introuvable) de 409 (version périmée).
      // Le re-fetch n'est fait que si rowVersion était fourni (sinon
      // l'UPDATE sans garde aurait matché toutes les rows existantes —
      // un null signifie forcément row absente → 404 direct).
      if (expectedRowVersion !== undefined) {
        const exists = await this.repo.findById(ctx, id);
        if (exists) {
          throw new ConflictException({
            type: 'https://guc.cm/errors/conflict',
            title: 'Version du tiers périmée',
            status: 409,
            detail:
              `La version attendue (${expectedRowVersion}) ne correspond ` +
              `plus à la version actuelle (${exists.rowVersion}). Un autre ` +
              `administrateur a probablement modifié ce tiers entre-temps. ` +
              `Rechargez la page et réessayez.`,
            code: 'business_parties.version_conflict',
          });
        }
      }
      throw this.notFound();
    }

    this.logger.log(`Tiers mis à jour (id=${id}, version=${row.rowVersion})`);
    return this.toResponse(row);
  }

  /**
   * Archive un tiers (soft-delete via `archived_at`).
   *
   * ⚠️ **Soft-delete TERMINAL V1** — aucun `unarchive` n'est exposé.
   *    Un tiers archivé reste lisible en base (FK historiques : factures,
   *    écritures, avances) mais est exclu de `list` par défaut. Sa
   *    réactivation nécessite un ticket admin + UPDATE manuel en base
   *    (hors périmètre API V1).
   *
   * ⚠️ **Distinction 404 vs 409** :
   *      - le repo applique `WHERE id = $1 AND archived_at IS NULL`
   *        → second appel retourne null (idempotence SQL)
   *      - `findById` après le `null` :
   *        - row absente → 404 (jamais existé)
   *        - row présente → 409 `business_parties.already_archived`
   *          (un double-archive perdrait le `archived_at` original)
   *
   * @param ctx Contexte requête
   * @param id  UUID du tiers
   * @returns void (204 No Content côté contrôleur)
   *
   * @throws NotFoundException (404) si le tiers est introuvable
   * @throws ConflictException (409) si le tiers est déjà archivé
   *         (`business_parties.already_archived`)
   */
  async archive(ctx: RequestContext, id: string): Promise<void> {
    const row = await this.repo.archive(ctx, id);
    if (!row) {
      const exists = await this.repo.findById(ctx, id);
      if (exists) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Tiers déjà archivé',
          status: 409,
          detail:
            `Le tiers "${exists.name}" est déjà archivé ` +
            `(le ${exists.archivedAt?.toISOString() ?? 'inconnu'}). ` +
            `Un tiers archivé est exclu de \`list\` par défaut ; ` +
            `utilisez \`includeArchived=true\` pour le lister.`,
          code: 'business_parties.already_archived',
        });
      }
      throw this.notFound();
    }
    this.logger.log(`Tiers archivé (id=${id}, name="${row.name}")`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par `SessionGuard`
   * (depuis `user_sessions.organization_id`). Son absence est un bug de
   * câblage (route sans session) → 500.
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'BusinessPartiesService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par SessionGuard (session active).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de tiers.
   * Centralisé pour ne pas dupliquer le format ProblemDetails.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Tiers introuvable',
      status: 404,
      detail:
        'Aucun tiers ne correspond à cet identifiant dans cette ' +
        'organisation.',
      code: 'business_parties.not_found',
    });
  }

  /**
   * Mapping exhaustif `BusinessPartiesRow → BusinessPartyResponse`.
   *
   * ⚠️ **Dates → ISO 8601** — `createdAt`, `updatedAt`, `signupAt`
   *    (nullable), `archivedAt` (nullable).
   *
   * ⚠️ **Aucune conversion de type** — les champs booléens, strings et
   *    nullables passent tels quels (pas de transformation).
   */
  private toResponse(row: BusinessPartiesRow): BusinessPartyResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      name: row.name,
      isCustomer: row.isCustomer,
      isSupplier: row.isSupplier,
      phone: row.phone,
      email: row.email,
      city: row.city,
      address: row.address,
      logoUrl: row.logoUrl,
      taxIdentifier: row.taxIdentifier,
      taxIdentifierScheme: row.taxIdentifierScheme,
      countryCode: row.countryCode,
      notes: row.notes,
      userId: row.userId,
      signupSource: row.signupSource,
      invitedBy: row.invitedBy,
      signupAt: row.signupAt ? row.signupAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
      rowVersion: row.rowVersion,
    };
  }
}

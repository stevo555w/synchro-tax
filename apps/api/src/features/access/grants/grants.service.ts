/**
 * Rôle : Règles métier de `platform_role_assignments` — lecture du
 * catalogue d'assignations + révocation sémantique. Aucune requête SQL
 * métier ici : tout est délégué au repository.
 *
 * ⚠️ **PAS de `create` dans ce service** — la création est orchestrée
 *    par `AssignPlatformRoleUseCase` (Vague 4) qui vérifie
 *    l'utilisateur cible (actif), le rôle (scope plateforme),
 *    refuse tout rôle déjà actif dans l'un ou l'autre scope, crée
 *    l'assignation sans remplacement implicite, et journalise dans
 *    `audit_events`. Dupliquer cette orchestration
 *    dans le service créerait deux voies de mutation divergentes.
 *    Le contrôleur injecte les DEUX collaborateurs :
 *      - `AssignPlatformRoleUseCase` → POST
 *      - `PlatformRoleAssignmentsService` → GET / DELETE
 *
 * ⚠️ **`revoke` = révocation sémantique** — pas un hard delete. Le
 *    repo positionne `revoked_at` + `revoked_by` (via `WHERE id = $1
 *    AND revoked_at IS NULL`). L'assignation reste en base pour
 *    l'audit permanent (RGPD). Aucun `unrevoke`, aucun `delete`.
 *
 * ⚠️ **`revoke` — orchestration minimale** (3 étapes) :
 *      1. `findById` → 404 si introuvable (distinguer de « déjà
 *         révoqué », qui est un 409) ;
 *      2. `repo.revoke` (retourne `null` si déjà révoquée — course
 *         entre findById et UPDATE) → 409 ;
 *      3. Journalisation `audit_events` (action
 *         `access.platform_role.revoked`) — best-effort, une erreur
 *         d'audit ne fait PAS échouer la révocation (l'update DB a
 *         déjà commit).
 *    Cette orchestration reste dans le service (pas de use-case) :
 *    elle ne fait intervenir qu'un repo + une seule écriture SQL
 *    directe (audit), sans collaborateur externe. Le seuil
 *    d'extraction en use-case n'est pas atteint.
 *
 * ⚠️ **`revokedBy` / `revokedAt` déduits côté serveur** — le service
 *    utilise `ctx.userId` (SessionGuard) et `now()` (trigger SQL).
 *    Le body Zod (`RevokePlatformRoleAssignmentSchema`) n'expose QUE
 *    `reason` — la traçabilité ne peut pas être falsifiée par le
 *    client.
 *
 * ⚠️ **`revoke.reason` NON stocké dans la ligne** — la table
 *    `platform_role_assignments` n'a pas de colonne
 *    `revocation_reason`. Le motif est journalisé dans
 *    `audit_events.reason` (source de vérité pour les audits RGPD).
 *    Voir JSDoc du repository `revoke()` pour la justification.
 *
 * ⚠️ **Pas de vérification `is_system`** — les rôles assignables via
 *    cette table sont par définition `scope_kind = 'platform'`, et
 *    leur `is_system` est `true` (seed). La vérification de scope
 *    est faite par `AssignPlatformRoleUseCase` à la création ; à la
 *    révocation, on ne re-vérifie pas le rôle (déréférencé via FK
 *    `ON DELETE NO ACTION` — impossible qu'il disparaisse).
 *
 * Dépend de :
 *   - `./grants.repository.ts` (`findById`, `list`,
 *     `revoke`, type `PlatformRoleAssignmentsRow`)
 *   - `./grants.dto.ts`
 *     (`PlatformRoleAssignmentResponse`,
 *     `ListPlatformRoleAssignmentsResponseDto`,
 *     `ListPlatformRoleAssignmentsQuery`,
 *     `RevokePlatformRoleAssignmentDto`)
 *   - `apps/api/src/database/tenant-context.ts`
 *     (`TenantContextRunner` — pour l'audit best-effort)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `platform_role_assignments` (SELECT +
 *   UPDATE), `audit_events` (INSERT best-effort) — via repo +
 *   runner.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  ListPlatformRoleAssignmentsQuery,
  ListPlatformRoleAssignmentsResponseDto,
  PlatformRoleAssignmentListItemResponse,
  PlatformRoleAssignmentResponse,
  RevokePlatformRoleAssignmentDto,
} from './grants.dto';
import {
  PlatformRoleAssignmentsRepository,
  type PlatformRoleAssignmentListRow,
  type PlatformRoleAssignmentsRow,
} from './grants.repository';

@Injectable()
export class PlatformRoleAssignmentsService {
  private readonly logger = new Logger(PlatformRoleAssignmentsService.name);

  constructor(
    private readonly repo: PlatformRoleAssignmentsRepository,
    private readonly runner: TenantContextRunner,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une assignation par son UUID (PK).
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'assignation
   * @returns Le DTO complet (active ou révoquée — l'historique est
   *          lisible)
   *
   * @throws NotFoundException (404, `platform_role_assignments.not_found`)
   *         si introuvable ou hors du périmètre RLS
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<PlatformRoleAssignmentResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres (`userId`, `roleId`, `isActive`, `q`).
   *
   * Tri : `grantedAt DESC, id DESC`. Curseur opaque base64url.
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide. Un
   *    filtre `userId` sur un utilisateur inexistant retourne `[]`
   *    (pas 404 — la ressource manquante serait l'utilisateur, pas
   *    l'assignation ; c'est le rôle du module `auth` de valider).
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod côté contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: RequestContext,
    query: ListPlatformRoleAssignmentsQuery,
  ): Promise<ListPlatformRoleAssignmentsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toListResponse(r)),
      nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — RÉVOCATION SÉMANTIQUE (pas de delete)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque une assignation (UPDATE ciblé : `revoked_at` + `revoked_by`).
   *
   * **Séquence** :
   *   1. `findById` → 404 si introuvable.
   *   2. Vérifie `revokedAt === null` → 409 si déjà révoquée
   *      (l'état est déjà dans la ligne — pas besoin de toucher la DB
   *      pour le détecter, mais on le fait proprement pour un message
   *      d'erreur clair).
   *   3. `repo.revoke` (retourne `null` si la row a été révoquée
   *      entre-temps par une autre requête → 409 « race »).
   *   4. Journalisation `audit_events` (action
   *      `access.platform_role.revoked`, `outcome = success`) —
   *      best-effort, un échec d'audit ne fait PAS échouer la
   *      révocation.
   *
   * ⚠️ **`ctx.userId` DOIT être `revokedBy`** — le service l'impose
   *    (déduit du contexte, jamais fourni par le client).
   *
   * ⚠️ **`reason` NON persisté dans la ligne** — journalisé dans
   *    `audit_events.reason` uniquement (voir JSDoc du repo).
   *
   * ⚠️ **Idempotence de surface** — un second appel sur la même
   *    assignation retourne 409 (pas 200 idempotent). Le client sait
   *    que l'action a déjà été effectuée — meilleur signal que
   *    silence silencieux.
   *
   * @param ctx  Contexte tenant (RLS + `userId` requis)
   * @param id   UUID de l'assignation à révoquer
   * @param dto  Body validé par `RevokePlatformRoleAssignmentSchema`
   *             (uniquement `reason`)
   * @returns La ligne révoquée (`revokedAt` + `revokedBy` renseignés)
   *
   * @throws NotFoundException (404, `platform_role_assignments.not_found`)
   *         si l'id n'existe pas
   * @throws ConflictException (409,
   *         `platform_role_assignments.already_revoked`) si
   *         l'assignation est déjà révoquée, ou si une course la
   *         révoque entre findById et repo.revoke
   */
  async revoke(
    ctx: RequestContext,
    id: string,
    dto: RevokePlatformRoleAssignmentDto,
  ): Promise<PlatformRoleAssignmentResponse> {
    // ── 1. Résolution (404 propre) ───────────────────────────────────
    const existing = await this.repo.findById(ctx, id);
    if (!existing) throw this.notFound();

    // ── 2. Déjà révoquée → 409 ───────────────────────────────────────
    if (existing.revokedAt !== null) {
      throw this.alreadyRevoked();
    }

    // ── 3. Révocation (retourne null sur course) ────────────────────
    // Le `ctx.userId` DOIT être défini (SessionGuard) — un appel sans
    // userId est un bug de câblage, pas un cas métier.
    if (!ctx.userId) {
      throw new Error(
        'PlatformRoleAssignmentsService.revoke : ctx.userId manquant ' +
          '(SessionGuard ?)',
      );
    }
    const revoked = await this.repo.revoke(ctx, id, ctx.userId, dto.reason);
    if (!revoked) {
      // Course : une autre requête a révoqué entre findById et
      // revoke. L'état final est correct (révoquée), mais on
      // retourne 409 pour signaler que notre UPDATE n'a pas eu
      // d'effet (le client peut re-lire l'état s'il le souhaite).
      throw this.alreadyRevoked();
    }

    // ── 4. Audit best-effort (n'invalide pas la révocation) ─────────
    await this.auditRevoke(ctx, {
      assignmentId: revoked.id,
      userId: revoked.userId,
      roleId: revoked.roleId,
      reason: dto.reason,
      previousReason: existing.reason,
    });

    this.logger.log(
      `Assignation plateforme révoquée (id=${id}, user=${revoked.userId}, ` +
        `role=${revoked.roleId}, by=${ctx.userId})`,
    );

    // ── 5. Réponse (row révoquée, ISO-sérialisée) ───────────────────
    return this.toResponse(revoked);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne `audit_events` pour tracer la révocation
   * (best-effort — l'échec est loggé, pas propagé).
   *
   * ⚠️ **Une erreur d'audit ne fait JAMAIS échouer la révocation** —
   *    l'UPDATE `platform_role_assignments` est déjà commit. Sans
   *    cette tolérance, une panne de la table `audit_events` (rare
   *    mais possible : lock, disque plein) rendrait l'API de
   *    révocation indisponible, ce qui violerait la conformité RGPD
   *    (droit à la révocation).
   *
   * ⚠️ **`organization_id = null`** — l'événement est plateforme-level
   *    (pas org-scoped). Le `ctx.organizationId` du requérant n'est
   *    PAS propagé — un admin qui révoque en étant dans un contexte
   *    org ne crée pas un audit attribué à cette org.
   *
   * @param ctx  Contexte requête (pour `userId` + `correlationId`)
   * @param meta Métadonnées structurées
   */
  private async auditRevoke(
    ctx: RequestContext,
    meta: {
      assignmentId: string;
      userId: string;
      roleId: string;
      reason: string;
      previousReason: string;
    },
  ): Promise<void> {
    try {
      await this.runner.run(
        { userId: ctx.userId, organizationIds: ctx.organizationIds },
        async (q) => {
          await q.query(
            `INSERT INTO audit_events
               (actor_type, actor_user_id, organization_id, action,
                object_type, object_id, outcome, reason, correlation_id,
                ip_address, metadata)
             VALUES
               ('user', $1, NULL, 'access.platform_role.revoked',
                'platform_role_assignment', $2, 'success', $3, $4,
                NULL, $5::jsonb)`,
            [
              ctx.userId,
              meta.assignmentId,
              meta.reason,
              ctx.correlationId,
              JSON.stringify({
                assignmentId: meta.assignmentId,
                userId: meta.userId,
                roleId: meta.roleId,
                reason: meta.reason,
                previousGrantReason: meta.previousReason,
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit platform_role.revoked ignoré : ${(err as Error).message}`,
      );
    }
  }

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Assignation de rôle plateforme introuvable',
      status: 404,
      detail:
        'Aucune assignation ne correspond à cet identifiant. Utiliser ' +
        'GET /v1/access/platform-roles pour la liste paginée.',
      code: 'platform_role_assignments.not_found',
    });
  }

  /**
   * Fabrique une `ConflictException` pour une assignation déjà
   * révoquée.
   *
   * ⚠️ **Message volontairement neutre** — ne pas révéler si l'état
   *    a été détecté au `findById` ou lors de la course `revoke`.
   *    Un attaquant ne doit pas pouvoir déduire s'il y a eu race
   *    condition (peut révéler la présence d'autres admins actifs).
   */
  private alreadyRevoked(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Assignation déjà révoquée',
      status: 409,
      detail:
        'Cette assignation est déjà révoquée. Une révocation est ' +
        'terminale — pour re-accorder le rôle, créer une nouvelle ' +
        'assignation.',
      code: 'platform_role_assignments.already_revoked',
    });
  }

  /**
   * Mapping exhaustif `PlatformRoleAssignmentsRow →
   * PlatformRoleAssignmentResponse`.
   *
   * ⚠️ **Conversion `Date → ISO string`** sur `grantedAt` et
   *    `revokedAt` (nullable).
   *
   * ⚠️ **`revokedAt` / `revokedBy`** — préservés tels quels
   *    (`string | null`, `string | null`).
   */
  private toResponse(
    row: PlatformRoleAssignmentsRow,
  ): PlatformRoleAssignmentResponse {
    return {
      id: row.id,
      userId: row.userId,
      roleId: row.roleId,
      taxScopeCountryCode: row.taxScopeCountryCode,
      reason: row.reason,
      grantedBy: row.grantedBy,
      grantedAt: row.grantedAt.toISOString(),
      revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
      revokedBy: row.revokedBy,
    };
  }

  /**
   * Convertit une ligne de liste enrichie en DTO OpenAPI paginé.
   *
   * @param row Ligne d'attribution avec les libellés utilisateur et rôle.
   * @returns Assignation sérialisée avec ses métadonnées de présentation.
   */
  private toListResponse(
    row: PlatformRoleAssignmentListRow,
  ): PlatformRoleAssignmentListItemResponse {
    return {
      ...this.toResponse(row),
      userFullName: row.userFullName,
      userEmail: row.userEmail,
      roleCode: row.roleCode,
      roleLabel: row.roleLabel,
      grantedByFullName: row.grantedByFullName,
      revokedByFullName: row.revokedByFullName,
    };
  }
}

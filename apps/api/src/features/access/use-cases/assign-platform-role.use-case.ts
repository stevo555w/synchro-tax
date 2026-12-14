/**
 * Rôle : Cas d'usage « attribuer un rôle plateforme à un utilisateur »
 * — orchestre les vérifications d'existence, l'attribution atomique à un
 * compte sans rôle actif dans les scopes plateforme et organisationnel,
 * et la journalisation dans
 * `audit_events`.
 *
 * ⚠️ **Attribution sans remplacement** :
 *    - Aucun rôle existant n'est révoqué implicitement.
 *    - Le repository verrouille la ligne `users` avant la vérification des
 *      deux scopes et l'insertion, afin de sérialiser les demandes.
 *    - L'index unique partiel `platform_role_assignments_one_active_per_user_key`
 *      protège aussi les insertions qui contournent le use-case.
 *
 * ⚠️ **Anti-doublon — deux niveaux** :
 *    - **Applicatif** : verrouille le compte et refuse tout rôle existant
 *      dans les deux scopes.
 *    - **Base** : un index unique partiel sur `user_id` empêche toute
 *      seconde attribution active, même depuis un autre chemin d'écriture.
 *
 * ⚠️ **Atomicité de la création** : verrou, vérification des scopes et
 *    insertion sont transactionnels. L'audit reste best-effort après
 *    commit pour ne jamais annuler une attribution métier réussie.
 *
 * ⚠️ **Journalisation obligatoire (best-effort)** :
 *    Un événement `platform_role.assigned` est inséré dans `audit_events`
 *    pour chaque exécution réussie. Si l'INSERT d'audit échoue (panne,
 *    contrainte), le use-case **ne lève PAS d'exception** — l'assignation
 *    métier a réussi, l'audit est un side-effect. Un log WARN est émis.
 *
 * ⚠️ **`grantedBy` = `ctx.userId`** — jamais fourni par le client. Le
 *    body Zod (`CreatePlatformRoleAssignmentSchema`) n'expose PAS ce
 *    champ, ce qui empêche un admin de falsifier la traçabilité.
 *
 * ⚠️ **Vérification du rôle `scope_kind`** :
 *    `RolesRepository.findById` charge le rôle cible et le use-case
 *    rejette avec **400 `roles.not_platform_scope`** si
 *    `scopeKind !== 'platform'`. Cette vérification est **redondante**
 *    avec le trigger DB `platform_role_assignments_scope` (qui retourne
 *    SQLSTATE 23514 → 409), mais produit un **message d'erreur plus
 *    clair** côté client (400 vs 409, code spécifique).
 *
 * ⚠️ **Vérification du statut user** :
 *    Seul `status = 'active'` est autorisé. Les autres statuts
 *    (`pending_verification`, `locked`, `disabled`, `anonymized`)
 *    retournent **400 `users.not_active`** avec le statut actuel dans
 *    le message.
 *
 * Dépend de :
 *   - `../permissions/permissions.repository.ts` — non utilisé
 *     directement (les permissions viennent du rôle, pas du use-case)
 *   - `../roles/roles.repository.ts` (`findById`, type `RolesRow`)
 *   - `../grants/grants.repository.ts`
 *     (`findActiveByUser`, `createForUnassignedUser`,
 *     type `PlatformRoleAssignmentsRow`)
 *   - `../grants/grants.dto.ts`
 *     (`CreatePlatformRoleAssignmentDto`, `PlatformRoleAssignmentResponse`)
 *   - `apps/api/src/features/auth/users/users.repository.ts`
 *     (`findById`, type `UserRow`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContextRunner`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT)
 *   - `roles` (SELECT)
 *    - `platform_role_assignments` (INSERT transactionnel)
 *   - `audit_events` (INSERT best-effort)
 *
 * Migrations d'origine :
 *   - `0002_identity`
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';
import type {
  CreatePlatformRoleAssignmentDto,
  PlatformRoleAssignmentResponse,
} from '../grants/grants.dto';
import {
  PlatformRoleAssignmentsRepository,
  type PlatformRoleAssignmentsRow,
} from '../grants/grants.repository';
import { RolesRepository } from '../roles/roles.repository';

@Injectable()
export class AssignPlatformRoleUseCase {
  private readonly logger = new Logger(AssignPlatformRoleUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly roles: RolesRepository,
    private readonly assignments: PlatformRoleAssignmentsRepository,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Attribue un rôle plateforme à un utilisateur.
   *
   * Séquence :
   *   1. Valide `ctx.userId` (SessionGuard).
   *   2. Charge et valide l'utilisateur cible (`findById` + status active).
   *   3. Charge et valide le rôle cible (`findById` + scope platform).
   *   4. Attribue le rôle uniquement si le compte n'a aucune attribution
   *      active, plateforme ou organisationnelle (`grantedBy = ctx.userId`).
   *   5. Journalise `platform_role.assigned` dans `audit_events`
   *      (best-effort).
   *
   * @param ctx   Contexte requête (`userId` + `correlationId` requis)
   * @param input Body validé par `CreatePlatformRoleAssignmentSchema`
   *              (reason ≥ 5 chars via CHECK DB + Zod)
   * @returns La nouvelle assignation mappée au DTO public
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` est null
   *         (bug de câblage — SessionGuard absent)
   * @throws NotFoundException (404) si l'utilisateur cible ou le rôle
   *         n'existe pas
   * @throws BadRequestException (400) si l'utilisateur n'est pas
   *         `active`, ou si le rôle n'est pas `scope_kind = 'platform'`
   * @throws ConflictException (409 via le filtre global) si un rôle existe
   *         déjà ou si l'index d'unicité actif par utilisateur est violé
   */
  async execute(
    ctx: RequestContext,
    input: CreatePlatformRoleAssignmentDto,
  ): Promise<PlatformRoleAssignmentResponse> {
    // ── 1. Garde-fou SessionGuard ────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'AssignPlatformRoleUseCase : userId manquant (SessionGuard ?)',
      );
    }
    const grantedBy = ctx.userId;

    // ── 2. Vérifie l'utilisateur cible ───────────────────────────────
    const user = await this.users.findById(ctx, input.userId);
    if (!user) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        detail: `Aucun utilisateur avec l’identifiant ${input.userId}.`,
        code: 'users.not_found',
      });
    }
    if (user.status !== 'active') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Utilisateur non actif',
        status: 400,
        detail:
          `L’utilisateur ${input.userId} est dans le statut « ` +
          `${user.status} ». Seuls les comptes « active » peuvent ` +
          `recevoir un rôle plateforme.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Vérifie le rôle cible ─────────────────────────────────────
    const role = await this.roles.findById(ctx, input.roleId);
    if (!role) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Rôle introuvable',
        status: 404,
        detail: `Aucun rôle avec l’identifiant ${input.roleId}.`,
        code: 'roles.not_found',
      });
    }
    if (role.scopeKind !== 'platform') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Rôle non plateforme',
        status: 400,
        detail:
          `Le rôle ${role.code} est de portée « ${role.scopeKind} ». ` +
          `Seuls les rôles de portée « platform » peuvent être attribués ` +
          `via platform_role_assignments.`,
        code: 'roles.not_platform_scope',
      });
    }
    if (input.taxScopeCountryCode != null && role.code !== 'rules_validator') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Portée fiscale incompatible',
        status: 400,
        detail:
          'Une portée fiscale par pays ne peut être attribuée qu’au rôle ' +
          'de validateur des règles fiscales.',
        code: 'roles.tax_scope_not_supported',
      });
    }

    // ── 4. Vérifie les deux scopes et attribue sans remplacement ─────
    const creation = await this.assignments.createForUnassignedUser(ctx, {
      userId: input.userId,
      roleId: input.roleId,
      taxScopeCountryCode: input.taxScopeCountryCode ?? null,
      reason: input.reason,
      grantedBy,
    });
    if (!creation) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Utilisateur non actif',
        status: 400,
        detail:
          `L’utilisateur ${input.userId} n’est plus actif et ne peut pas ` +
          'recevoir un rôle plateforme.',
        code: 'users.not_active',
      });
    }
    if ('conflictScope' in creation) {
      const isPlatformRole = creation.conflictScope === 'platform';
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Utilisateur déjà doté d’un rôle',
        status: 409,
        detail: isPlatformRole
          ? 'Cet utilisateur possède déjà une attribution de rôle plateforme.'
          : 'Cet utilisateur possède déjà une attribution de rôle organisationnel.',
        code: isPlatformRole
          ? 'users.platform_role_exists'
          : 'users.organization_role_exists',
      });
    }

    const assignment = creation.assignment;

    // ── 6. Journalisation audit (best-effort, jamais bloquante) ──────
    await this.auditGrant(ctx, {
      roleId: role.id,
      roleCode: role.code,
      userId: input.userId,
      reason: input.reason,
      assignmentId: assignment.id,
    });

    this.logger.log(
      `Rôle plateforme ${role.code} attribué à user=${input.userId} ` +
        `(assignment=${assignment.id}, by=${grantedBy})`,
    );

    // ── 7. Mapping DTO ──────────────────────────────────────────────
    return this.toResponse(assignment);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne `audit_events` pour tracer l'attribution
   * (best-effort).
   *
   * Le trigger `audit_events_chain` calcule automatiquement
   * `prev_hash` et `row_hash` — le use-case n'a pas à s'en soucier.
   *
   * ⚠️ **Une erreur d'audit ne fait JAMAIS échouer l'attribution**
   *    (l'INSERT dans `platform_role_assignments` est déjà commit).
   *    Un log WARN est émis pour tracer la perte d'audit.
   *
   * ⚠️ **`organization_id = null`** — l'événement est plateforme-level
   *    (pas org-scoped). Le `ctx.organizationId` du requérant n'est
   *    PAS propagé — un admin qui assigne en étant dans un contexte
   *    org ne crée pas un audit attribué à cette org.
   *
   * @param ctx       Contexte requête (`userId`, `correlationId`)
   * @param meta      Métadonnées structurées (role, user et attribution)
   */
  private async auditGrant(
    ctx: RequestContext,
    meta: {
      roleId: string;
      roleCode: string;
      userId: string;
      reason: string;
      assignmentId: string;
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
               ('user', $1, NULL, 'platform_role.assigned',
                'platform_role_assignment', $2, 'success', $3, $4,
                NULL, $5::jsonb)`,
            [
              ctx.userId,
              meta.assignmentId,
              meta.reason,
              ctx.correlationId,
              JSON.stringify({
                roleId: meta.roleId,
                roleCode: meta.roleCode,
                userId: meta.userId,
                assignmentId: meta.assignmentId,
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit platform_role.assigned ignoré : ${(err as Error).message}`,
      );
    }
  }

  /**
   * Mappe une row `platform_role_assignments` vers
   * `PlatformRoleAssignmentResponse`.
   *
   * ⚠️ **Conversion `Date → string`** — `grantedAt` et `revokedAt`
   *    sont `Date | null` en row, `string | null` (ISO 8601) en DTO.
   *    La conversion est faite via `.toISOString()`.
   *
   * ⚠️ **`revokedAt` / `revokedBy`** — seront `null` pour une
   *    assignation fraîchement créée (le use-case ne révoque jamais
   *    la row qu'il vient de créer).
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
}

/**
 * Rôle : Règles métier de `users` : validation des transitions de statut,
 * modification du profil, anonymisation RGPD et mapping `UserRow` →
 * `UserResponse` (retrait des champs internes).
 *
 * Ne fait aucun SQL — toutes les requêtes passent par
 * `UsersRepository`. L'audit des mutations est produit par
 * `AuditInterceptor` côté HTTP (pas ici).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/users/users.repository.ts`
 *   - `apps/api/src/features/auth/users/users.dto.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `users` (délégué au repository).
 *
 * À implémenter :
 *   - `findById(ctx, id)` → `UserResponse` (404 si absent)
 *   - `list(ctx, query)` → `{ items, nextCursor }`
 *   - `update(ctx, id, dto)` → `UserResponse`
 *   - `changeStatus(ctx, id, dto)` → `UserResponse`
 *   - `anonymize(ctx, id, dto)` → `UserResponse`
 *
 * À respecter :
 *   - **Ne jamais retourner `UserRow` au controller** — toujours mapper
 *     via `toResponse()` (retire `passwordHash`, `failedLoginCount`,
 *     `lockedUntil`, `identityProvider`, `identitySubject`).
 *   - Les transitions de statut sont validées manuellement (pas de
 *     trigger `enforce_state_transition` sur `users` dans le schéma).
 *   - Les erreurs métier sont des `HttpException` Nest avec un
 *     `ProblemDetail` (RFC 9457) + `code` stable (voir `ProblemDetailsFilter`
 *     pour la traduction via `I18nService`).
 *   - Le nom et la langue sont modifiables par cet endpoint.
 *   - Les changements d'email ou de téléphone passent par un parcours de
 *     vérification dédié et ne sont pas acceptés par `UpdateUserSchema`.
 *
 * Migrations d'origine : 0002_identity
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import type {
  AnonymizeUserDto,
  ChangeUserStatusDto,
  ListUsersQuery,
  PlatformRoleCode,
  PlatformUserPermissionsResponse,
  UpdateUserDto,
  UserStatus,
} from './users.dto';
import {
  UsersRepository,
  type UserListRow,
  type UserRolePermissionAssignmentRow,
  type UserRow,
} from './users.repository';

/**
 * Réponse API d'un utilisateur — **sans champ sensible**.
 */
export interface UserResponse {
  id: string;
  fullName: string;
  email: string | null;
  emailVerifiedAt: string | null;
  avatarUrl: string | null;
  phoneE164: string | null;
  phoneVerifiedAt: string | null;
  status: UserStatus;
  locale: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  anonymizedAt: string | null;
}

/** Profil retourné par la liste admin, enrichi des deux scopes de rôles. */
export interface AdminUserListItemResponse extends UserResponse {
  platformRoles: PlatformRoleCode[];
  organizationRoles: UserListRow['organizationRoles'];
}

/** Détail admin enrichi des deux scopes de rôles actifs du compte. */
export interface AdminUserDetailResponse extends UserResponse {
  platformRoles: PlatformRoleCode[];
  organizationRoles: UserListRow['organizationRoles'];
}

/**
 * Transitions de statut autorisées.
 *
 * Source unique de vérité côté service (pas de trigger DB sur `users`).
 * Format : `from → Set<to>`. Une cible absente = transition refusée.
 */
const STATUS_TRANSITIONS: Record<UserStatus, ReadonlySet<AdminStatusTarget>> = {
  pending_verification: new Set(['active', 'locked', 'disabled']),
  active: new Set(['locked', 'disabled']),
  locked: new Set(['active', 'disabled']),
  disabled: new Set(['active']),
  // Un compte anonymisé est terminal — aucune transition possible.
  anonymized: new Set(),
};

/** Import du type depuis dto.ts pour éviter la duplication. */
type AdminStatusTarget = ChangeUserStatusDto['status'];

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly repo: UsersRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un utilisateur par ID, ou lance `NotFoundException` (404).
   *
   * Le message est volontairement générique : ne pas révéler si
   * l'utilisateur existe dans une autre organisation (ce n'est pas
   * applicable à `users` qui est plateforme, mais le pattern reste
   * uniforme).
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'utilisateur
   * @returns La réponse API sans champ sensible
   * @throws NotFoundException (404) si l'utilisateur n'existe pas
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<AdminUserDetailResponse> {
    const row = await this.repo.findAdminById(ctx, id);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        detail: 'Aucun utilisateur ne correspond à cet identifiant.',
        code: 'users.not_found',
      });
    }
    return {
      ...this.toResponse(row),
      platformRoles: row.platformRoles,
      organizationRoles: row.organizationRoles,
    };
  }

  /**
   * Retourne les attributions effectives et les permissions détaillées
   * d'un utilisateur. Le contrôle de portée plateforme est appliqué par
   * le contrôleur; le repository conserve la RLS et n'expose que les
   * attributions actuellement valides.
   *
   * @param ctx Contexte authentifié de l'administrateur.
   * @param id UUID du compte ciblé.
   * @returns Attribution, métadonnées de traçabilité et descriptions.
   * @throws NotFoundException si le compte n'existe pas.
   */
  async listUserPermissions(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformUserPermissionsResponse> {
    const user = await this.repo.findById(ctx, id);
    if (!user) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        detail: 'Aucun utilisateur ne correspond à cet identifiant.',
        code: 'users.not_found',
      });
    }

    const assignments = await this.repo.listEffectiveRolePermissions(ctx, id);
    return {
      items: assignments.map((assignment) =>
        this.toRolePermissionAssignmentResponse(assignment),
      ),
    };
  }

  /**
   * Liste paginée d'utilisateurs (admin).
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination validés par Zod
   * @returns `{ items, nextCursor }`
   */
  async list(
    ctx: TenantContext,
    query: ListUsersQuery,
  ): Promise<{
    items: AdminUserListItemResponse[];
    nextCursor: string | null;
  }> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((row) => this.toListItemResponse(row)),
      nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour le nom et/ou la langue d'un utilisateur.
   *
   * Les changements d'email et de téléphone sont exclus de ce DTO : ils
   * nécessitent le parcours de changement de contact avec vérification.
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'utilisateur
   * @param dto Champs à modifier
   * @returns L'utilisateur mis à jour
   * @throws NotFoundException Si l'utilisateur n'existe plus
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateUserDto,
  ): Promise<UserResponse> {
    // 1. Existence
    const current = await this.repo.findById(ctx, id);
    if (!current) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        code: 'users.not_found',
      });
    }

    // 4. Update
    const updated = await this.repo.update(ctx, id, dto);
    if (!updated) {
      // Course : l'utilisateur a été supprimé entre la lecture et l'update.
      throw new NotFoundException();
    }
    return this.toResponse(updated);
  }

  /**
   * Change le statut d'un utilisateur.
   *
   * Valide la transition (`STATUS_TRANSITIONS`), refuse toute cible
   * invalide (400 `auth.invalid_status_transition`).
   *
   * @param ctx Contexte tenant
   * @param id  UUID
   * @param dto Statut cible + motif
   * @returns L'utilisateur mis à jour
   * @throws NotFoundException, BadRequestException
   */
  async changeStatus(
    ctx: TenantContext,
    id: string,
    dto: ChangeUserStatusDto,
  ): Promise<UserResponse> {
    const current = await this.repo.findById(ctx, id);
    if (!current) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        code: 'users.not_found',
      });
    }

    const allowed = STATUS_TRANSITIONS[current.status];
    if (!allowed.has(dto.status)) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-invalid-status-transition',
        title: 'Transition de statut invalide',
        status: 400,
        detail: `Impossible de passer de « ${current.status} » à « ${dto.status} ».`,
        code: 'auth.invalid_status_transition',
      });
    }

    const updated = await this.repo.changeStatus(ctx, id, dto.status);
    if (!updated) throw new NotFoundException();
    return this.toResponse(updated);
  }

  /**
   * Anonymise définitivement un utilisateur (RGPD).
   *
   * Idempotent : si déjà anonymisé, retourne l'état courant (200).
   * Sinon, efface toutes les PII et passe le statut à `anonymized`.
   *
   * @param ctx Contexte tenant
   * @param id  UUID
   * @param dto Motif (journalisé par `AuditInterceptor`)
   * @returns L'utilisateur anonymisé
   * @throws NotFoundException
   */
  async anonymize(
    ctx: TenantContext,
    id: string,
    dto: AnonymizeUserDto,
  ): Promise<UserResponse> {
    const current = await this.repo.findById(ctx, id);
    if (!current) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        code: 'users.not_found',
      });
    }

    if (current.status === 'anonymized') {
      return this.toResponse(current);
    }

    this.logger.warn(`Anonymisation users.id=${id} — motif : ${dto.reason}`);

    const updated = await this.repo.anonymize(ctx, id);
    if (!updated) throw new NotFoundException();
    return this.toResponse(updated);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MAPPING
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mappe `UserRow` → `UserResponse` en retirant tous les champs
   * sensibles ou internes.
   *
   * Champs **retirés** : `passwordHash`, `failedLoginCount`,
   * `lockedUntil`, `passwordChangedAt`, `identityProvider`,
   * `identitySubject`.
   */
  private toResponse(row: UserRow): UserResponse {
    return {
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
      avatarUrl: row.avatarUrl,
      phoneE164: row.phoneE164,
      phoneVerifiedAt: row.phoneVerifiedAt?.toISOString() ?? null,
      status: row.status,
      locale: row.locale,
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      anonymizedAt: row.anonymizedAt?.toISOString() ?? null,
    };
  }

  /**
   * Projette un compte destiné à la liste admin sans exposer de champs internes.
   *
   * @param row Ligne de liste enrichie des rôles actifs.
   * @returns Profil public et rôles actuellement effectifs dans les deux scopes.
   */
  private toListItemResponse(row: UserListRow): AdminUserListItemResponse {
    return {
      ...this.toResponse(row),
      platformRoles: row.platformRoles,
      organizationRoles: row.organizationRoles,
    };
  }

  /**
   * Projette une ligne de rôle effective vers le DTO HTTP, en normalisant
   * les dates PostgreSQL et en conservant les descriptions de permission.
   *
   * @param row Ligne de l'assignation enrichie par le repository.
   * @returns Attribution présentable sans champ interne ou secret.
   */
  private toRolePermissionAssignmentResponse(
    row: UserRolePermissionAssignmentRow,
  ): PlatformUserPermissionsResponse['items'][number] {
    return {
      assignmentId: row.assignmentId,
      source: row.source,
      roleId: row.roleId,
      roleCode: row.roleCode,
      roleLabel: row.roleLabel,
      membershipId: row.membershipId,
      organizationId: row.organizationId,
      organizationName: row.organizationName,
      reason: row.reason,
      grantedBy: row.grantedBy,
      grantedByFullName: row.grantedByFullName,
      grantedAt: row.grantedAt.toISOString(),
      periodFrom: row.periodFrom,
      periodTo: row.periodTo,
      validUntil: row.validUntil?.toISOString() ?? null,
      permissions: row.permissions,
    };
  }
}

/**
 * Rôle : Cas d'usage « inviter un membre/client/fournisseur » dans une
 * organisation. Orchestre la création d'une ligne `invitations` avec
 * un jeton opaque HMAC-SHA256, retourne le jeton **en clair une seule
 * fois** au client pour qu'il le transmette au destinataire.
 *
 * ⚠️ **Le jeton brut n'est JAMAIS persisté** — seul son hash HMAC-SHA256
 *    (`tokenHash`, 64 chars hex) est stocké dans `invitations.token_hash`
 *    (colonne UNIQUE). Le jeton en clair est retourné une seule fois
 *    dans `CreateInvitationResponse.token` — dernière occasion de le
 *    transmettre au destinataire. `PreviewInvitationUseCase` recalcule
 *    le même hash pour lookup (algorithme symétrique, même secret
 *    `fastapi.hmacSecret`).
 *
 * ⚠️ **Format du jeton** :
 *
 *   `inv_<43-base64url>`
 *     └ 4  └ 43
 *
 *   - `inv_` : préfixe distinctif (permet de distinguer un jeton
 *     d'invitation d'un jeton de session `guc_…` dans les logs).
 *   - `random32` : 32 octets aléatoires → 43 caractères base64url
 *     → 256 bits d'entropie.
 *   - **Pas d'HMAC embarqué** dans le jeton (contrairement aux jetons
 *     de session) : la lookup se fait par re-calcul HMAC-SHA256(token)
 *     côté `PreviewInvitationUseCase` / `AcceptInvitationUseCase`, pas
 *     par auto-vérification. Un jeton altéré produit un hash différent
 *     → absent de `invitations.token_hash` → 404.
 *
 * ⚠️ **Anti-doublon** : refuse (409 `invitations.duplicate_pending`)
 *    si une invitation **pending** existe déjà pour le même couple
 *    `(email | téléphone, organisation)` — indépendamment du `kind`.
 *    Une invitation expirée ou consommée (acceptée/révoquée) ne bloque
 *    pas la création d'une nouvelle.
 *
 * ⚠️ **Validation rôle (`kind='staff'`)** :
 *    - `roleId` DOIT référencer un rôle **scope=organization** de cette
 *      organisation OU un rôle **système** (`is_system=TRUE`,
 *      `organization_id=NULL`). Vérifié via `findRoleInOrg`.
 *    - Un rôle **scope=platform** est refusé (400
 *      `invitations.platform_role_forbidden`) — les rôles plateforme
 *      ne s'attribuent pas via access_grants.
 *    - `roleId` absent → 400 (défense, déjà vérifié par Zod).
 *
 * ⚠️ **Validation `kind='customer'|'supplier'`** : `roleId` DOIT être
 *    `null` (CHECK DB `invitations_role_kind`). Défense : 400 si
 *    `roleId` fourni avec un `kind` non-staff.
 *
 * ⚠️ **Organisation fermée** : refuse (404) si `closed_at IS NOT NULL`.
 *    Un client/fournisseur ne peut pas s'inscrire à une organisation
 *    fermée ; un staff non plus.
 *
 * ⚠️ **Non transactionnel entre INSERT + réponse** : si `create` échoue
 *    (contrainte DB, panne), le client reçoit une erreur mais aucune
 *    invitation n'existe — c'est voulu (pas de rollback partiel à
 *    gérer).
 *
 * ⚠️ **`previewUrl`** : `{web.publicUrl}/fr/invitations/{token}`.
 *    Lien prêt-à-cliquer pour l'email/SMS/WhatsApp envoyé au
 *    destinataire. Le `fr` est le défaut — un futur `inviteeLocale`
 *    sur `InvitationsRow` permettra de localiser.
 *
 * Dépend de :
 *   - `../invitations/invitations.repository.ts` (`create`,
 *     `findPendingByOrgAndContact`, `findRoleInOrg`)
 *   - `../organizations/organizations.repository.ts` (`findById` —
 *     vérif `closed_at`)
 *   - `../invitations/invitations.dto.ts` (`CreateInvitationsDto`,
 *     `CreateInvitationResponse` — import direct depuis la source)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *   - `@nestjs/config` (`ConfigService` — `fastapi.hmacSecret`,
 *     `web.publicUrl`)
 *   - `node:crypto` (`createHmac`, `randomBytes`)
 *
 * Ressources DB touchées : `invitations` (INSERT + SELECT pending +
 *   SELECT role), `organizations` (SELECT closed_at), `roles` (via
 *   `findRoleInOrg`).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'node:crypto';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AppConfiguration } from '../../../config/configuration';
import type {
  CreateInvitationResponse,
  CreateInvitationsDto,
} from '../invitations/invitations.dto';
import { InvitationsRepository } from '../invitations/invitations.repository';
import { OrganizationsRepository } from '../organizations.repository';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Préfixe du jeton d'invitation. Distinctif du préfixe `guc_` des
 * jetons de session — un `inv_…` dans un log indique immédiatement le
 * type de jeton.
 */
const TOKEN_PREFIX = 'inv_';

/**
 * Taille du secret aléatoire — 32 octets = 256 bits d'entropie (même
 * niveau que les jetons de session).
 */
const RANDOM_BYTES = 32;

/**
 * Longueur minimale du secret HMAC. Refus de démarrer si
 * `fastapi.hmacSecret` est plus court — fail-fast.
 */
const MIN_HMAC_SECRET_LENGTH = 32;

/**
 * Langue par défaut dans `previewUrl` — le français est la langue
 * principale de la CEMAC (`countries.default_locale` pour le Cameroun,
 * le Gabon, etc.).
 */
const DEFAULT_LOCALE = 'fr';

@Injectable()
export class InviteMemberUseCase {
  private readonly logger = new Logger(InviteMemberUseCase.name);
  private readonly hmacSecret: Buffer;
  private readonly webPublicUrl: string;

  /**
   * @param invitations Repo `invitations` (create + anti-doublon + role)
   * @param orgs        Repo `organizations` (vérif `closed_at`)
   * @param config      `ConfigService` typé — `fastapi.hmacSecret` et
   *                    `web.publicUrl` requis au boot.
   * @throws Error au démarrage si :
   *         - `fastapi.hmacSecret` absent ou < 32 caractères
   *         - `web.publicUrl` absent ou vide
   */
  constructor(
    private readonly invitations: InvitationsRepository,
    private readonly orgs: OrganizationsRepository,
    config: ConfigService<AppConfiguration, true>,
  ) {
    const hmac = config.get('fastapi.hmacSecret', { infer: true });
    if (typeof hmac !== 'string' || hmac.length < MIN_HMAC_SECRET_LENGTH) {
      throw new Error(
        '[invite-member] SERVICE_HMAC_SECRET (fastapi.hmacSecret) ' +
          'requis (≥ 32 caractères). Générer avec ' +
          '`openssl rand -base64 48` et le placer dans apps/api/.env.',
      );
    }
    this.hmacSecret = Buffer.from(hmac, 'utf-8');

    const url = config.get('web.publicUrl', { infer: true });
    if (typeof url !== 'string' || url.length === 0) {
      throw new Error(
        '[invite-member] WEB_PUBLIC_URL (web.publicUrl) requis pour ' +
          'construire le previewUrl des invitations.',
      );
    }
    // Strip trailing slash(es) pour éviter les doubles slashes dans les
    // URLs générées (`https://guc.cm//invitations/...`).
    this.webPublicUrl = url.replace(/\/+$/, '');

    this.logger.log(
      `InviteMemberUseCase initialisé (HMAC-SHA256, random=${RANDOM_BYTES * 8}b, webUrl=${this.webPublicUrl})`,
    );
  }

  /**
   * Crée une invitation et retourne le jeton **en clair une seule fois**.
   *
   * Séquence :
   *   1. Garde-fous contexte (`organizationId` + `userId`).
   *   2. Vérif organisation existe et non fermée (`closed_at IS NULL`).
   *   3. Défense `kind ↔ roleId` (Zod l'a déjà validé).
   *   4. Pour `kind='staff'` : valider le rôle via `findRoleInOrg`.
   *   5. Anti-doublon : `findPendingByOrgAndContact`.
   *   6. Générer jeton + hash HMAC.
   *   7. INSERT via `invitations.create`.
   *   8. Retourner le DTO avec `token` (unique fois) + `previewUrl`.
   *
   * @param ctx Contexte tenant (`organizationId` + `userId` requis)
   * @param dto Champs validés par Zod au contrôleur (`kind`, contacts,
   *            roleId, période, TTL)
   * @returns `{ invitationId, token, previewUrl, … }` — `token` est la
   *          SEULE opportunité de le transmettre au destinataire
   *
   * @throws InternalServerErrorException (500) si `organizationId` ou
   *         `userId` absent (bug de câblage)
   * @throws NotFoundException (404) si l'organisation est introuvable
   *         ou fermée, ou si le rôle est introuvable pour `kind='staff'`
   * @throws BadRequestException (400) si `kind='staff'` sans `roleId`,
   *         `kind != 'staff'` avec `roleId`, ou rôle `platform`
   * @throws ConflictException (409) si une invitation pending existe
   *         déjà pour ce contact dans cette organisation
   */
  async execute(
    ctx: RequestContext,
    dto: CreateInvitationsDto,
  ): Promise<CreateInvitationResponse> {
    // ── 1. Garde-fous contexte ────────────────────────────────────────
    const orgId = this.requireOrgId(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'InviteMemberUseCase : userId manquant (SessionGuard ?)',
      );
    }

    // ── 2. Vérif organisation (existe + non fermée) ───────────────────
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

    // ── 3. Défense kind ↔ roleId (Zod l'a déjà validé au contrôleur) ──
    const isStaff = dto.invitationKind === 'staff';
    if (isStaff && !dto.roleId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Rôle requis',
        status: 400,
        detail:
          '`roleId` est obligatoire pour une invitation staff ' +
          '(CHECK DB invitations_role_kind).',
        code: 'invitations.role_required_for_staff',
      });
    }
    if (!isStaff && dto.roleId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Rôle interdit',
        status: 400,
        detail:
          '`roleId` doit être null pour une invitation customer/supplier ' +
          '(CHECK DB invitations_role_kind).',
        code: 'invitations.role_forbidden_for_non_staff',
      });
    }

    // ── 4. Validation du rôle pour `kind='staff'` ─────────────────────
    if (isStaff && dto.roleId) {
      const role = await this.invitations.findRoleInOrg(ctx, dto.roleId, orgId);
      if (!role) {
        throw new NotFoundException({
          type: 'https://guc.cm/errors/not-found',
          title: 'Rôle introuvable',
          status: 404,
          detail:
            'Ce rôle n’existe pas ou n’est pas utilisable par cette organisation.',
          code: 'roles.not_found_or_wrong_scope',
        });
      }
      if (role.scopeKind === 'platform') {
        throw new BadRequestException({
          type: 'https://guc.cm/errors/bad-request',
          title: 'Rôle plateforme interdit',
          status: 400,
          detail:
            'Les rôles plateforme ne s’attribuent pas via invitations. ' +
            'Utiliser /v1/platform/users/:id/roles.',
          code: 'invitations.platform_role_forbidden',
        });
      }
    }

    // ── 5. Anti-doublon : une seule invitation pending par contact ────
    const pending = await this.invitations.findPendingByOrgAndContact(
      ctx,
      orgId,
      dto.inviteeEmail ?? null,
      dto.inviteePhone ?? null,
    );
    if (pending) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Invitation déjà en attente',
        status: 409,
        detail:
          'Une invitation en attente existe déjà pour ce contact. ' +
          'La révoquer avant d’en créer une nouvelle.',
        code: 'invitations.duplicate_pending',
      });
    }

    // ── 6. Génération jeton + hash HMAC ───────────────────────────────
    const token = this.generateToken();
    const tokenHash = this.hash(token);

    // ── 7. Calcul de l'expiration (Zod garantit expiresInSeconds défini) ─
    const expiresAt = new Date(Date.now() + dto.expiresInSeconds * 1000);

    // ── 8. INSERT invitation ──────────────────────────────────────────
    const row = await this.invitations.create(ctx, {
      organizationId: orgId,
      invitationKind: dto.invitationKind,
      inviteeEmail: dto.inviteeEmail ?? null,
      inviteePhone: dto.inviteePhone ?? null,
      roleId: dto.roleId ?? null,
      periodFrom: dto.periodFrom ?? null,
      periodTo: dto.periodTo ?? null,
      tokenHash,
      invitedBy: ctx.userId,
      expiresAt,
    });

    // ── 9. Construction du previewUrl ─────────────────────────────────
    const previewUrl = this.buildPreviewUrl(token);

    this.logger.log(
      `Invitation créée (id=${row.id}, kind=${dto.invitationKind}, ` +
        `org=${orgId}, invitedBy=${ctx.userId}, expiresAt=${expiresAt.toISOString()})`,
    );

    // ── 10. Réponse (token EN CLAIR — dernière occasion) ──────────────
    return {
      invitationId: row.id,
      organizationId: row.organizationId,
      kind: row.invitationKind,
      inviteeEmail: row.inviteeEmail,
      inviteePhone: row.inviteePhone,
      expiresAt: row.expiresAt.toISOString(),
      token,
      previewUrl,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par
   * `OrganizationGuard`. Son absence est un bug de câblage → 500.
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'InviteMemberUseCase : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Génère un jeton d'invitation opaque (`inv_<43-chars-base64url>`).
   *
   * 32 octets aléatoires → base64url → 43 caractères. Préfixe `inv_`
   * pour distinguer visuellement des jetons de session `guc_…` dans
   * les logs et le support.
   *
   * ⚠️ Le jeton est un **secret porteur** : quiconque le possède peut
   *    consommer l'invitation. Il ne doit être transmis qu'au
   *    destinataire légitime (email/SMS/WhatsApp).
   */
  private generateToken(): string {
    return `${TOKEN_PREFIX}${randomBytes(RANDOM_BYTES).toString('base64url')}`;
  }

  /**
   * Calcule le hash HMAC-SHA256 hex d'un jeton.
   *
   * **Doit être identique** à `PreviewInvitationUseCase.hash()` et
   * `AcceptInvitationUseCase.hash()` — même algorithme
   * (`HMAC-SHA256`), même secret (`fastapi.hmacSecret`). Sinon la
   * lookup de l'invitation par jeton échouerait systématiquement.
   *
   * Différence avec `SessionTokenService.hash()` :
   *   - `SessionTokenService` : `SHA-256(token)` simple (pas de HMAC —
   *     le jeton embarque déjà un HMAC auto-vérifiable).
   *   - `InviteMemberUseCase` : `HMAC-SHA256(token, secret)` — le jeton
   *     n'a pas d'HMAC embarqué, la lookup passe par le hash HMAC.
   *
   * @param token Jeton complet (`inv_…`)
   * @returns Hash HMAC-SHA256 hexadécimal (64 caractères)
   */
  private hash(token: string): string {
    return createHmac('sha256', this.hmacSecret)
      .update(token, 'utf-8')
      .digest('hex');
  }

  /**
   * Construit l'URL de prévisualisation de l'invitation.
   *
   * Format : `{webPublicUrl}/{locale}/invitations/{token}`.
   *
   * Le `fr` est le défaut. Un futur `inviteeLocale` (à ajouter sur
   * `InvitationsRow`) permettra de localiser. La route côté frontend
   * est `/[locale]/invitations/[token]` (voir le plan de réécriture).
   */
  private buildPreviewUrl(token: string): string {
    return `${this.webPublicUrl}/${DEFAULT_LOCALE}/invitations/${token}`;
  }
}

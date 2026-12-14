/**
 * Rôle : Cas d'usage « accepter une invitation » — le destinataire d'un
 * lien `inv_<token>` s'authentifie (SessionGuard) puis consomme
 * l'invitation pour rejoindre une organisation. Trois comportements
 * selon `invitationKind` :
 *
 *   - `staff`              → crée un `organization_membership` actif +
 *                            un `access_grant` sur le `roleId` porté par
 *                            l'invitation (avec `periodFrom`/`periodTo`).
 *                            L'utilisateur devient membre du **backoffice**.
 *   - `customer`           → crée une `business_party` avec
 *                            `is_customer = true`, `user_id` lié au
 *                            compte. L'utilisateur accède au **portail
 *                            client** (`/portal/<slug>`), sans droit
 *                            backoffice.
 *   - `supplier`           → idem avec `is_supplier = true`. Portail
 *                            fournisseur.
 *
 * ⚠️ **Route cross-org** : `POST /v1/invitations/:token/accept` n'est
 *    PAS sous `/v1/organizations/:orgId/...`. **Aucun `OrganizationGuard`**
 *    n'est appliqué — `ctx.organizationId` est `null`. L'org est dérivée
 *    de l'invitation elle-même (`inv.organizationId`). Seul
 *    `SessionGuard` est requis (`ctx.userId` + `ctx.user`).
 *
 * ⚠️ **Consommation atomique — « reserve then create »** :
 *    L'ordre est :
 *      1. Toutes les vérifications read-only (état, contact, anti-doublon).
 *      2. `markAccepted` (bypass RLS) — UPDATE atomique
 *         `WHERE accepted_at IS NULL AND revoked_at IS NULL AND
 *         expires_at > now()`. Si quelqu'un a consommé entre-temps,
 *         retourne `null` → **409** (course).
 *      3. Création de la ressource (membership + grant, ou party).
 *
 *    **Dette technique** : si l'étape 3 échoue (contrainte DB, panne),
 *    l'invitation est consommée mais aucune ressource n'existe —
 *    l'utilisateur ne peut pas rejouer (invitation déjà `accepted_at`
 *    non null). Récupérable par un admin (création manuelle du
 *    membership / party), mais pas trivial pour l'utilisateur. À
 *    corriger par une transaction partagée `runner.run()` avant
 *    production (hors périmètre Vague 4). Documenté ici pour
 *    traçabilité.
 *
 *    **Pourquoi pas l'inverse (create then consume)?** Si la création
 *    réussit mais `markAccepted` échoue, on a une ressource orpheline
 *    sur un compte utilisateur sans invitation valide — pire, car un
 *    admin ne verrait pas qu'il y a un problème (l'invitation apparaît
 *    toujours `pending`, mais un doublon existe). Le choix actuel
 *    privilégie la **détection** de l'incohérence par l'admin (invitation
 *    `accepted` sans ressource) plutôt que la **silencieuse**.
 *
 * ⚠️ **Vérification du contact authentifié** : l'utilisateur qui
 *    accepte DOIT être le destinataire de l'invitation, sinon **403
 *    `invitations.contact_mismatch`**. Règle :
 *      - `inv.inviteeEmail !== null` ET `ctx.user.email !== null`
 *        ET match (case-insensitive, normalisé minuscules côté DB) → OK
 *      - OU `inv.inviteePhone !== null` ET `ctx.user.phoneE164 !== null`
 *        ET match exact (E.164) → OK
 *      - Sinon → 403
 *
 *    ⚠️ Cela empêche qu'un lien d'invitation fuité (email transféré par
 *    erreur, capture d'écran, log) soit consommé par un tiers
 *    authentifié. Le jeton seul ne suffit PAS — il faut aussi être
 *    connecté avec l'identité ciblée.
 *
 * ⚠️ **Anti-doublon** :
 *    - `kind='staff'` → refuse 409 `invitations.already_member` si
 *      `OrganizationMembershipsRepository.findByOrgAndUser` retourne
 *      une ligne (le compte est déjà staff).
 *    - `kind='customer'|'supplier'` → refuse 409
 *      `invitations.already_party` si `BusinessPartiesRepository.findByOrgAndUser`
 *      retourne une ligne (le compte est déjà lié à un tiers de cette
 *      org, peu importe `is_customer`/`is_supplier`).
 *    - **Un compte peut être staff ET client** (deux tables distinctes).
 *      L'anti-doublon est par-kind, pas global.
 *
 * ⚠️ **RLS scoping** : le contexte d'écriture est
 *    `{ userId: ctx.userId, organizationIds: [inv.organizationId] }` —
 *    l'utilisateur n'est PAS encore membre, mais on scope explicitement
 *    sur l'org cible pour autoriser les INSERT (même pattern que
 *    `RegisterForOrgUseCase` / `CreateOrganizationUseCase`).
 *
 * ⚠️ **`roleId` non re-validé** : la FK `invitations.role_id → roles.id`
 *    (NO ACTION) garantit que le rôle existait à la création ET existe
 *    encore à l'acceptation. Un admin ne peut pas le supprimer sans
 *    casser la contrainte. Le `access_grants_scope` trigger DB rejette
 *    un rôle `platform` si (hypothétiquement) il avait changé de scope.
 *
 * ⚠️ **`org.closedAt` non vérifié** : une org fermée entre l'invitation
 *    et l'acceptation ne bloque PAS — l'invitation reste valide
 *    (l'admin a invité, le user accepte). Décision métier : la clôture
 *    est une opération admin explicite ; ne pas faire échouer un flux
 *    user légitime sur une action qu'il ne contrôle pas. Le user verra
 *    l'org fermée à la prochaine utilisation.
 *
 * Dépend de :
 *   - `../invitations/invitations.repository.ts`
 *     (`findByTokenHash` bypass, `markAccepted` bypass)
 *   - `../organizations/organizations.repository.ts` (`findByIdSystem` bypass)
 *   - `../memberships/memberships.repository.ts`
 *     (`findByOrgAndUser`, `create`)
 *   - `../access-grants/access-grants.repository.ts` (`create`)
 *   - `../../accounting/business-parties/business-parties.repository.ts`
 *     (`findByOrgAndUser`, `createForUser` — cross-feature)
 *   - `../invitations/invitations.dto.ts` (`AcceptInvitationResponseDto`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *   - `@nestjs/config` (`ConfigService` — `fastapi.hmacSecret`)
 *   - `node:crypto` (`createHmac`)
 *
 * Ressources DB touchées :
 *   - `invitations` (SELECT bypass + UPDATE bypass)
 *   - `organizations` (SELECT bypass)
 *   - `organization_memberships` (SELECT + INSERT) — si staff
 *   - `access_grants` (INSERT) — si staff
 *   - `business_parties` (SELECT + INSERT) — si customer/supplier
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import { BusinessPartiesRepository } from '../../accounting/business-parties/business-parties.repository';
import { AccessGrantsRepository } from '../grants/grants.repository';
import type {
  AcceptInvitationResponseDto,
  InvitationKind,
} from '../invitations/invitations.dto';
import { InvitationsRepository } from '../invitations/invitations.repository';
import { OrganizationMembershipsRepository } from '../memberships/memberships.repository';
import { OrganizationsRepository } from '../organizations.repository';

/** Longueur minimale du secret HMAC. Fail-fast si plus court. */
const MIN_HMAC_SECRET_LENGTH = 32;

@Injectable()
export class AcceptInvitationUseCase {
  private readonly logger = new Logger(AcceptInvitationUseCase.name);
  private readonly hmacSecret: Buffer;

  /**
   * @param invitations  Repo `invitations` (lookup + consommation atomique)
   * @param orgs         Repo `organizations` (résolution cross-org)
   * @param memberships  Repo `organization_memberships` (staff)
   * @param grants       Repo `access_grants` (staff — rôle + période)
   * @param parties      Repo `business_parties` (customer/supplier)
   * @param config       `ConfigService` — `fastapi.hmacSecret` requis
   *
   * @throws Error au démarrage si `fastapi.hmacSecret` absent ou
   *         < 32 caractères. Fail-fast : aucune invitation ne peut
   *         être résolue sans le secret.
   */
  constructor(
    private readonly invitations: InvitationsRepository,
    private readonly orgs: OrganizationsRepository,
    private readonly memberships: OrganizationMembershipsRepository,
    private readonly grants: AccessGrantsRepository,
    private readonly parties: BusinessPartiesRepository,
    config: ConfigService<AppConfiguration, true>,
  ) {
    const hmac = config.get('fastapi.hmacSecret', { infer: true });
    if (typeof hmac !== 'string' || hmac.length < MIN_HMAC_SECRET_LENGTH) {
      throw new Error(
        '[accept-invitation] SERVICE_HMAC_SECRET (fastapi.hmacSecret) ' +
          'requis (≥ 32 caractères). Doit être identique à celui utilisé ' +
          'par InviteMemberUseCase et PreviewInvitationUseCase.',
      );
    }
    this.hmacSecret = Buffer.from(hmac, 'utf-8');

    this.logger.log(
      'AcceptInvitationUseCase initialisé (HMAC-SHA256, multi-branche staff/customer/supplier)',
    );
  }

  /**
   * Consomme une invitation et crée la ressource correspondante.
   *
   * @param ctx   Contexte tenant — `userId` + `user` requis (SessionGuard).
   *              `organizationId` N'EST PAS requis (route cross-org).
   * @param token Jeton brut extrait du path (`POST /v1/invitations/:token/accept`)
   * @returns DTO `AcceptInvitationResponseDto` — `resourceId` pointe
   *          vers `organization_memberships.id` (staff) ou
   *          `business_parties.id` (customer/supplier)
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.user` absent — bug de câblage (SessionGuard manquant)
   * @throws NotFoundException (404) si le hash du jeton ne correspond à
   *         aucune invitation, ou si l'organisation émettrice a disparu
   * @throws ConflictException (409) si l'invitation est déjà acceptée
   *         (y compris par une course concurrente via `markAccepted`),
   *         ou si le compte est déjà membre staff / déjà party
   * @throws GoneException (410) si l'invitation est expirée ou révoquée
   * @throws ForbiddenException (403) si l'email/téléphone du compte
   *         authentifié ne correspond pas au destinataire de l'invitation
   */
  async execute(
    ctx: RequestContext,
    token: string,
  ): Promise<AcceptInvitationResponseDto> {
    // ── 1. Garde-fous SessionGuard ────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'AcceptInvitationUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.user) {
      throw new InternalServerErrorException(
        'AcceptInvitationUseCase : ctx.user manquant (SessionGuard ?)',
      );
    }

    // ── 2. Résolution de l'invitation (bypass RLS) ────────────────────
    const hash = this.hash(token);
    const inv = await this.invitations.findByTokenHash(ctx, hash);
    if (!inv) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Invitation introuvable',
        status: 404,
        detail: 'Aucune invitation ne correspond à ce jeton.',
        code: 'invitations.not_found',
      });
    }

    // ── 3. Vérification de l'état (avant tout) ────────────────────────
    if (inv.acceptedAt !== null) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Invitation déjà acceptée',
        status: 409,
        detail:
          'Cette invitation a déjà été consommée. Contactez ' +
          'l’organisation si vous n’êtes pas à l’origine de cette action.',
        code: 'invitations.already_accepted',
      });
    }
    if (inv.revokedAt !== null) {
      throw new GoneException({
        type: 'https://guc.cm/errors/gone',
        title: 'Invitation révoquée',
        status: 410,
        detail:
          'Cette invitation a été révoquée par l’organisation. ' +
          'Demandez une nouvelle invitation.',
        code: 'invitations.revoked',
      });
    }
    if (inv.expiresAt <= new Date()) {
      throw new GoneException({
        type: 'https://guc.cm/errors/gone',
        title: 'Invitation expirée',
        status: 410,
        detail:
          'Cette invitation a expiré. Demandez une nouvelle invitation ' +
          'à l’organisation.',
        code: 'invitations.expired',
      });
    }

    // ── 4. Vérification du contact authentifié ────────────────────────
    //    Empêche la consommation par un tiers authentifié sur un lien
    //    fuité. Le jeton seul ne suffit PAS — il faut aussi être
    //    connecté avec l'identité ciblée.
    this.assertContactMatch(inv, ctx);

    // ── 5. Résolution de l'organisation (bypass RLS) ──────────────────
    const org = await this.orgs.findByIdSystem(ctx, inv.organizationId);
    if (!org) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        detail: 'L’organisation émettrice de cette invitation est introuvable.',
        code: 'organizations.not_found',
      });
    }

    // ── 6. Anti-doublon (par kind) ────────────────────────────────────
    //    Un compte peut être staff ET client de la même org (tables
    //    distinctes) — l'anti-doublon ne s'applique que dans la
    //    branche du même kind.
    if (inv.invitationKind === 'staff') {
      const existingMembership = await this.memberships.findByOrgAndUser(
        ctx,
        inv.organizationId,
        ctx.userId,
      );
      if (existingMembership) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Déjà membre',
          status: 409,
          detail: 'Votre compte est déjà membre staff de cette organisation.',
          code: 'invitations.already_member',
        });
      }
    } else {
      const existingParty = await this.parties.findByOrgAndUser(
        ctx,
        inv.organizationId,
        ctx.userId,
      );
      if (existingParty) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Déjà client/fournisseur',
          status: 409,
          detail:
            'Votre compte est déjà lié à un tiers de cette organisation. ' +
            'Contactez l’organisation si vous pensez qu’il s’agit d’une erreur.',
          code: 'invitations.already_party',
        });
      }
    }

    // ── 7. Consommation atomique (bypass RLS) ─────────────────────────
    //    Reserve l'invitation AVANT de créer la ressource. Si la
    //    consommation échoue (course concurrente), on émet 409 sans
    //    rien créer — pas d'état incohérent introduit par ce use-case.
    const consumed = await this.invitations.markAccepted(
      ctx,
      inv.id,
      ctx.userId,
    );
    if (!consumed) {
      // Course : une autre session a consommé entre findById et
      // markAccepted. Le contexte d'erreur ne révèle pas si c'était
      // le même utilisateur (anti-fingerprinting).
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Invitation déjà acceptée',
        status: 409,
        detail:
          'Cette invitation vient d’être consommée. Rechargez la page ' +
          'pour vérifier l’état de votre compte.',
        code: 'invitations.already_accepted',
      });
    }

    // ── 8. Contexte d'écriture scopé [orgId] ──────────────────────────
    //    L'utilisateur n'est pas encore membre — la RLS exige
    //    `organization_id = ANY(app_organization_ids())` pour les
    //    INSERT sur organization_memberships / business_parties.
    const scopedCtx: TenantContext = {
      userId: ctx.userId,
      organizationIds: [inv.organizationId],
    };

    // ── 9. Branchement par kind ───────────────────────────────────────
    let resourceId: string;
    if (inv.invitationKind === 'staff') {
      resourceId = await this.createStaffMembership(scopedCtx, inv, ctx.userId);
    } else {
      resourceId = await this.createParty(
        scopedCtx,
        inv,
        ctx.userId,
        ctx.user.fullName,
      );
    }

    this.logger.log(
      `Invitation acceptée (id=${inv.id}, kind=${inv.invitationKind}, ` +
        `org=${inv.organizationId}, user=${ctx.userId}, ` +
        `resource=${resourceId})`,
    );

    // ── 10. Réponse ───────────────────────────────────────────────────
    return {
      organizationId: org.id,
      organizationSlug: org.slug,
      kind: inv.invitationKind,
      resourceId,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — vérification du contact
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie que l'utilisateur authentifié correspond au destinataire de
   * l'invitation (email OU téléphone). Refuse 403 sinon.
   *
   * Comparaison :
   *   - email : `===` après `.toLowerCase()` des deux côtés (les
   *     colonnes DB sont déjà lowercase par CHECK, mais défense en
   *     profondeur).
   *   - phone : `===` exact (E.164, déjà normalisé par CHECK).
   *
   * @throws ForbiddenException (403 `invitations.contact_mismatch`)
   *         si ni email ni téléphone ne correspondent
   */
  private assertContactMatch(
    inv: {
      inviteeEmail: string | null;
      inviteePhone: string | null;
    },
    ctx: RequestContext,
  ): void {
    const userEmail = ctx.user?.email ?? null;
    const userPhone = ctx.user?.phoneE164 ?? null;

    const emailMatch =
      inv.inviteeEmail !== null &&
      userEmail !== null &&
      inv.inviteeEmail.toLowerCase() === userEmail.toLowerCase();

    const phoneMatch =
      inv.inviteePhone !== null &&
      userPhone !== null &&
      inv.inviteePhone === userPhone;

    if (!emailMatch && !phoneMatch) {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/forbidden',
        title: 'Invitation destinée à un autre compte',
        status: 403,
        detail:
          'Cette invitation a été émise pour un autre email ou numéro de ' +
          'téléphone. Connectez-vous avec le compte ciblé ou demandez une ' +
          'nouvelle invitation.',
        code: 'invitations.contact_mismatch',
      });
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — création de ressource
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Branche `kind='staff'` — crée le membership puis le grant associé.
   *
   * Séquence :
   *   1. `memberships.create(scopedCtx, { organizationId, userId })` —
   *      INSERT `organization_memberships` status='active'.
   *   2. `grants.create(scopedCtx, { membershipId, roleId,
   *      periodFrom, periodTo, validUntil: null, grantedBy })` —
   *      INSERT `access_grants` status='active'.
   *
   * Le `roleId` et les bornes de période proviennent de l'invitation
   * (validés à la création par `InviteMemberUseCase`). `grantedBy =
   * inv.invitedBy` — l'admin qui a émis l'invitation est l'auteur
   * légitime du grant (sémantique de traçabilité).
   *
   * @returns `membership.id` — la ressource créée
   *
   * @throws Error si l'un des deux INSERT échoue (dette technique :
   *         pas de transaction partagée). Les erreurs PG remontent au
   *         filtre global (`23505` → 409, `23503` → 400, etc.).
   */
  private async createStaffMembership(
    scopedCtx: TenantContext,
    inv: {
      organizationId: string;
      roleId: string | null;
      periodFrom: string | null;
      periodTo: string | null;
      invitedBy: string;
    },
    userId: string,
  ): Promise<string> {
    // (a) INSERT membership
    const membership = await this.memberships.create(scopedCtx, {
      organizationId: inv.organizationId,
      userId,
    });

    // (b) INSERT grant — roleId garanti non-null par CHECK
    //     `invitations_role_kind` sur la table invitations.
    await this.grants.create(scopedCtx, {
      membershipId: membership.id,
      roleId: inv.roleId as string,
      periodFrom: inv.periodFrom,
      periodTo: inv.periodTo,
      validUntil: null,
      grantedBy: inv.invitedBy,
    });

    return membership.id;
  }

  /**
   * Branche `kind='customer'|'supplier'` — crée une `business_party`
   * liée au compte.
   *
   * Le flag `is_customer` / `is_supplier` est déterminé par
   * `inv.invitationKind`. `name = user.fullName` (le compte acceptant
   * fournit son nom ; le tiers pourra être renommé ultérieurement si
   * c'est une entreprise). `signupSource = 'invitation'` (traçabilité
   * analytics).
   *
   * @returns `party.id` — la ressource créée
   *
   * @throws Error si l'INSERT échoue (23505 sur
   *         `business_parties_org_user_key` → 409 par le filtre global).
   */
  private async createParty(
    scopedCtx: TenantContext,
    inv: {
      organizationId: string;
      invitationKind: InvitationKind;
      inviteeEmail: string | null;
      inviteePhone: string | null;
      invitedBy: string;
    },
    userId: string,
    fullName: string,
  ): Promise<string> {
    const party = await this.parties.createForUser(scopedCtx, {
      organizationId: inv.organizationId,
      userId,
      name: fullName,
      email: inv.inviteeEmail,
      phone: inv.inviteePhone,
      isCustomer: inv.invitationKind === 'customer',
      isSupplier: inv.invitationKind === 'supplier',
      signupSource: 'invitation',
      invitedBy: inv.invitedBy,
    });
    return party.id;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — hash
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Calcule le hash HMAC-SHA256 hex du jeton.
   *
   * **Doit être identique** à `InviteMemberUseCase.hash()` et
   * `PreviewInvitationUseCase.hash()` — même algorithme
   * (`HMAC-SHA256`), même secret (`fastapi.hmacSecret`). Sinon la
   * lookup échoue.
   *
   * @param token Jeton brut (`inv_…`)
   * @returns Hash HMAC-SHA256 hexadécimal (64 caractères)
   */
  private hash(token: string): string {
    return createHmac('sha256', this.hmacSecret)
      .update(token, 'utf-8')
      .digest('hex');
  }
}

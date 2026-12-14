/**
 * Rôle : Cas d'usage « prévisualiser une invitation avant acceptation ».
 *
 * Exposé via `GET /v1/invitations/:token/preview` (endpoint **public**,
 * aucune authentification). Permet au frontend d'afficher — AVANT login
 * — la page « Vous êtes invité comme <kind> à <organisation> » :
 *
 *   - `kind = 'staff'`     → « Vous êtes invité comme comptable »
 *   - `kind = 'customer'`  → « Vous êtes invité comme client »
 *   - `kind = 'supplier'`  → « Vous êtes invité comme fournisseur »
 *
 * ⚠️ **Ne consomme PAS l'invitation.** Le jeton n'est jamais marqué
 *    accepté. Le client peut prévisualiser plusieurs fois sans
 *    cramer le lien.
 *
 * ⚠️ **Bypass RLS explicite** — la résolution du jeton passe par
 *    `InvitationsRepository.findByTokenHash` (pool admin, `row_security
 *    = off`) car l'appelant est anonyme. Le HMAC du jeton EST la preuve
 *    d'autorisation. Idem pour `OrganizationsRepository.findByIdSystem`
 *    (l'org émettrice peut être non publiée).
 *
 * ⚠️ **Anti-énumération** :
 *    - Jeton inconnu → 404 `invitations.not_found` (même forme qu'une
 *      invitation réellement expirée).
 *    - Jeton connu mais expiré / consommé → 410 `invitations.expired`
 *      (distinction volontaire : le client mérite de savoir que son
 *      lien est mort).
 *
 * ⚠️ **Ne JAMAIS exposer** : `tokenHash`, `roleId` (brut), `invitedBy`,
 *    `acceptedBy`. Uniquement les métadonnées nécessaires à l'affichage
 *    (`kind`, `roleCode`, `organizationName`, `expiresAt`, etc.).
 *
 * Dépend de :
 *   - `../invitations/invitations.repository.ts` (`findByTokenHash` — bypass)
 *   - `../organizations/organizations.repository.ts` (`findByIdSystem` — bypass)
 *   - `../invitations/invitations.dto.ts` (`PreviewInvitationResponseDto` — source)
 *   - `../../../config/configuration.ts` (`fastapi.hmacSecret`)
 *   - `../../../database/tenant-context.ts` (`TenantContext` — anonyme)
 *
 * Ressources DB touchées : `invitations`, `organizations`, `roles`
 *   (via jointure LEFT JOIN dans le repo invitations).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import { GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import type { PreviewInvitationResponseDto } from '../invitations/invitations.dto';
import { InvitationsRepository } from '../invitations/invitations.repository';
import { OrganizationsRepository } from '../organizations.repository';

@Injectable()
export class PreviewInvitationUseCase {
  private readonly hmacSecret: string;

  constructor(
    private readonly invitations: InvitationsRepository,
    private readonly orgs: OrganizationsRepository,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
    if (!this.hmacSecret || this.hmacSecret.length < 32) {
      throw new Error(
        '[preview-invitation] SERVICE_HMAC_SECRET absent ou < 32 caractères. ' +
          'Configurer fastapi.hmacSecret dans la config.',
      );
    }
  }

  /**
   * Résout une invitation par son jeton (HMAC SHA-256) et retourne le
   * DTO de prévisualisation. Ne consomme pas l'invitation.
   *
   * @param ctx   Contexte tenant anonyme (`{ userId: null, organizationIds: [] }`)
   * @param token Jeton brut (segment d'URL — jamais persisté côté serveur)
   * @returns DTO `PreviewInvitationResponseDto` prêt à sérialiser
   *
   * @throws NotFoundException (404) si le hash ne correspond à aucune
   *         ligne ou si l'organisation émettrice est introuvable
   * @throws GoneException (410) si l'invitation est expirée, déjà
   *         acceptée, ou révoquée
   */
  async execute(
    ctx: TenantContext,
    token: string,
  ): Promise<PreviewInvitationResponseDto> {
    // ── 1. Résolution de l'invitation par hash (bypass RLS) ────────────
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

    // ── 2. Vérification de l'état (expirée / consommée / révoquée) ────
    if (
      inv.acceptedAt !== null ||
      inv.revokedAt !== null ||
      inv.expiresAt <= new Date()
    ) {
      throw new GoneException({
        type: 'https://guc.cm/errors/gone',
        title: 'Invitation expirée ou déjà utilisée',
        status: 410,
        detail:
          'Cette invitation n’est plus valide (expirée, acceptée ou révoquée). ' +
          'Demandez une nouvelle invitation à l’organisation.',
        code: 'invitations.expired',
      });
    }

    // ── 3. Résolution de l'organisation émettrice (bypass RLS) ────────
    //    L'org peut être non publiée — un lien d'invitation privé doit
    //    tout de même s'afficher correctement.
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

    // ── 4. Mapping DTO (source: invitations.dto.ts) ───────────────────
    return {
      organizationId: org.id,
      organizationSlug: org.slug,
      organizationName: org.tradeName ?? org.legalName,
      organizationLogoUrl: org.logoUrl,
      kind: inv.invitationKind,
      roleCode: inv.roleCode,
      inviteeEmail: inv.inviteeEmail,
      inviteePhone: inv.inviteePhone,
      expiresAt: inv.expiresAt.toISOString(),
    };
  }

  /**
   * HMAC-SHA256 hex du jeton. Même fonction que `InviteMemberUseCase`
   * utilise pour stocker le hash. Le hash est calculé à la création et
   * re-calculé ici pour la lookup.
   */
  private hash(token: string): string {
    return createHmac('sha256', this.hmacSecret).update(token).digest('hex');
  }
}

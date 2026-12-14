/**
 * Rôle : Cas d'usage « inscription depuis le landing d'une organisation ».
 *
 * Appelé par `POST /v1/auth/register/:slug`. Le client crée son compte
 * **exprès** depuis l'org : il consent explicitement à en devenir client
 * (il a cliqué « Créer un compte » sur le landing).
 *
 * Flow :
 *   1. Résout l'org par slug (public RLS — `v_public_organizations`).
 *   2. Vérifie qu'elle est publiée (`is_marketplace_public = true` +
 *      `closed_at IS NULL`).
 *   3. Délègue à `RegisterUseCase.execute()` — création `users` +
 *      consentements + challenges de vérification.
 *   4. Crée la `business_party` liant le user à l'org (`is_customer = true`,
 *      `signup_source = 'landing'`, `invited_by = null`).
 *   5. Retourne `RegisterForOrgResponse` — pas de session : le compte
 *      reste `pending_verification`. Le client doit `verify`
 *      puis `login/:slug`.
 *
 * ⚠️ **Aucune connexion automatique** : pas de cookie posé. Le compte
 *    n'est pas `active` tant que le contact n'est pas vérifié.
 *
 * ⚠️ **Anti-doublon party** : la contrainte `business_parties_org_user_key`
 *    (0024) rejette un doublon `(organization_id, user_id)` avec
 *    SQLSTATE 23505 → mappé en 409 par `pgErrorToHttp`. C'est acceptable :
 *    le frontend affiche « reconnectez-vous » (l'utilisateur existe déjà
 *    pour cette org).
 *
 * ⚠️ **Dette technique** : la création `users` + `business_party` n'est
 *    pas atomique. Si `createForUser` échoue après `RegisterUseCase`,
 *    l'utilisateur existe mais sans party (idem si le réseau coupe). À
 *    corriger par un `withTenant(tx => …)` dans une phase ultérieure —
 *    le point n'est pas bloquant en dev.
 *
 * Dépend de :
 *   - `./register.use-case.ts` (register normal)
 *   - `../../organizations/organizations/organizations.repository.ts`
 *   - `../../accounting/business-parties/business-parties.repository.ts`
 *
 * Ressources DB touchées : `organizations` (lecture), `users`,
 *   `user_consents`, `verification_challenges`, `business_parties`.
 *
 * Migration d'origine : 0002_identity, 0024_organization_marketplace
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import { BusinessPartiesRepository } from '../../accounting/business-parties/business-parties.repository';
import { OrganizationsRepository } from '../../organizations/organizations.repository';
import type { RegisterBody, RegisterForOrgResponse } from '../auth.dto';
import { RegisterUseCase } from './register.use-case';

@Injectable()
export class RegisterForOrgUseCase {
  private readonly logger = new Logger(RegisterForOrgUseCase.name);

  constructor(
    private readonly orgs: OrganizationsRepository,
    private readonly parties: BusinessPartiesRepository,
    private readonly register: RegisterUseCase,
  ) {}

  /**
   * Exécute l'inscription contextualisée par slug d'organisation.
   *
   * @param ctx  Contexte tenant anonyme (`{ userId: null, organizationIds: [] }`)
   * @param slug Slug d'organisation (URL-safe, format `organizations.slug`)
   * @param body Données validées par `RegisterForOrgSchema`
   * @returns Le DTO `RegisterForOrgResponse` (jamais de session)
   * @throws NotFoundException (404) si l'org n'existe pas / pas publiée / fermée
   * @throws ConflictException (409) email/téléphone déjà pris, ou party déjà existante
   * @throws BadRequestException (400/422) — voir `RegisterUseCase`
   */
  async execute(
    ctx: TenantContext,
    slug: string,
    body: RegisterBody,
  ): Promise<RegisterForOrgResponse> {
    // ── 1. Résolution org ───────────────────────────────────────────────
    const org = await this.orgs.findBySlug(ctx, slug);
    if (!org || !org.isMarketplacePublic || org.closedAt !== null) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        detail: 'Aucune organisation publiée ne correspond à ce slug.',
        code: 'marketplace.organization_not_found',
      });
    }

    // ── 2. Inscription normale (users + consentements + challenges) ─────
    const registered = await this.register.execute(ctx, {
      fullName: body.fullName,
      email: body.email,
      phoneE164: body.phoneE164,
      password: body.password,
      locale: body.locale,
      acceptedConsents: body.acceptedConsents,
    });

    // ── 3. Business party liée à l'org ──────────────────────────────────
    //    RLS : la policy `business_parties_org_isolation` filtre par
    //    `organization_id ∈ app.organization_ids`. On pose donc un contexte
    //    scopé `[org.id]` avec `userId = nouvel utilisateur` pour que
    //    l'INSERT passe la policy (user_id doit aussi matcher `app.user_id`).
    const partyCtx: TenantContext = {
      userId: registered.user.id,
      organizationIds: [org.id],
    };
    const party = await this.parties.createForUser(partyCtx, {
      organizationId: org.id,
      userId: registered.user.id,
      name: body.fullName,
      email: body.email ?? null,
      phone: body.phoneE164 ?? null,
      isCustomer: true,
      isSupplier: false,
      signupSource: 'landing',
      invitedBy: null,
    });

    this.logger.log(
      `Inscription org (user=${registered.user.id}, org=${org.id}, ` +
        `party=${party.id})`,
    );

    return {
      user: registered.user,
      linkWatchIds: registered.linkWatchIds,
      organization: {
        id: org.id,
        slug: org.slug!,
        displayName: org.tradeName ?? org.legalName,
        logoUrl: org.logoUrl,
      },
      businessPartyId: party.id,
    };
  }
}

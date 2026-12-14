/**
 * Rôle : Cas d'usage « login depuis le landing d'une organisation ».
 *
 * Appelé par `POST /v1/auth/login/:slug`. Le client arrive depuis
 * `<slug>.guc.cm/login` (sous-domaine résolu par le proxy Next.js) ou
 * `/fr/login/<slug>` (path-based). Il saisit ses identifiants ; le
 * use-case :
 *
 *   1. Résout l'organisation par slug via `v_public_organizations`
 *      (lookup public — la policy `organizations_public_read` de 0024
 *      l'autorise sans RLS bypass).
 *   2. Vérifie qu'elle est publiée (`is_marketplace_public = true` et
 *      `closed_at IS NULL`).
 *   3. Délègue à `LoginUseCase.execute()` en passant
 *      `organizationId = org.id` — la session résultante porte
 *      `user_sessions.organization_id = org.id` (traçabilité, pas de
 *      scope RLS).
 *   4. Détermine la relation de l'utilisateur avec l'org en recréant
 *      un contexte RLS authentifié après le login :
 *        - `isStaff`     → `organization_memberships` actif
 *        - `isCustomer`  → `business_parties.user_id` non nul
 *   5. Retourne `{ token, response }` — le jeton est posé en cookie
 *      httpOnly par le contrôleur ; la `response` est le DTO public
 *      (jamais le jeton en JSON).
 *
 * ⚠️ **MFA préservé** — si l'utilisateur a un TOTP enrôlé,
 *    `LoginUseCase` lève 401 `auth.mfa_required` AVANT toute création
 *    de session. Le challenge MFA (`POST /v1/auth/mfa/challenge`)
 *    prend le relais. **Limitation connue** : l'`organizationId` n'est
 *    actuellement **pas** transporté dans le challenge token — la
 *    session MFA sera créée avec `organizationId = null`. Fix
 *    recommandé : embarquer `organizationId` dans le payload du
 *    challenge token (V2).
 *
 * ⚠️ **Aucune écriture `business_parties` ici** — rejoindre une org
 *    est une action explicite (consentement RGPD). Le frontend peut
 *    proposer `POST /v1/me/business-parties/join` après confirmation ;
 *    le flag `needsOnboarding = true` n'ajoute pas automatiquement le
 *    compte au portail.
 *
 * ⚠️ **Anti-énumération préservée** — slug inconnu → 404 `marketplace.
 *    organization_not_found` **AVANT** tout login — un attaquant ne
 *    peut pas tester d'identifiants sur une org inexistante.
 *
 * ⚠️ **Aucun leak d'identité org** — le DTO retourné expose uniquement
 *    les champs publics (id, slug, displayName, logoUrl) — pas
 *    `contactEmail`, pas `address`.
 *
 * Dépend de :
 *   - `./login.use-case.ts` (vérification mot de passe + détection MFA)
 *   - `../../organizations/organizations/organizations.repository.ts`
 *   - `../../organizations/memberships/memberships.repository.ts`
 *   - `../../accounting/business-parties/business-parties.repository.ts`
 *
 * Ressources DB touchées : `organizations` (lecture), `business_parties`
 *   (lecture), `organization_memberships` (lecture), `users`,
 *   `user_sessions`, `mfa_factors` (via `LoginUseCase`).
 *
 * Migration d'origine : 0002_identity, 0024_organization_marketplace
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import { BusinessPartiesRepository } from '../../accounting/business-parties/business-parties.repository';
import { OrganizationMembershipsRepository } from '../../organizations/memberships/memberships.repository';
import { OrganizationsRepository } from '../../organizations/organizations.repository';
import type { LoginBody, LoginWithOrganizationResponse } from '../auth.dto';
import { LoginUseCase } from './login.use-case';

/**
 * Résultat de `execute()` — sépare le jeton (posé en cookie httpOnly
 * par le contrôleur) du corps de réponse HTTP.
 *
 * ⚠️ `token` ne doit **JAMAIS** apparaître dans la réponse JSON — un
 *    XSS ne peut pas lire un cookie `HttpOnly`, mais il lirait un
 *    jeton sérialisé dans le body. Le contrat de ce type garantit la
 *    séparation.
 */
export interface LoginByOrgResult {
  /** Jeton brut à poser dans le cookie httpOnly. JAMAIS en JSON. */
  token: string;
  /** Corps de la réponse HTTP — sans `token`. */
  response: LoginWithOrganizationResponse;
}

@Injectable()
export class LoginByOrgUseCase {
  private readonly logger = new Logger(LoginByOrgUseCase.name);

  constructor(
    private readonly orgs: OrganizationsRepository,
    private readonly memberships: OrganizationMembershipsRepository,
    private readonly parties: BusinessPartiesRepository,
    private readonly login: LoginUseCase,
  ) {}

  /**
   * Exécute le login contextualisé par slug d'organisation.
   *
   * @param ctx        Contexte tenant anonyme (`{ userId: null, organizationIds: [] }`)
   * @param slug       Slug d'organisation (URL-safe, format `organizations.slug`)
   * @param body       Email/téléphone + mot de passe.
   * @param http       `ipAddress` + `userAgent` extraits de la requête HTTP
   * @param ttlSeconds TTL de session (`session.ttlSeconds` de config)
   * @returns `{ token, response }` — jeton brut + DTO public.
   *
   * @throws NotFoundException (404) — slug inconnu / non publié / fermé.
   * @throws UnauthorizedException (401) — voir `LoginUseCase` :
   *   `auth.invalid_credentials` OU `auth.mfa_required` (challenge token
   *   dans le payload).
   * @throws ForbiddenException (403) — compte verrouillé/désactivé, voir
   *   `LoginUseCase`.
   */
  async execute(
    ctx: TenantContext,
    slug: string,
    body: LoginBody,
    http: {
      ipAddress: string | null;
      userAgent: string | null;
      deviceId: string | null;
    },
    ttlSeconds: number,
  ): Promise<LoginByOrgResult> {
    // ── 1. Résolution de l'organisation (public RLS) ────────────────────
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

    // ── 2. Login normal, avec contexte org ──────────────────────────────
    //
    // ⚠️ `LoginUseCase` lève 401 `auth.mfa_required` si un TOTP est
    //    enrôlé — aucune session n'est créée à ce stade. Le challenge
    //    MFA prendra le relais sur `/v1/auth/mfa/challenge`.
    //    (Limitation : `organizationId` est perdu dans le challenge —
    //    cf. JSDoc du fichier.)
    const result = await this.login.execute(ctx, {
      email: body.email,
      phoneE164: body.phoneE164,
      password: body.password,
      ipAddress: http.ipAddress,
      userAgent: http.userAgent,
      deviceId: http.deviceId,
      ttlSeconds,
      organizationId: org.id,
    });

    // ── 3. Relation staff / client ──────────────────────────────────────
    // The incoming request context is anonymous; scope these reads only after authentication.
    const userContext: TenantContext = {
      userId: result.user.id,
      organizationIds: [org.id],
    };
    const [staff, party] = await Promise.all([
      this.memberships.findByOrgAndUser(userContext, org.id, result.user.id),
      this.parties.findByOrgAndUser(userContext, org.id, result.user.id),
    ]);
    const isStaff = staff !== null;
    const isCustomer = party !== null;
    const needsOnboarding = !isStaff && !isCustomer;

    this.logger.log(
      `Login org réussi (user=${result.user.id}, org=${org.id}, ` +
        `staff=${isStaff}, customer=${isCustomer})`,
    );

    // ── 4. Réponse ──────────────────────────────────────────────────────
    return {
      token: result.token,
      response: {
        user: result.user,
        session: result.session,
        organization: {
          id: org.id,
          slug: org.slug!,
          displayName: org.tradeName ?? org.legalName,
          logoUrl: org.logoUrl,
        },
        isStaff,
        isCustomer,
        needsOnboarding,
      },
    };
  }
}

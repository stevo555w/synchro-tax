/**
 * Rôle : Contrôleur HTTP **self-service** de la vue « mes
 * organisations » — `GET /v1/me/organizations` (le préfixe `v1` est
 * posé par `main.ts`).
 *
 * Le endpoint agrège les DEUX natures d'appartenance d'un compte :
 *   - `staff` → backoffice `/o/:orgId/*` (dérivé de
 *     `organization_memberships.status = 'active'`)
 *   - `customer` / `supplier` → portail `/portal/:slug/*` (dérivé de
 *     `business_parties.user_id` non null + `archived_at IS NULL`)
 *
 * ⚠️ **Route self-service (`/me/*`) — PAS org-scoped** :
 *    - `SessionGuard` (global) **est actif** — pose `ctx.userId` +
 *      `ctx.user`. Sans cookie de session → **401**.
 *    - `OrganizationGuard` (global) est **no-op** — pas de
 *      `:organizationId` dans le path, donc `ctx.organizationId = null`
 *      et `ctx.membershipId = null`.
 *    - `PermissionsGuard` (global) est **no-op** — pas de
 *      `@RequirePermission(...)` sur ce contrôleur, et de toute façon
 *      `ctx.membershipId = null` sur `/me/*` (bug de contexte org).
 *
 * ⚠️ **AUCUN `@RequirePermission` ici** — c'est du self-service :
 *    n'importe quel utilisateur authentifié voit ses propres
 *    organisations. Poser un `@RequirePermission('organization.read')`
 *    sur ce endpoint créerait un cercle vicieux (il faut déjà être
 *    membre d'une org pour lire `ctx.permissions`, mais on veut lister
 *    **toutes** les orgs — y compris celles où on est client sans être
 *    staff, où `permissions` est vide). Le service fait sa propre
 *    validation `UnauthorizedException` si `ctx.userId` est null.
 *
 * ⚠️ **Fix RLS — `listUserOrgIds` en amont** : `ctx.organizationIds`
 *    est vide (`OrganizationGuard` no-op). Le service pré-charge les
 *    IDs d'orgs accessibles via
 *    `repo.listUserOrgIds(ctx, ctx.userId)` (RLS-safe : policies
 *    `organization_memberships_self_read` et `business_parties_self_read`
 *    filtrées par `user_id = app_user_id()`), puis construit un
 *    `TenantContext` scopé pour
 *    `repo.listForUser`. Sans ce pré-chargement, le JOIN
 *    `organizations × organization_memberships` retournerait 0 ligne
 *    (RLS bloque tout sauf les orgs publiées marketplace).
 *
 * ⚠️ **Un compte peut apparaître DEUX FOIS** pour la même organisation
 *    (staff ET client). C'est **intentionnel** — les deux lignes
 *    portent des `kind` différents et ouvrent des interfaces
 *    différentes. Le frontend utilise `(id, kind)` comme clé de liste.
 *
 * ⚠️ **Pas de pagination** — un compte humain a rarement > 50 orgs.
 *    Au-delà, c'est un compte de service ou une anomalie à
 *    investiguer. Le tri est appliqué par le repo :
 *    `joinedAt DESC, displayName ASC`.
 *
 * Dépend de :
 *   - `./organizations.service.ts` (`list`)
 *   - `./organizations.dto.ts` (`ListMyOrganizationsResponseDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `organizations`, `organization_memberships`,
 *   `business_parties`, `access_grants`, `roles` (via le service →
 *   repo).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (memberships + access_grants)
 *   - `0024_organization_marketplace` (business_parties.user_id + slug
 *     + logo_url)
 *   - `0030_organization_memberships_self_read` (lecture self-service)
 */

import { Controller, Get } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { ListMyOrganizationsResponseDto } from './organizations.dto';
import { MyOrganizationsService } from './organizations.service';

/**
 * Contrôleur HTTP self-service de la vue « mes organisations ».
 *
 * Un seul endpoint — `GET /v1/me/organizations` — protégé par
 * `SessionGuard` uniquement (pas d'org-scope, pas de permission fine).
 */
@ApiTags('me/organizations')
@ApiCookieAuth('sessionCookie')
@Controller('me/organizations')
export class MyOrganizationsController {
  constructor(private readonly svc: MyOrganizationsService) {}

  /**
   * Retourne toutes les organisations accessibles au compte authentifié
   * (staff + client + fournisseur).
   *
   * Le client reçoit une liste agrégée où chaque entrée porte son
   * `kind` (`staff` | `customer` | `supplier`) pour router l'UI vers
   * la bonne interface :
   *   - `staff` → `/o/<orgId>/dashboard` (backoffice)
   *   - `customer` / `supplier` → `/portal/<slug>` (portail)
   *
   * ⚠️ **Un compte peut apparaître deux fois pour la même organisation**
   *    (membre staff **ET** client) — deux entrées avec le même `id`
   *    mais des `kind` différents. Le frontend doit utiliser
   *    `(id, kind)` comme clé de liste, pas `id` seul.
   *
   * Les détails métier et exercices fiscaux respectent `organization.read`;
   * les effectifs et invitations respectent `members.read`. Les entrées
   * client/fournisseur n'exposent pas ces données internes; elles ne
   * contiennent que le nombre de notifications non lues de l'utilisateur.
   *
   * ⚠️ **Pas de filtre** — la liste complète est retournée en une
   *    fois. Le tri est `joinedAt DESC, displayName ASC` (les
   *    adhésions les plus récentes en tête, alphabétique ensuite).
   *
   * ⚠️ **Pas de pagination** — voir la JSDoc du DTO
   *    (`ListMyOrganizationsResponseDto`) pour la justification.
   *
   * @param ctx Contexte tenant self-service — `userId` requis (posé
   *            par `SessionGuard`)
   * @returns `{ items }` — liste **non paginée** de toutes les orgs
   *          accessibles, avec `kind` discriminant
   *
   * @throws UnauthorizedException (401) si `ctx.userId` absent
   *         (SessionGuard manquant — bug de câblage) — le service fait
   *         sa propre garde défensive : cette route ne peut PAS être
   *         exposée sans `SessionGuard`
   */
  @Get()
  @ApiOperation({
    summary: 'Mes organisations',
    description:
      'Retourne toutes les organisations accessibles au compte ' +
      'authentifié : celles où il est membre staff (backoffice) ET ' +
      'celles où il est client ou fournisseur (portail). Un compte ' +
      'peut apparaître deux fois pour la même organisation (staff + ' +
      'client) — utiliser `(id, kind)` comme clé de liste. Les détails et ' +
      'exercices respectent `organization.read`, les compteurs de membres ' +
      'et invitations `members.read`; les entrées client/fournisseur ' +
      "n'exposent que leurs propres notifications non lues.",
  })
  @ApiResponse({
    status: 200,
    type: ListMyOrganizationsResponseDto,
    description: 'Liste des organisations accessibles au compte',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
  ): Promise<ListMyOrganizationsResponseDto> {
    return this.svc.listForCurrentUserReadModel(ctx);
  }
}

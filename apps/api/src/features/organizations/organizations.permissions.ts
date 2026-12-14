/**
 * Rôle : Catalogue des permissions de la feature **`organizations`** —
 * module canonique unique couvrant :
 *
 *    1. **Admin org** — profil fiscal, branding, identifiants,
 *       vérifications, exercices fiscaux (open + close).
 *    2. **Publication marketplace** (org admin) — publish / unpublish
 *       via `POST /v1/organizations/:id/marketplace/publish|unpublish`.
 *    3. **Modération plateforme** — listing global
 *       (`GET /v1/platform/organizations`, ses options de sélection et les listes globales de
 *       vérifications, identifiants, memberships, invitations et exercices
 *       fiscaux), curation
 *       (`PATCH /v1/platform/organizations/:id/marketplace/feature`),
 *       force-unpublish
 *       (`POST /v1/platform/organizations/:id/marketplace/unpublish`),
 *       et listing admin fiscal (`GET /v1/organizations`).
 *
 * ⚠️ **Chaque code DOIT exister dans
 *    `database/seeds/reference/001_reference_data.sql`** (table
 *    `permissions`, section « Permissions »). **Ne JAMAIS créer une
 *    permission ad hoc** — si un nouveau code est nécessaire, ajouter
 *    la ligne correspondante au seed **AVANT** de l'utiliser ici.
 *
 * ⚠️ **Pas de permission pour `@Public()`** — les endpoints publics
 *    (`listPublic`, `findPublicBySlug`, `findPublicBySlugForLookup`)
 *    n'ont AUCUNE permission. Le `PermissionsGuard` SKIP les routes
 *    sans décorateur `@RequirePermission(...)`. La sécurité repose sur
 *    RLS + la vue `v_public_organizations` (filtre SQL
 *    `is_marketplace_public = TRUE AND closed_at IS NULL`).
 *
 * ⚠️ **Pas de permission pour `findByIdSystem`** — cette méthode est
 *    un usage INTERNE uniquement (`PreviewInvitationUseCase`,
 *    `AcceptInvitationUseCase`). Elle N'EST PAS exposée par un
 *    controller HTTP. Si elle l'était un jour, ce serait avec
 *    `ORGANIZATION_READ` (mais ce serait une régression — le bypass
 *    RLS est réservé aux flux à jeton signé).
 *
 * ⚠️ **Le guard `PermissionsGuard` lit
 *    `v_user_effective_permissions`** — la vue filtre déjà les
 *    `access_grants` révoqués/expirés/hors-période. Un code absent de
 *    la vue = refus 403 + audit `access.denied` (best-effort).
 *
 * ⚠️ **Mapping endpoints ↔ permissions** (contrôleurs de cette feature
 *    après consolidation) :
 *
 *    **Controllers `organizations`** (org-scoped, authentifiés) :
 *
 *    | Contrôleur                            | Endpoint                                  | Permission           |
 *    |---|---|---|
 *    | `organizations.controller`            | `GET    /v1/organizations/:id`            | `ORGANIZATION_READ`  |
 *    | `organizations.controller`            | `PATCH  /v1/organizations/:id`            | `ORGANIZATION_UPDATE`|
 *    | `organizations.controller`            | `PATCH  /v1/organizations/:id/branding`   | `ORGANIZATION_UPDATE`|
 *    | `organizations.controller`            | `DELETE /v1/organizations/:id`            | `ORGANIZATION_UPDATE`|
 *    | `organizations.controller`            | `POST   /v1/organizations/:id/marketplace/publish`   | `MARKETPLACE_PUBLISH` |
 *    | `organizations.controller`            | `POST   /v1/organizations/:id/marketplace/unpublish` | `MARKETPLACE_PUBLISH` |
 *    | `identifiers.controller` | `GET`                                     | `ORGANIZATION_READ`  |
 *    | `identifiers.controller` | `POST/PATCH/DELETE`                       | `ORGANIZATION_UPDATE`|
 *    | `organization-verifications.controller` | `GET`                                   | `ORGANIZATION_READ`  |
 *    | `organization-verifications.controller` | `POST`                                  | `ORGANIZATION_UPDATE`|
 *    | `memberships.controller` | `GET`                                     | `MEMBERS_READ`       |
 *    | `memberships.controller` | `PATCH/DELETE`                            | `MEMBERS_MANAGE`     |
 *    | `access-grants.controller`            | `GET`                                     | `MEMBERS_READ`       |
 *    | `access-grants.controller`            | `POST/DELETE`                             | `MEMBERS_MANAGE`     |
 *    | `invitations.controller`              | `GET`                                     | `MEMBERS_READ`       |
 *    | `invitations.controller`              | `POST/PATCH/DELETE`                       | `MEMBERS_MANAGE`     |
 *    | `fiscal-years.controller`             | `GET`                                     | `ORGANIZATION_READ`  |
 *    | `fiscal-years.controller`             | `POST`                                    | `ORGANIZATION_UPDATE`|
 *    | `fiscal-years.controller`             | `POST /:id/close`                         | `FISCAL_YEARS_CLOSE` |
 *    | `organizations.controller`         | `GET    /v1/me/organizations`             | ∅ (self-service)     |
 *
 *    **Controllers `platform`** (modération plateforme) :
 *
 *    | Contrôleur                              | Endpoint                                                         | Permission                    |
 *    |---|---|---|
 *    | `platform-organizations.controller`     | `GET   /v1/platform/organizations`                               | `PLATFORM_MANAGE_USERS`       |
 *    | `platform-organizations.controller`     | `GET   /v1/platform/organizations`                   | `PLATFORM_MANAGE_MARKETPLACE` |
 *    | `platform-organizations.controller`     | `GET   /v1/platform/organizations/options`                       | `PLATFORM_MANAGE_USERS`       |
 *    | `platform-organizations.controller`     | `GET   /v1/platform/organizations/{verifications,identifiers,memberships,invitations,fiscal-years}` | `PLATFORM_MANAGE_USERS` |
 *    | `platform-organizations.controller`     | `PATCH /v1/platform/organizations/:id/marketplace/feature`       | `PLATFORM_MANAGE_MARKETPLACE` |
 *    | `platform-organizations.controller`     | `POST  /v1/platform/organizations/:id/marketplace/unpublish`     | `PLATFORM_MANAGE_MARKETPLACE` |
 *
 *    **Controllers `marketplace`** (`@Public()`, aucune permission) :
 *
 *    | Contrôleur                          | Endpoint                                            | Permission |
 *    |---|---|---|
 *    | `public-organizations.controller`   | `GET /v1/organizations`                             | ∅ (public) |
 *    | `public-organizations.controller`   | `GET /v1/organizations/:slug`                       | ∅ (public) |
 *    | `public-organizations.controller`   | `GET /v1/organizations/:slug/lookup`                | ∅ (public) |
 *
 *    ⚠️ **Deux permissions distinctes pour `list`** — le même endpoint
 *    `GET /v1/organizations` peut être servi par deux controllers selon
 *    la permission requise :
 *      - admin fiscal (`platform.manage_users`) → filtre sur `kind`,
 *        `verificationStatus` (audit fiscal OHADA) ;
 *      - modération marketplace (`platform.manage_marketplace`) →
 *        filtre sur `isPublished`, `isFeatured` (curation éditoriale).
 *    Le service `OrganizationsService.list` accepte TOUS les filtres —
 *    chaque controller décide quels filtres exposer via `@ApiQuery`.
 *
 *    ⚠️ **`organizations.controller` n'utilise AUCUNE permission** —
 *    c'est du self-service (`/v1/me/*`). Voir `PermissionsGuard` :
 *    `membershipId` est null sur ces routes → le guard skip. Ne JAMAIS
 *    mettre `@RequirePermission(...)` sur `/v1/me/*` (bug de contexte
 *    org).
 *
 * ⚠️ **`marketplace.read` / `marketplace.write` NE SONT PAS dans ce
 *    fichier** — ces permissions couvrent le **catalogue** (produits,
 *    catégories, attributs, images, types) qui vit dans le module
 *    `marketplace/catalog-items/` (et dérivés). Elles sont déclarées
 *    dans `marketplace/catalog-items/catalog-items.permissions.ts`.
 *    Ne PAS les importer ici — séparation des concerns :
 *      - `organizations.permissions.ts` → org profile + publication +
 *        modération ;
 *      - `catalog-items.permissions.ts` → CRUD catalogue (marketplace
 *        interne à l'org).
 *
 * ⚠️ **`platform.manage_users` ≠ `platform.manage_marketplace`** — ce
 *    sont deux permissions plateforme DISTINCTES :
 *      - `platform.manage_users` → gestion des comptes utilisateurs,
 *        état des membres, et **listing fiscal des orgs**
 *        (`GET /v1/platform/organizations` — audit OHADA).
 *      - `platform.manage_marketplace` → curation éditoriale
 *        (`is_featured`, `sort_order`) + force-unpublish de n'importe
 *        quelle org.
 *    Les deux rôles sont donnés à `platform_admin` par défaut (seed
 *    `role_permissions`), mais peuvent être dissociés dans le futur
 *    (ex. un modérateur éditorial qui ne peut pas lire les données
 *    fiscales).
 *
 * Dépend de :
 *   - `database/seeds/reference/001_reference_data.sql` (source de
 *     vérité — table `permissions`, section « Permissions »)
 *
 * Ressources DB touchées : `permissions`, `role_permissions`,
 *   `access_grants` (via `v_user_effective_permissions` — lecture par
 *   le guard uniquement).
 *
 * À implémenter :
 *   - `ORGANIZATIONS_PERMISSIONS` — objet readonly des codes utilisés.
 *   - `OrganizationsPermission` — union type des valeurs.
 *
 * À respecter :
 *   - Ne jamais créer une permission ad hoc hors seed.
 *   - Les valeurs sont **littérales** — pas de `concat()`, pas de
 *     variable. Un code dynamique casserait le typage (union
 *     discriminée) et empêcherait l'autocomplétion IDE.
 *   - `organizations` n'apparaît PAS dans ce catalogue — self-service.
 *   - `@Public()` endpoints n'apparaissent PAS — pas de permission.
 *   - `findByIdSystem` n'apparaît PAS — usage interne.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (create `permissions`, `roles`,
 *     `role_permissions`)
 *   - `0024_organization_marketplace` (ajout `marketplace.publish`,
 *     `marketplace.read`, `marketplace.write`,
 *     `platform.manage_marketplace`)
 */

/**
 * Catalogue des permissions de la feature `organizations`.
 *
 * Chaque constante est référencée par les décorateurs
 * `@RequirePermission(...)` des contrôleurs. Les valeurs DOIVENT
 * correspondre à `permissions.code` en base — vérifier via :
 *
 *   ```bash
 *   grep -E "(organization|members|marketplace|accounting\.close_period|platform\.manage_(users|marketplace))" \
 *     database/seeds/reference/001_reference_data.sql
 *   ```
 *
 * ⚠️ **Noms des constantes** — convention `SCREAMING_SNAKE_CASE`
 *    alignée sur le code permission (`organization.read` →
 *    `ORGANIZATION_READ`). Une exception : `FISCAL_YEARS_CLOSE`
 *    réutilise `accounting.close_period` (sémantiquement la même
 *    opération — clôture d'exercice clôt implicitement toutes les
 *    périodes comptables de son intervalle).
 */
export const ORGANIZATIONS_PERMISSIONS = {
  // ═══════════════════════════════════════════════════════════════════
  // PROFIL & PARAMÈTRES DE L'ORGANISATION
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Lecture du profil fiscal et des métadonnées de l'organisation.
   *
   * ⚠️ **Couverture lecture** — autorise :
   *    - `GET /v1/organizations/:id` (profil fiscal complet) ;
   *    - `GET /v1/organizations/:id/identifiers` (identifiants
   *      fiscaux/réglementaires) ;
   *    - `GET /v1/organizations/:id/verifications` (historique de
   *      vérification) ;
   *    - `GET /v1/organizations/:id/fiscal-years` (exercices fiscaux,
   *      listing).
   *
   * ⚠️ **Accordée par défaut** aux rôles `org_owner`, `org_admin`,
   *    `accountant`, `preparer`, `viewer` (seed `role_permissions`).
   *    JAMAIS au rôle `approver` (qui n'a que `declarations.approve` +
   *    `payments.read`).
   *
   * ⚠️ **Ne couvre PAS la marketplace publique** — les endpoints
   *    `@Public()` (`listPublic`, `findPublicBySlug`, `findPublicBySlugForLookup`)
   *    n'ont AUCUNE permission (aucun décorateur). Un visiteur
   *    anonyme peut lire la projection publique via
   *    `v_public_organizations`.
   *
   * ⚠️ **`findByIdSystem` (bypass RLS) N'EST PAS couvert** — c'est un
   *    usage interne (invitation preview/accept) qui n'expose pas de
   *    route HTTP.
   */
  ORGANIZATION_READ: 'organization.read',

  /**
   * Écriture sur le profil fiscal et les métadonnées de l'organisation.
   *
   * ⚠️ **Couverture écriture** — autorise :
   *    - `PATCH /v1/organizations/:id` (profil fiscal) ;
   *    - `PATCH /v1/organizations/:id/branding` (logo, cover, theme,
   *      hero login, slug) ;
   *    - `DELETE /v1/organizations/:id` (soft-close — action
   *      terminale) ;
   *    - `POST/PATCH/DELETE /v1/organizations/:id/identifiers` ;
   *    - `POST /v1/organizations/:id/verifications` (soumettre un
   *      dossier de vérification) ;
   *    - `POST /v1/organizations/:id/fiscal-years` (ouvrir un nouvel
   *      exercice fiscal — la CLÔTURE utilise `FISCAL_YEARS_CLOSE`).
   *
   * ⚠️ **Ne couvre PAS la publication marketplace** — les endpoints
   *    `POST /:id/marketplace/publish|unpublish` utilisent
   *    `MARKETPLACE_PUBLISH` (dette V0 corrigée : la publication
   *    n'est pas une simple mise à jour de profil, elle impacte le SEO
   *    et les liens externes → permission dédiée).
   *
   * ⚠️ **Ne couvre PAS la curation plateforme** —
   *    `isFeatured`/`sortOrder` sont contrôlés par
   *    `PLATFORM_MANAGE_MARKETPLACE`. Un org admin ne peut PAS
   *    s'auto-promouvoir.
   *
   * ⚠️ **Accordée par défaut** aux rôles `org_owner`, `org_admin`,
   *    `accountant`, `preparer`. JAMAIS à `viewer` (lecture seule) ni
   *    à `approver`.
   */
  ORGANIZATION_UPDATE: 'organization.update',

  // ═══════════════════════════════════════════════════════════════════
  // MEMBRES & ACCÈS (staff de l'organisation)
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Lecture des membres, invitations et grants d'accès de l'org.
   *
   * ⚠️ **Couverture lecture** — autorise :
   *    - `GET /v1/organizations/:id/memberships` (liste des membres) ;
   *    - `GET /v1/organizations/:id/access-grants` (grants par
   *      utilisateur) ;
   *    - `GET /v1/organizations/:id/invitations` (invitations
   *      pending/acceptées/révoquées).
   *
   * ⚠️ **Accordée par défaut** aux rôles `org_owner`, `org_admin`.
   *    JAMAIS à `viewer`, `preparer`, `accountant` ou `approver`
   *    (ces rôles ne doivent pas pouvoir énumérer les accès d'une
   *    organisation).
   */
  MEMBERS_READ: 'members.read',

  /**
   * Écriture sur les membres, invitations et grants d'accès.
   *
   * ⚠️ **Couverture écriture** — autorise :
   *    - `POST /v1/organizations/:id/invitations` (inviter un user) ;
   *    - `PATCH /v1/organizations/:id/invitations/:id` (modifier
   *      rôle/expiration) ;
   *    - `DELETE /v1/organizations/:id/invitations/:id` (révoquer) ;
   *    - `PATCH /v1/organizations/:id/memberships/:id` (changer rôle) ;
   *    - `DELETE /v1/organizations/:id/memberships/:id` (retirer un
   *      membre) ;
   *    - `POST/DELETE /v1/organizations/:id/access-grants` (attribuer
   *      / révoquer un grant cross-org).
   *
   * ⚠️ **Accordée par défaut** aux rôles `org_owner`, `org_admin`.
   *    JAMAIS à `accountant` (qui peut modifier le catalogue mais pas
   *    les accès).
   */
  MEMBERS_MANAGE: 'members.manage',

  // ═══════════════════════════════════════════════════════════════════
  // PUBLICATION MARKETPLACE (org admin)
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Publication / dépublication de l'organisation dans la marketplace
   * publique.
   *
   * ⚠️ **Couverture** — autorise :
   *    - `POST /v1/organizations/:id/marketplace/publish` (body
   *      `{ slug }`) — bascule `is_marketplace_public = TRUE` + pose
   *      le `slug` ;
   *    - `POST /v1/organizations/:id/marketplace/unpublish` (body
   *      `{}`) — bascule `is_marketplace_public = FALSE` (slug
   *      conservé).
   *
   * ⚠️ **Permission DÉDIÉE** (pas `ORGANIZATION_UPDATE`) — la
   *    publication impacte :
   *      - le SEO (`<slug>.guc.cm` référencé par Google) ;
   *      - les liens externes (marketing, réseaux sociaux, emails) ;
   *      - le proxy Next.js (`régénération ISR` des pages
   *        `<slug>.guc.cm`).
   *    Une publication accidentelle peut créer un churn coûteux — la
   *    permission permet de la restreindre aux rôles « manager » sans
   *    donner accès à toutes les écritures org (`updateBranding`,
   *    `softClose`).
   *
   * ⚠️ **Ne couvre PAS `isFeatured`/`sortOrder`** — la curation est
   *    contrôlée par `PLATFORM_MANAGE_MARKETPLACE`. Un org admin qui a
   *    `marketplace.publish` peut décider *si* son org est visible,
   *    mais pas *à quelle position* dans le classement.
   *
   * ⚠️ **Accordée par défaut** aux rôles `org_owner`, `org_admin`,
   *    `accountant` (dans le seed — `org_admin` a la permission sauf
   *    `declarations.submit`, `payments.initiate` ; `accountant` l'a
   *    explicitement dans son bloc `role_permissions`).
   */
  MARKETPLACE_PUBLISH: 'marketplace.publish',

  // ═══════════════════════════════════════════════════════════════════
  // MODÉRATION PLATEFORME
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Gestion des comptes utilisateurs et **listing fiscal** des
   * organisations (admin plateforme).
   *
   * ⚠️ **Couverture** — autorise :
   *    - `GET /v1/platform/organizations` — listing GLOBAL de toutes
   *      les orgs avec filtres fiscaux (`kind`,
   *      `verificationStatus`, `countryCode`, `includeClosed`,
   *      `q` — ILIKE sur `legalName`, `tradeName`, `sector`).
   *    - Hors périmètre `organizations` : gestion des comptes users,
   *      reviews d'applications, gestion des anomalies, etc.
   *
   * ⚠️ **Cette permission N'EST PAS `platform.manage_marketplace`** —
   *    les deux sont données à `platform_admin` par défaut, mais
   *    peuvent être dissociées :
   *      - `manage_users` → données fiscales complètes (audit OHADA,
   *        `legalName`, `verificationStatus`, `taxAuthorityId`) ;
   *      - `manage_marketplace` → curation éditoriale uniquement
   *        (`isFeatured`, `sortOrder`).
   *    Un futur rôle « modérateur éditorial » n'aurait QUE
   *    `manage_marketplace`.
   *
   * ⚠️ **Accordée par défaut** UNIQUEMENT au rôle `platform_admin`
   *    (aucun rôle org ne l'a).
   */
  PLATFORM_MANAGE_USERS: 'platform.manage_users',

  /**
   * Curation éditoriale et retrait forcé d'organisations dans la
   * marketplace publique (admin plateforme).
   *
   * ⚠️ **Couverture** — autorise :
   *    - `GET /v1/platform/organizations` — listing GLOBAL
   *      avec filtres de modération (`isPublished`, `isFeatured`,
   *      `countryCode`, `includeClosed`, `q` — ILIKE sur
   *      `displayName`, `legalName`, `tradeName`, `slug`).
   *    - `PATCH /v1/platform/organizations/:id/marketplace/feature` —
   *      curation (`isFeatured`, `sortOrder`).
   *    - `POST /v1/platform/organizations/:id/marketplace/unpublish` —
   *      retrait forcé avec motif obligatoire (audit conformité).
   *
   * ⚠️ **Séparation des pouvoirs** — l'org admin NE PEUT PAS
   *    s'auto-promouvoir (`isFeatured`) ni se retirer lui-même du
   *    classement éditorial. La curation est réservée à la
   *    plateforme (miroir du modèle « featured apps » App Store /
   *    Play Store).
   *
   * ⚠️ **Le retrait forcé (`forceUnpublish`) est IDEMPOTENT** —
   *    ré-appeler sur une org déjà dépubliée retourne 200 no-op,
   *    mais l'audit (`marketplace.organization_force_unpublished`)
   *    est écrit QUAND MÊME (motif tracé, `wasPublished: false`).
   *    Utile pour détecter les tentatives répétées d'un admin
   *    compromis.
   *
   * ⚠️ **Accordée par défaut** UNIQUEMENT au rôle `platform_admin`
   *    (aucun rôle org ne l'a).
   */
  PLATFORM_MANAGE_MARKETPLACE: 'platform.manage_marketplace',

  // ═══════════════════════════════════════════════════════════════════
  // EXERCICES FISCAUX (clôture — opération sensible)
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Clôture d'un exercice fiscal (opération TERMINALE et sensible).
   *
   * ⚠️ **Couverture** — autorise UNIQUEMENT :
   *    - `POST /v1/organizations/:id/fiscal-years/:id/close` —
   *      clôture définitive d'un exercice.
   *    - L'**ouverture** d'un exercice (`POST /fiscal-years`) utilise
   *      `ORGANIZATION_UPDATE` (non sensible).
   *
   * ⚠️ **Sémantique fiscale** — la clôture d'un exercice fiscal clôt
   *    implicitement TOUTES les périodes comptables de son intervalle
   *    (contrainte OHADA). Conséquences :
   *      - plus aucune écriture comptable ne peut être validée dans
   *        l'intervalle (immuabilité post-clôture) ;
   *      - les déclarations fiscales associées deviennent
   *        « verrouillées » (préparation impossible) ;
   *      - la clôture est **irréversible** (aucune réouverture —
   *        décision V1).
   *
   * ⚠️ **Réutilisation de `accounting.close_period`** — il n'existe
   *    PAS de `fiscal_years.close` dédié dans le seed. On réutilise
   *    la permission existante `accounting.close_period`
   *    (sémantiquement équivalente — clôturer un exercice = clôturer
   *    toutes ses périodes). C'est un choix de modélisation :
   *      - évite d'ajouter une permission quasi-dupliquée ;
   *      - aligne le concept « clôture fiscale » sur le concept
   *        « clôture comptable » (même impact métier) ;
   *      - si un jour on veut dissocier (ex. clôture fiscale SANS
   *        clôture comptable), ajouter une migration
   *        `0XXX_add_fiscal_years_close_permission.sql` + une ligne
   *        dans `001_reference_data.sql`.
   *
   * ⚠️ **Accordée par défaut** aux rôles `org_owner`, `org_admin`,
   *    `accountant` (le comptable est la personne qui clôture
   *    typiquement les exercices). JAMAIS au `preparer` (qui prépare
   *    mais ne clôture pas) ni au `approver` ni au `viewer`.
   */
  FISCAL_YEARS_CLOSE: 'accounting.close_period',
} as const;

/**
 * Union type des valeurs du catalogue `ORGANIZATIONS_PERMISSIONS`.
 *
 * Utilisable pour :
 *   - typage exhaustif des décorateurs (`@RequirePermission(p: OrganizationsPermission)`) ;
 *   - exhaustivité `switch` (TypeScript force le `default` si un
 *     nouveau code est ajouté) ;
 *   - tests anti-régression (vérifier que chaque code existe en DB
 *     via `SELECT code FROM permissions WHERE code IN (...)`).
 *
 * @example
 *   ```typescript
 *   const P = ORGANIZATIONS_PERMISSIONS;
 *   type P = OrganizationsPermission;
 *
 *   function checkPermission(p: P): boolean {
 *     switch (p) {
 *       case 'organization.read':      return hasReadAccess();
 *       case 'organization.update':    return hasWriteAccess();
 *       case 'members.read':           return isAdmin();
 *       case 'members.manage':         return isOwner();
 *       case 'marketplace.publish':    return isManager();
 *       case 'platform.manage_users':  return isPlatformAdmin();
 *       case 'platform.manage_marketplace': return isPlatformAdmin();
 *       case 'accounting.close_period': return isAccountant();
 *       // TypeScript force le default si un code est ajouté
 *     }
 *   }
 *   ```
 */
export type OrganizationsPermission =
  (typeof ORGANIZATIONS_PERMISSIONS)[keyof typeof ORGANIZATIONS_PERMISSIONS];

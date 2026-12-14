/**
 * @module features/accounting/account-plans/table/types
 *
 * @description Contrats typés de la table d'administration des **plans
 * comptables** (`account_plans`) — vue **tri-portée** :
 *
 *   - **`platform`** — admin plateforme gère le catalogue GLOBAL des
 *     plans système (`GET /v1/platform/ledger/accounts/plans`). Tous les
 *     statuts (`draft`, `validated`, `retired`) sont visibles. Les
 *     actions d'écriture (édit, valider, supprimer) ne sont possibles
 *     que sur les plans `draft`.
 *
 *   - **`organization`** — org admin consulte les plans compatibles avec
 *     son organisation (`GET /v1/ledger/accounts/plans`). Seuls les
 *     plans `validated` sont retournés, filtrés par le pays de l'org
 *     courante. Action unique : **sélectionner** un plan pour le lier à
 *     l'organisation (`POST /v1/ledger/accounts/plans/:id/select`).
 *
 *   - **`selectable`** — picker utilisé pendant l'onboarding pour
 *     choisir le plan d'une nouvelle organisation
 *     (`GET /v1/account-plans/selectable?countryCode=CM`). Seuls les
 *     plans `validated` sont retournés, filtrés par le pays choisi dans
 *     le formulaire. Action : **sélectionner** un plan (stocké
 *     localement, soumis avec la création de l'org).
 *
 * ════════════════════════════════════════════════════════════════════════
 * CYCLE DE VIE (`status`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - **`draft`** — plan en cours de rédaction. Modifiable et
 *     supprimable par la plateforme. **N'est JAMAIS retourné aux
 *     listes org-scoped ou selectable.** Édition inline et actions
 *     `validate` / `delete` possibles.
 *   - **`validated`** — plan validé par une personne différente de son
 *     créateur (principe des quatre yeux). **Immuable** après
 *     validation. Peut être affecté à une organisation (via le flow
 *     `select`). Les listes org et selectable ne retournent QUE ce
 *     statut.
 *   - **`retired`** — plan conservé pour l'historique (des organisations
 *     peuvent y être rattachées) mais NON sélectionnable. Peut toujours
 *     être consulté par la plateforme.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`code` et `version` immuables** — ces deux champs forment
 *    l'identité historique du plan (`ohada@2017`). Toute modification
 *    est refusée par le backend. Le formulaire les désactive en mode
 *    édition.
 *
 * ⚠️ **`countryCode` nullable** — `null` = plan **supranational**
 *    (applicable à tous les pays, e.g. référentiel IFRS). L'UI affiche
 *    un badge « Supranational » dans ce cas, avec une icône globe.
 *
 * ⚠️ **`sourceReference` et `sourceUrl`** — facultatifs en `draft`,
 *    **obligatoires pour la validation**. Le sous-formulaire de
 *    validation expose les prérequis et permet d'ouvrir l'édition du
 *    brouillon pour compléter la source.
 *
 * ⚠️ **Sélection org / selectable — `selectedPlanId`** — la ligne
 *    correspondant à ce UUID est mise en évidence (fond `primary/5`,
 *    bordure gauche `primary`). En mode `selectable`, la sélection est
 *    locale (state du formulaire onboarding) ; en mode `organization`,
 *    la sélection est déjà persistée côté backend (via
 *    `useOrganizationAccountPlan`).
 *
 * ⚠️ **`nextCursor` au lieu de `hasNextPage`** — la table reçoit un
 *    curseur opaque unique (`nextCursor`). Pour un `useInfiniteQuery`
 *    (cas `selectable`), le parent aplatit `data.pages.map(p =>
 *    p.items).flat()` et passe `nextCursor = lastPage?.nextCursor`.
 *    La table ne sait pas (et ne doit pas savoir) si les données
 *    proviennent d'un `useQuery` simple ou d'un `useInfiniteQuery` —
 *    elle reçoit juste un tableau plat + un curseur de continuation.
 *
 * ⚠️ **Actions en `organization`/`selectable` — pas d'édition** — les
 *    plans validés sont immuables. Seule l'action `onSelect` est
 *    exposée. `onEdit`/`onValidate`/`onDelete` sont ignorés (masqués
 *    par la colonne `actions`).
 *
 * ⚠️ **Filtres de query — plateforme uniquement** — `status` et
 *    `countryCode` sont pertinents uniquement en portée `platform`.
 *    En portée `organization`, `countryCode` est implicite (org's
 *    country). En portée `selectable`, `countryCode` est un **input
 *    requis** (non un filtre) mais reste dans la query pour cohérence
 *    du typage.
 *
 * ⚠️ **`selectedPlanId` — optionnel, tous scopes** — ignoré en portée
 *    `platform` (pas de sélection). Utilisé en `organization` et
 *    `selectable` pour mettre en évidence la ligne courante.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉPENDANCES
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `@workspace/contracts` :
 *     - `AccountPlanResponse` (row DTO)
 *     - `AccountPlanStatus` — dérivé de `AccountPlanResponse['status']`
 *     - `PlatformAccountPlansControllerListQuery` (query plateforme)
 *     - `AccountPlansControllerListQuery` (query org)
 *
 * Utilisé par :
 *   - `features/accounting/account-plans/table/columns.tsx`
 *   - `features/accounting/account-plans/table/table.tsx`
 *   - `features/accounting/account-plans/details.tsx`
 *   - `features/accounting/account-plans/form.tsx`
 *   - `app/[locale]/(app)/admin/accounting/plans/page.tsx`
 *   - `app/[locale]/(app)/o/[organizationId]/accounting/plans/page.tsx`
 *   - `app/[locale]/(app)/onboarding/plan/page.tsx` (flow création org)
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans, account_plan_versions)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0034_account_plan_validation` (cycle de vie draft/validated/retired)
 */

import type {
  AccountPlanResponse,
  PlatformAccountPlansControllerListQuery,
} from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// PORTÉE DE LA VUE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Portée de la vue « plans comptables ».
 *
 * Chaque portée détermine :
 *   - **le hook de fetch** utilisé par la page consommatrice ;
 *   - **les colonnes visibles** (le statut et le pays sont moins
 *     pertinents en org/selectable — tous les plans ont déjà le même
 *     statut `validated` et le même pays que l'org) ;
 *   - **les actions disponibles** (`onSelect` en org/selectable,
 *     `onEdit`/`onValidate`/`onDelete` en platform) ;
 *   - **la façon dont `selectedPlanId` est géré** (ignoré en platform,
 *     state local en selectable, backend en organization).
 *
 * @see {@link AccountPlansTableProps} pour l'usage concret.
 */
export type AccountPlanScope = 'platform' | 'organization' | 'selectable';

// ════════════════════════════════════════════════════════════════════════════
// ALIAS DTO — LIGNE ET STATUT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ligne de la table plans comptables.
 *
 * Alias direct du DTO OpenAPI `AccountPlanResponse`. Tous les champs
 * sont accessibles :
 *   - `id`, `code`, `version`, `name` ;
 *   - `countryCode` (nullable — `null` = supranational) ;
 *   - `status` (`draft` | `validated` | `retired`) ;
 *   - `sourceReference`, `sourceUrl` (nullable — obligatoires pour valider) ;
 *   - `validatedBy`, `validatedAt` (null tant que `status !== 'validated'`) ;
 *   - `createdBy`, `createdAt`.
 */
export type AccountPlanRow = AccountPlanResponse;

/**
 * Statut du cycle de vie d'un plan comptable.
 *
 * Alias de `AccountPlanResponse['status']` — un ajout côté backend
 * propage automatiquement le type.
 *
 * @see {@link AccountPlanStatusEnum} pour la liste exhaustive des valeurs.
 */
export type AccountPlanStatus = AccountPlanResponse['status'];

/**
 * Liste exhaustive des statuts (au format `readonly const`), alignée sur
 * `ACCOUNT_PLAN_STATUSES` backend.
 *
 * Utilisée pour :
 *   - construire les facettes `<FacetedFilter>` ;
 *   - parser les `searchParams` URL (validation stricte) ;
 *   - alimenter les `<Select>` du formulaire d'édition.
 */
export const ACCOUNT_PLAN_STATUSES = [
  'draft',
  'validated',
  'retired',
] as const satisfies readonly AccountPlanStatus[];

// ════════════════════════════════════════════════════════════════════════════
// QUERY DE LA TABLE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Query contrôlée de la table plans comptables.
 *
 * **Union logique des 3 queries backend** :
 *   - `PlatformAccountPlansControllerListQuery` (admin) — sup-ensemble
 *     avec `status` + `countryCode` + `q` + pagination ;
 *   - `AccountPlansControllerListQuery` (org) — seulement `q` +
 *     pagination (le country et le status `validated` sont implicites) ;
 *   - `SelectableAccountPlansQuery` (onboarding) — `countryCode` requis
 *     + `q` + pagination.
 *
 * ⚠️ **Champs de query par portée** :
 *
 * | Champ | platform | organization | selectable |
 * |---|:---:|:---:|:---:|
 * | `limit` | ✅ | ✅ | ✅ |
 * | `cursor` | ✅ | ✅ | ✅ |
 * | `q` | ✅ | ✅ | ✅ |
 * | `status` | ✅ | ❌ (implicite `validated`) | ❌ (implicite `validated`) |
 * | `countryCode` | ✅ (filtre) | ❌ (implicite org's country) | ✅ (**requis**, pas filtre) |
 *
 * Les champs non applicables sont `undefined` (jamais passés au hook).
 * Le hook du consumer décide quels champs il transmet réellement à
 * l'API — la query de la table reste une intersection prudente.
 */
export interface AccountPlansTableQuery {
  /** Nombre max de résultats par page (1–200, défaut 50). */
  limit?: number;
  /** Curseur keyset opaque de la page suivante. */
  cursor?: string;
  /** Recherche ILIKE sur `code` et `name` (1–200 chars). */
  q?: string;

  /**
   * Filtre statut. **Platform uniquement.**
   *
   * En portée `organization` et `selectable`, tous les plans
   * retournés sont `validated` — le filtre n'a pas de sens et doit
   * rester `undefined`.
   */
  status?: AccountPlanStatus;

  /**
   * Pays ISO 3166-1 alpha-2.
   *
   * - **Platform** : filtre optionnel (permet de lister les plans
   *   d'un pays précis, ou `undefined` = tous les pays).
   * - **Organization** : ❌ `undefined` (implicite — le plan doit
   *   correspondre au pays de l'org courante, ou être supranational).
   * - **Selectable** : ✅ **requis** (le pays choisi dans le
   *   formulaire d'onboarding détermine les plans compatibles).
   *
   * ⚠️ En `selectable`, la valeur n'est pas un « filtre » au sens UI
   *    — c'est un input de la query globale du flow onboarding. La
   *    table la reçoit telle quelle pour la transmettre au hook.
   */
  countryCode?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// ACTIONS DE LIGNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks du menu contextuel d'une ligne plan comptable.
 *
 * ⚠️ **Actions conditionnelles par statut et portée** — le composant
 *    `<AccountPlansTable>` filtre les callbacks selon :
 *
 * | Action | platform + draft | platform + validated/retired | organization | selectable |
 * |---|:---:|:---:|:---:|:---:|
 * | `onViewDetails` | ✅ | ✅ | ✅ | ✅ |
 * | `onViewAccounts` | ✅ | ✅ | ❌ | ❌ |
 * | `onEdit` | ✅ | ❌ (immuable) | ❌ | ❌ |
 * | `onValidate` | ✅ | ❌ (déjà validé) | ❌ | ❌ |
 * | `onDelete` | ✅ | ❌ (immuable) | ❌ | ❌ |
 * | `onSelect` | ❌ | ❌ | ✅ | ✅ |
 *
 * Le consumer définit TOUS les callbacks qu'il supporte ; la table
 * décide lesquels afficher par ligne. Aucun callback n'a à être
 * conditionné côté consumer.
 */
export interface AccountPlanRowActions {
  /**
   * Ouvre la fiche détail (`?view=<id>`).
   *
   * Disponible dans **toutes les portées et tous les statuts**.
   */
  onViewDetails?: (plan: AccountPlanRow) => void;

  /**
   * Ouvre la liste des comptes rattachés au plan.
   *
   * Disponible uniquement en portée `platform`, quel que soit le statut.
   */
  onViewAccounts?: (plan: AccountPlanRow) => void;

  /**
   * Ouvre l'édition du brouillon (`?edit=<id>`).
   *
   * ⚠️ **Platform + draft uniquement.** Le formulaire refuse
   *    l'édition des plans `validated`/`retired` (champs `code`,
   *    `version`, `status` immuables ; le backend renvoie 409 si
   *    tenté).
   */
  onEdit?: (plan: AccountPlanRow) => void;

  /**
   * Ouvre le sous-formulaire de validation (`?edit=<id>&form=validate`).
   *
   * ⚠️ **Platform + draft uniquement.** La validation exige
   *    `sourceReference` ET une URL HTTPS valide. Le formulaire dédié
   *    expose les prérequis, leurs conséquences et une action pour
   *    compléter la source si elle manque.
   *
   * ⚠️ **Principe des quatre yeux** — le backend refuse la validation
   *    si le validateur est le créateur du plan (`409`). Le formulaire
   *    avertit l'admin et bloque la soumission avant l'appel API.
   */
  onValidate?: (plan: AccountPlanRow) => void;

  /**
   * Ouvre la dialog de suppression (`?delete=<id>`).
   *
   * ⚠️ **Platform + draft uniquement.** La suppression est
   *    **hard delete** (pas de soft). Refusée si le plan est référencé
   *    par une organisation (`409`).
   */
  onDelete?: (plan: AccountPlanRow) => void;

  /**
   * Sélectionne ce plan (org-scoped ou onboarding).
   *
   * **Portée `organization`** — déclenche
   * `POST /v1/ledger/accounts/plans/:id/select` via
   * `useSelectOrganizationAccountPlan`. Le backend effectue en UNE
   * transaction :
   *   1. Affectation du plan à l'organisation.
   *   2. Création des journaux standards (ventes, achats, banque, caisse).
   *   3. Correspondances `accounting_category ↔ ledger_account`.
   *
   * **Portée `selectable`** — stocke localement l'UUID du plan (state
   * du formulaire onboarding). Aucun appel API immédiat. La sélection
   * est soumise avec `POST /v1/organizations` à l'étape finale.
   *
   * ⚠️ **Après succès** (portée `organization`), les queries
   *    `organizationAccountPlans.*`, `organizationAccountPlan.current`,
   *    `ledgerAccounts.*`, `journals.*` et `categoryAccounts.*` sont
   *    invalidées (cf. hook `useSelectOrganizationAccountPlan`).
   */
  onSelect?: (plan: AccountPlanRow) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURATION COLONNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Identifiants des colonnes de la table plans comptables.
 *
 * Utilisé par `hiddenColumns` (masquage initial) et le column selector
 * (masquage dynamique via `<DataTable>`).
 *
 * ⚠️ **Colonnes platform-only** — `status` n'a pas de sens en org/
 *    selectable (tous `validated`). `sourceReference`/`sourceUrl` sont
 *    utiles partout mais plus pertinents côté plateforme (audit).
 *    `validatedBy`/`validatedAt` sont des champs d'audit
 *    plateforme-only.
 */
export type AccountPlanColumnId =
  | 'identity'
  | 'name'
  | 'countryCode'
  | 'status'
  | 'sourceReference'
  | 'sourceUrl'
  | 'validatedBy'
  | 'validatedAt'
  | 'createdAt'
  | 'actions';

/**
 * Configuration d'inclusion/exclusion des colonnes.
 *
 * ⚠️ **Valeurs par défaut** — les colonnes principales (`identity`,
 *    `name`, `countryCode`, `status`, `actions`) sont visibles.
 *    `sourceReference`, `sourceUrl`, `validatedBy`, `validatedAt` sont
 *    masquées par défaut (activables via `show*: true` ou le column
 *    selector).
 *
 * ⚠️ **Colonnes forcées masquées par portée** :
 *    - `organization` + `selectable` → `status` **toujours masqué**
 *      (tous `validated`).
 *    - `organization` + `selectable` → `validatedBy` **toujours masqué**
 *      (info plateforme).
 *    - `selectable` → `sourceReference` + `sourceUrl` **masqués par
 *      défaut** (le user onboarding n'a pas besoin de la source
 *      réglementaire, il choisit juste un plan).
 */
export interface AccountPlanColumnConfig {
  /**
   * Afficher la colonne « Pays » (logo + nom localisé + code monospace,
   * ou badge « Supranational » si `countryCode === null`).
   *
   * Défaut : `true`.
   */
  showCountry?: boolean;

  /**
   * Afficher la colonne « Statut » (badge `draft` / `validated` /
   * `retired` avec palette ambre / emerald / gris).
   *
   * ⚠️ **Forcé masqué** en portée `organization` et `selectable`
   *    (tous les plans sont `validated` — pas informatif).
   *
   * Défaut : `true` en `platform`, forcé `false` ailleurs.
   */
  showStatus?: boolean;

  /**
   * Afficher la colonne « Référence source » (texte tronqué, tooltip
   * pour la valeur complète).
   *
   * Défaut : `false` (activé via column selector ou explicitement).
   */
  showSourceReference?: boolean;

  /**
   * Afficher la colonne « URL source » (lien externe avec icône
   * `ArrowUpRight01Icon`).
   *
   * Défaut : `false`.
   */
  showSourceUrl?: boolean;

  /**
   * Afficher la colonne « Validé par » (avatar + nom, avec lien vers
   * la fiche user plateforme).
   *
   * ⚠️ **Forcé masqué** hors portée `platform` (info audit).
   *
   * Défaut : `false`.
   */
  showValidatedBy?: boolean;

  /**
   * Afficher la colonne « Validé le » (date de validation).
   *
   * ⚠️ **Forcé masqué** hors portée `platform`.
   *
   * Défaut : `false`.
   */
  showValidatedAt?: boolean;

  /**
   * Afficher la colonne « Créé le » (date de création, format
   * datetime localisé).
   *
   * Défaut : `true`.
   */
  showCreatedAt?: boolean;

  /**
   * Afficher la colonne « Actions » (menu contextuel).
   *
   * Masquée automatiquement si aucun callback pertinent n'est fourni
   * pour la portée courante.
   *
   * Défaut : `true`.
   */
  showActions?: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// PROPS DE LA TABLE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du composant `<AccountPlansTable>`.
 *
 * **Prop-driven** — la table ne fait AUCUN fetch. Le consumer (page)
 * charge les données via le hook adapté à la portée :
 *
 * | Portée | Hook |
 * |---|---|
 * | `platform` | `useAccountPlans(query)` |
 * | `organization` | `useAvailableAccountPlans(query)` |
 * | `selectable` | `useSelectableAccountPlans(countryCode)` (infinite query) |
 *
 * Puis passe `data` + `query` + `nextCursor` + `onQueryChange` à la
 * table. La table gère uniquement :
 *   - la recherche debouncée (350ms) ;
 *   - les facettes (statut en platform uniquement, pas de filtre
 *     pays — la recherche textuelle couvre déjà la majeure partie des
 *     cas) ;
 *   - la pagination curseur (historique keyset) ;
 *   - le column selector (TanStack natif) ;
 *   - l'état vide (recherche vs liste initiale).
 *
 * ⚠️ **`scope` requis** — conditionne :
 *    - les colonnes visibles (status/validatedBy/validatedAt masquées
 *      hors platform) ;
 *    - les facettes disponibles (status en platform seulement) ;
 *    - les actions contextuelles (accès aux comptes en platform ;
 *      édition/validation/suppression en platform + draft ; sélection
 *      en org/selectable) ;
 *    - l'affichage de `selectedPlanId`.
 *
 * ⚠️ **`data` + `nextCursor`** — le parent passe :
 *    - `hook.data?.items ?? []` (query simple) ;
 *    - OU `hook.data?.pages.flatMap(p => p.items) ?? []` (infinite
 *      query, cas `selectable`) ;
 *    - et `nextCursor = lastPage?.nextCursor ?? null`.
 *
 *    La table ne sait pas d'où viennent les données — elle reçoit
 *    toujours un tableau plat + un curseur de continuation.
 *
 * ⚠️ **`selectedPlanId` — optionnel** — ignoré en portée `platform`.
 *    En portée `organization`, le parent lit la valeur depuis
 *    `useOrganizationAccountPlan().data?.accountPlan?.id`. En portée
 *    `selectable`, le parent lit depuis son state local.
 *
 * ⚠️ **`countryCode` (dans `query`)** — **requis** en portée
 *    `selectable`, **interdit** en portée `organization`, optionnel
 *    en portée `platform`. La page consommatrice est responsable de
 *    maintenir la valeur correcte dans `query`.
 *
 * ⚠️ **Pas de mode multi-sélection** — la sélection d'un plan est
 *    UNIQUE (une org a UN plan). Les scopes `organization` et
 *    `selectable` mettent en évidence UNE seule ligne.
 */
export interface AccountPlansTableProps {
  /** Portée de la vue — `platform` | `organization` | `selectable`. */
  scope: AccountPlanScope;

  /** Lignes de la page courante, déjà chargées par le parent. */
  data: AccountPlanRow[];

  /** Filtres et curseur actuellement utilisés pour charger `data`. */
  query: AccountPlansTableQuery;

  /**
   * Curseur opaque de la page suivante retourné par l'API.
   * `null` = dernière page.
   */
  nextCursor: string | null;

  /** Affiche l'état de chargement à la place des lignes. */
  isLoading?: boolean;

  /**
   * Callback obligatoire — relaie la nouvelle query au parent qui
   * déclenche le refetch via le hook. La table réinitialise son
   * historique de curseurs quand `filterKey` change.
   */
  onQueryChange: (query: AccountPlansTableQuery) => void;

  /** Actions du menu contextuel. */
  actions?: AccountPlanRowActions;

  /** Configuration d'inclusion/exclusion des colonnes. */
  columnConfig?: AccountPlanColumnConfig;

  /**
   * Colonnes masquées initialement (activables via column selector).
   *
   * ⚠️ En portée `organization` et `selectable`, les colonnes
   *    `status`, `validatedBy`, `validatedAt` sont masquées
   *    indépendamment de cette prop.
   */
  hiddenColumns?: AccountPlanColumnId[];

  /**
   * UUID du plan actuellement sélectionné.
   *
   * **Portée `organization`** — la ligne courante est mise en évidence
   * (fond `primary/5`, bordure gauche `primary`). Le parent lit
   * `useOrganizationAccountPlan().data?.accountPlan?.id`.
   *
   * **Portée `selectable`** — même comportement visuel, alimenté par
   * le state local du formulaire onboarding.
   *
   * **Portée `platform`** — ignoré.
   */
  selectedPlanId?: string | null;

  /**
   * Ouvre le formulaire de création (`?create`).
   *
   * ⚠️ **Platform uniquement.** En `organization` et `selectable`,
   *    les plans ne se créent pas — on sélectionne un plan existant.
   *    La table masque le bouton "Créer" hors portée `platform`.
   */

  /** Callback facultatif exécuté au clic sur une ligne. */
  onRowClick?: (plan: AccountPlanRow) => void;

  /** Classe CSS additionnelle appliquée au wrapper. */
  className?: string;

  /**
   * Titre personnalisé de l'état sans résultat.
   * Surchargé par la clé `emptySearchTitle` quand `query.q` est défini.
   */
  emptyTitle?: string;

  /**
   * Description personnalisée de l'état sans résultat.
   * Surchargée par `emptySearchDescription` quand `query.q` est défini.
   */
  emptyDescription?: string;

  /** Nombre de lignes du squelette pendant le chargement (défaut 8). */
  skeletonRows?: number;
}

// ════════════════════════════════════════════════════════════════════════════
// PRÉDICATS DE TYPE (narrowing pour facettes et URL params)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Prédicat — vérifie qu'une valeur est un `AccountPlanStatus` valide.
 *
 * Utilisé par `table.tsx` pour narrow les valeurs de facette (émises
 * en `string | undefined` par `<FacetedFilter>`) et par les pages pour
 * parser les `searchParams` URL.
 *
 * @example
 *   ```ts
 *   const status = sp.get('status') ?? undefined;
 *   if (isAccountPlanStatus(status)) query.status = status;
 *   ```
 */
export function isAccountPlanStatus(value: string | undefined | null): value is AccountPlanStatus {
  return value === 'draft' || value === 'validated' || value === 'retired';
}

/**
 * Prédicat — vérifie qu'une valeur est un `AccountPlanScope` valide.
 *
 * Utile pour parser le segment d'URL ou un prop dynamique.
 */
export function isAccountPlanScope(value: unknown): value is AccountPlanScope {
  return value === 'platform' || value === 'organization' || value === 'selectable';
}

/**
 * Prédicat — vérifie qu'un plan est au statut `draft` (donc modifiable).
 *
 * Utilisé dans `columns.tsx` et `details.tsx` pour décider quelles
 * actions afficher. Évite la duplication de `plan.status === 'draft'`
 * dans plusieurs composants.
 *
 * @example
 *   ```ts
 *   if (isDraftAccountPlan(plan)) {
 *     actions.push({ label: t('actions.validate'), onClick: onValidate });
 *   }
 *   ```
 */
export function isDraftAccountPlan(plan: AccountPlanRow): boolean {
  return plan.status === 'draft';
}

/**
 * Formate l'identité d'un plan (`code@version`) pour l'affichage.
 *
 * Utilisé de manière cohérente dans :
 *   - la colonne `identity` de la table ;
 *   - l'en-tête de la fiche détail ;
 *   - le `<Select>` du formulaire d'édition ;
 *   - les messages de confirmation (delete, validate).
 *
 * @example
 *   ```ts
 *   getAccountPlanIdentity({ code: 'ohada', version: '2017' })
 *   // → "ohada@2017"
 *   ```
 */
export function getAccountPlanIdentity(plan: AccountPlanRow): string {
  return `${plan.code}@${plan.version}`;
}

// ════════════════════════════════════════════════════════════════════════════
// EXPORT DTO INFÉRÉS (pour les pages consommatrices)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Query plateforme complète (plateforme uniquement).
 *
 * Type intermédiaire utile pour les pages qui passent directement la
 * query de la table au hook `useAccountPlans`.
 */
export type AccountPlansPlatformQuery = PlatformAccountPlansControllerListQuery;

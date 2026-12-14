/**
 * Façade HTTP unique de la feature Tax côté navigateur.
 *
 * Cette façade expose les routes effectivement déclarées par les contrôleurs
 * Tax NestJS. Elle ne contient ni règle fiscale, ni validation métier locale,
 * ni calcul de résultat : le backend reste la source de vérité.
 *
 * Couverture des routes :
 * - catalogue des types d'obligations : lectures tenant et CRUD plateforme;
 * - catalogue des régimes : lectures tenant et opérations plateforme;
 * - affectations de régime : historique et déclaration dans le tenant actif;
 * - jeux de règles : CRUD plateforme et transitions de validation/publication;
 * - règles et scénarios de test : CRUD plateforme en brouillon et exécution
 *   ponctuelle des scénarios enregistrés;
 * - obligations : lectures tenant et vues plateforme filtrables;
 * - calculs et pièces justificatives : lectures tenant et création de calcul.
 *
 * Portée et sécurité :
 * - les routes organisationnelles ne prennent jamais `organizationId` dans
 *   leur chemin ou leur query; l'API déduit le tenant de la session;
 * - `organizationId` est accepté uniquement dans les filtres de la vue
 *   plateforme des obligations, conformément au contrat backend;
 * - les mutations passent par le client HTTP partagé, qui transmet le cookie
 *   de session et ajoute une clé `Idempotency-Key` si elle n'est pas fournie;
 * - tous les identifiants placés dans un chemin sont encodés comme segments;
 * - les paramètres de pagination et les filtres sont envoyés tels quels au
 *   sérialiseur partagé, lequel omet `null` et `undefined`.
 *
 * Dépendances :
 * - `@/lib/api/client` pour l'authentification, les timeouts, l'idempotence
 *   et la normalisation des erreurs HTTP;
 * - `@workspace/contracts` pour les types de requête et de réponse OpenAPI.
 *
 * Ressources DB : aucune connexion directe depuis le navigateur.
 * API : `/v1/tax/*` et `/v1/platform/tax/*`.
 *
 * @module features/tax/api
 */
import { http } from '@/lib/api/client';

import type {
  ObligationsControllerFindByIdResponse,
  ObligationsControllerListQuery,
  ObligationsControllerListResponse,
  ObligationTypesControllerFindByIdResponse,
  ObligationTypesControllerListQuery,
  ObligationTypesControllerListResponse,
  PlatformObligationTypesControllerCreateBody,
  PlatformObligationTypesControllerCreateResponse,
  PlatformObligationTypesControllerFindByIdResponse,
  PlatformObligationTypesControllerListQuery,
  PlatformObligationTypesControllerListResponse,
  PlatformObligationTypesControllerUpdateBody,
  PlatformObligationTypesControllerUpdateResponse,
  PlatformOrganizationObligationsControllerFindByIdQuery,
  PlatformOrganizationObligationsControllerFindByIdResponse,
  PlatformOrganizationObligationsControllerListQuery,
  PlatformOrganizationObligationsControllerListResponse,
  PlatformRegimesControllerCreateBody,
  PlatformRegimesControllerCreateResponse,
  PlatformRegimesControllerFindByIdResponse,
  PlatformRegimesControllerListQuery,
  PlatformRegimesControllerListResponse,
  PlatformRegimesControllerUpdateBody,
  PlatformRegimesControllerUpdateResponse,
  PlatformRulesControllerCreateBody,
  PlatformRulesControllerCreateResponse,
  PlatformRulesControllerFindByIdResponse,
  PlatformRulesControllerListQuery,
  PlatformRulesControllerListResponse,
  PlatformRulesControllerUpdateBody,
  PlatformRulesControllerUpdateResponse,
  PlatformRuleSetsControllerCreateBody,
  PlatformRuleSetsControllerCreateResponse,
  PlatformRuleSetsControllerFindByIdResponse,
  PlatformRuleSetsControllerListQuery,
  PlatformRuleSetsControllerListResponse,
  PlatformRuleSetsControllerPublishResponse,
  PlatformRuleSetsControllerRetireResponse,
  PlatformRuleSetsControllerReturnToDraftResponse,
  PlatformRuleSetsControllerSubmitForValidationResponse,
  PlatformRuleSetsControllerUpdateBody,
  PlatformRuleSetsControllerUpdateResponse,
  PlatformRuleTestCasesControllerCreateBody,
  PlatformRuleTestCasesControllerCreateResponse,
  PlatformRuleTestCasesControllerFindByIdResponse,
  PlatformRuleTestCasesControllerListQuery,
  PlatformRuleTestCasesControllerListResponse,
  PlatformRuleTestCasesControllerPreviewBody,
  PlatformRuleTestCasesControllerPreviewResponse,
  PlatformRuleTestCasesControllerRunTestResponse,
  PlatformRuleTestCasesControllerUpdateBody,
  PlatformRuleTestCasesControllerUpdateResponse,
  RegimeAssignmentsControllerCreateBody,
  RegimeAssignmentsControllerCreateResponse,
  RegimeAssignmentsControllerFindByIdResponse,
  RegimeAssignmentsControllerListQuery,
  RegimeAssignmentsControllerListResponse,
  RegimesControllerFindByIdResponse,
  RegimesControllerListOptionsQuery,
  RegimesControllerListOptionsResponse,
  RegimesControllerListQuery,
  RegimesControllerListResponse,
  TaxCalculationEntriesControllerFindByIdResponse,
  TaxCalculationEntriesControllerListQuery,
  TaxCalculationEntriesControllerListResponse,
  TaxCalculationsControllerCalculateBody,
  TaxCalculationsControllerCalculateResponse,
  TaxCalculationsControllerFindByIdResponse,
  TaxCalculationsControllerListQuery,
  TaxCalculationsControllerListResponse,
} from '@workspace/contracts';

/**
 * Chemins des contrôleurs publics Tax.
 *
 * Les fonctions qui reçoivent un identifiant utilisent `encodeURIComponent`.
 * Les routes d'organisation restent sans segment `organizationId` : leur
 * portée est celle de la session active.
 */
export const TAX_BACKEND = {
  obligationTypes: {
    platform: {
      collection: '/v1/platform/tax/obligation-types',
      byId: (id: string) => `/v1/platform/tax/obligation-types/${encodeURIComponent(id)}`,
    },
    organization: {
      collection: '/v1/tax/obligation-types',
      byId: (id: string) => `/v1/tax/obligation-types/${encodeURIComponent(id)}`,
    },
  },
  regimes: {
    platform: {
      collection: '/v1/platform/tax/regimes',
      byId: (id: string) => `/v1/platform/tax/regimes/${encodeURIComponent(id)}`,
    },
    organization: {
      collection: '/v1/tax/regimes',
      byId: (id: string) => `/v1/tax/regimes/${encodeURIComponent(id)}`,
      options: '/v1/tax/regimes/options',
    },
  },
  regimeAssignments: {
    collection: '/v1/tax/regime-assignments',
    byId: (id: string) => `/v1/tax/regime-assignments/${encodeURIComponent(id)}`,
  },
  ruleSets: {
    collection: '/v1/platform/tax/rule-sets',
    byId: (id: string) => `/v1/platform/tax/rule-sets/${encodeURIComponent(id)}`,
    submitForValidation: (id: string) =>
      `/v1/platform/tax/rule-sets/${encodeURIComponent(id)}/submit-for-validation`,
    returnToDraft: (id: string) =>
      `/v1/platform/tax/rule-sets/${encodeURIComponent(id)}/return-to-draft`,
    publish: (id: string) => `/v1/platform/tax/rule-sets/${encodeURIComponent(id)}/publish`,
    retire: (id: string) => `/v1/platform/tax/rule-sets/${encodeURIComponent(id)}/retire`,
  },
  rules: {
    collection: '/v1/platform/tax/rules',
    byId: (id: string) => `/v1/platform/tax/rules/${encodeURIComponent(id)}`,
  },
  ruleTestCases: {
    collection: '/v1/platform/tax/rule-test-cases',
    byId: (id: string) => `/v1/platform/tax/rule-test-cases/${encodeURIComponent(id)}`,
    preview: '/v1/platform/tax/rule-test-cases/preview',
    runTest: (id: string) => `/v1/platform/tax/rule-test-cases/${encodeURIComponent(id)}/run`,
  },
  obligations: {
    organization: {
      collection: '/v1/tax/organization-obligations',
      byId: (id: string) => `/v1/tax/organization-obligations/${encodeURIComponent(id)}`,
    },
    platform: {
      collection: '/v1/platform/tax/organization-obligations',
      byId: (id: string) => `/v1/platform/tax/organization-obligations/${encodeURIComponent(id)}`,
    },
  },
  calculations: {
    collection: '/v1/tax/calculations',
    byId: (id: string) => `/v1/tax/calculations/${encodeURIComponent(id)}`,
  },
  calculationEntries: {
    collection: (calculationId: string) =>
      `/v1/tax/calculations/${encodeURIComponent(calculationId)}/entries`,
    byId: (calculationId: string, accountingEntryId: string) =>
      `/v1/tax/calculations/${encodeURIComponent(calculationId)}/entries/${encodeURIComponent(accountingEntryId)}`,
  },
} as const;

/**
 * Options communes aux mutations HTTP Tax.
 *
 * La clé est facultative : le client partagé en crée une automatiquement.
 * Un workflow qui rejoue explicitement la même commande peut fournir une clé
 * stable et la conserver jusqu'à la fin de cette commande.
 */
export interface TaxMutationOptions {
  /** Clé stable à réutiliser seulement lors de la reprise de la même commande. */
  idempotencyKey?: string;
}

/**
 * Appels HTTP Tax groupés par ressource et par portée d'accès.
 *
 * Les méthodes correspondent uniquement aux opérations exposées par les
 * contrôleurs NestJS. Les routes en lecture seule n'ont pas de mutation
 * artificielle; les transitions de jeux de règles gardent des noms distincts
 * afin de rendre leur cycle de vie explicite au call site.
 */
export const taxApi = {
  /**
   * Référentiel global des types d'obligations.
   *
   * Les mutations sont réservées à la plateforme. Les endpoints
   * organisationnels ne retournent que les types actifs applicables au pays
   * du tenant courant.
   */
  obligationTypes: {
    /**
     * Liste les types du catalogue plateforme, actifs ou non.
     *
     * @param query Filtres du catalogue et curseur de pagination keyset.
     * @returns Une page des types globaux et son curseur éventuel.
     */
    listPlatform(
      query: PlatformObligationTypesControllerListQuery = {},
    ): Promise<PlatformObligationTypesControllerListResponse> {
      return http.get<PlatformObligationTypesControllerListResponse>(
        TAX_BACKEND.obligationTypes.platform.collection,
        {
          query: { ...query },
        },
      );
    },

    /**
     * Consulte un type du catalogue plateforme par son UUID.
     *
     * @param id UUID du type d'obligation.
     * @returns L'entrée complète du catalogue.
     */
    getPlatformById(id: string): Promise<PlatformObligationTypesControllerFindByIdResponse> {
      return http.get<PlatformObligationTypesControllerFindByIdResponse>(
        TAX_BACKEND.obligationTypes.platform.byId(id),
      );
    },

    /**
     * Crée un type dans le catalogue partagé.
     *
     * @param body Champs validés par le DTO de création backend.
     * @param options Options d'idempotence de la mutation.
     * @returns Le type créé.
     */
    create(
      body: PlatformObligationTypesControllerCreateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformObligationTypesControllerCreateResponse> {
      return http.post<PlatformObligationTypesControllerCreateResponse>(
        TAX_BACKEND.obligationTypes.platform.collection,
        body,
        options,
      );
    },

    /**
     * Modifie les métadonnées éditables d'un type de référence.
     *
     * @param id UUID du type à modifier.
     * @param body Champs partiels autorisés par le DTO de mise à jour.
     * @param options Options d'idempotence de la mutation.
     * @returns Le type après modification.
     */
    update(
      id: string,
      body: PlatformObligationTypesControllerUpdateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformObligationTypesControllerUpdateResponse> {
      return http.patch<PlatformObligationTypesControllerUpdateResponse>(
        TAX_BACKEND.obligationTypes.platform.byId(id),
        body,
        options,
      );
    },

    /**
     * Supprime un type uniquement s'il n'est référencé par aucune donnée.
     *
     * @param id UUID du type à retirer.
     * @param options Options d'idempotence de la mutation.
     * @returns Une réponse vide après suppression réussie.
     */
    delete(id: string, options: TaxMutationOptions = {}): Promise<void> {
      return http.delete<void>(TAX_BACKEND.obligationTypes.platform.byId(id), options);
    },

    /**
     * Liste les types actifs applicables au tenant de la session.
     *
     * Aucun `organizationId` n'est envoyé : le backend détermine le pays
     * et la portée organisationnelle à partir du contexte authentifié.
     *
     * @param query Recherche textuelle et pagination keyset.
     * @returns Une page des types applicables à l'organisation active.
     */
    listForOrganization(
      query: ObligationTypesControllerListQuery = {},
    ): Promise<ObligationTypesControllerListResponse> {
      return http.get<ObligationTypesControllerListResponse>(
        TAX_BACKEND.obligationTypes.organization.collection,
        {
          query: { ...query },
        },
      );
    },

    /**
     * Consulte un type actif applicable à l'organisation de la session.
     *
     * @param id UUID du type demandé.
     * @returns Le type lorsqu'il est actif et applicable au tenant.
     */
    getForOrganizationById(id: string): Promise<ObligationTypesControllerFindByIdResponse> {
      return http.get<ObligationTypesControllerFindByIdResponse>(
        TAX_BACKEND.obligationTypes.organization.byId(id),
      );
    },
  },

  /**
   * Catalogue des régimes fiscaux, en lecture tenant et administration
   * plateforme.
   */
  regimes: {
    /**
     * Charge les régimes actifs disponibles avant la création d'une
     * organisation, sans contexte de tenant.
     *
     * @param query Pays et type d'administration obligatoires.
     * @returns Régimes compatibles avec le pays et, le cas échéant, le type.
     */
    listOptions(
      query: RegimesControllerListOptionsQuery,
    ): Promise<RegimesControllerListOptionsResponse> {
      return http.get<RegimesControllerListOptionsResponse>(
        TAX_BACKEND.regimes.organization.options,
        { query: { ...query } },
      );
    },

    /**
     * Recherche les régimes plateforme, y compris les références inactives.
     *
     * @param query Filtres pays, globalité, activation, texte et pagination.
     * @returns Une page du catalogue complet.
     */
    listPlatform(
      query: PlatformRegimesControllerListQuery = {},
    ): Promise<PlatformRegimesControllerListResponse> {
      return http.get<PlatformRegimesControllerListResponse>(
        TAX_BACKEND.regimes.platform.collection,
        {
          query: { ...query },
        },
      );
    },

    /**
     * Consulte un régime par UUID dans la vue plateforme.
     *
     * @param id UUID du régime.
     * @returns Les métadonnées complètes de la référence.
     */
    getPlatformById(id: string): Promise<PlatformRegimesControllerFindByIdResponse> {
      return http.get<PlatformRegimesControllerFindByIdResponse>(
        TAX_BACKEND.regimes.platform.byId(id),
      );
    },

    /**
     * Crée un régime global ou national dans le catalogue partagé.
     *
     * @param body Code, libellé et portée du régime.
     * @param options Options d'idempotence de la mutation.
     * @returns Le régime créé.
     */
    create(
      body: PlatformRegimesControllerCreateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRegimesControllerCreateResponse> {
      return http.post<PlatformRegimesControllerCreateResponse>(
        TAX_BACKEND.regimes.platform.collection,
        body,
        options,
      );
    },

    /**
     * Modifie les seules métadonnées mutables d'un régime.
     *
     * @param id UUID du régime à modifier.
     * @param body Libellé, description et/ou état d'activation.
     * @param options Options d'idempotence de la mutation.
     * @returns Le régime modifié.
     */
    update(
      id: string,
      body: PlatformRegimesControllerUpdateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRegimesControllerUpdateResponse> {
      return http.patch<PlatformRegimesControllerUpdateResponse>(
        TAX_BACKEND.regimes.platform.byId(id),
        body,
        options,
      );
    },

    /**
     * Recherche les régimes applicables au tenant de la session.
     *
     * Le client ne fournit pas de pays ni d'identifiant d'organisation;
     * le serveur filtre les régimes actifs selon la portée du tenant.
     *
     * @param query Texte et paramètres de pagination.
     * @returns Une page des régimes que l'organisation peut déclarer.
     */
    listForOrganization(
      query: RegimesControllerListQuery = {},
    ): Promise<RegimesControllerListResponse> {
      return http.get<RegimesControllerListResponse>(TAX_BACKEND.regimes.organization.collection, {
        query: { ...query },
      });
    },

    /**
     * Consulte un régime lorsqu'il est visible par le tenant courant.
     *
     * @param id UUID du régime.
     * @returns La référence active applicable à l'organisation.
     */
    getForOrganizationById(id: string): Promise<RegimesControllerFindByIdResponse> {
      return http.get<RegimesControllerFindByIdResponse>(TAX_BACKEND.regimes.organization.byId(id));
    },
  },

  /**
   * Historique des affectations déclarées par l'organisation active.
   *
   * Les affectations ne sont pas modifiables ni supprimables par cette API;
   * une correction est une nouvelle période non chevauchante.
   */
  regimeAssignments: {
    /**
     * Liste l'historique des régimes déclarés par le tenant actif.
     *
     * @param query Filtre de date effective, texte et pagination.
     * @returns Une page d'affectations et son curseur éventuel.
     */
    list(
      query: RegimeAssignmentsControllerListQuery = {},
    ): Promise<RegimeAssignmentsControllerListResponse> {
      return http.get<RegimeAssignmentsControllerListResponse>(
        TAX_BACKEND.regimeAssignments.collection,
        {
          query: { ...query },
        },
      );
    },

    /**
     * Consulte une affectation appartenant au tenant de la session.
     *
     * @param id UUID de l'affectation.
     * @returns L'affectation et le résumé du régime associé.
     */
    getById(id: string): Promise<RegimeAssignmentsControllerFindByIdResponse> {
      return http.get<RegimeAssignmentsControllerFindByIdResponse>(
        TAX_BACKEND.regimeAssignments.byId(id),
      );
    },

    /**
     * Déclare une nouvelle période d'affectation sans réécrire l'historique.
     *
     * @param body UUID du régime et période semi-ouverte déclarée.
     * @param options Options d'idempotence de la déclaration.
     * @returns L'affectation créée dans l'organisation active.
     */
    create(
      body: RegimeAssignmentsControllerCreateBody,
      options: TaxMutationOptions = {},
    ): Promise<RegimeAssignmentsControllerCreateResponse> {
      return http.post<RegimeAssignmentsControllerCreateResponse>(
        TAX_BACKEND.regimeAssignments.collection,
        body,
        options,
      );
    },
  },

  /**
   * Jeux de règles versionnés administrés par la plateforme.
   *
   * Les changements d'état restent des commandes dédiées : aucun champ de
   * statut ou de validation n'est accepté dans les bodies génériques.
   */
  ruleSets: {
    /**
     * Recherche les versions, brouillons compris, avec filtres plateforme.
     *
     * @param query Filtres de code, pays, statut, démonstration et texte.
     * @returns Une page de versions avec son curseur de continuation.
     */
    list(
      query: PlatformRuleSetsControllerListQuery = {},
    ): Promise<PlatformRuleSetsControllerListResponse> {
      return http.get<PlatformRuleSetsControllerListResponse>(TAX_BACKEND.ruleSets.collection, {
        query: { ...query },
      });
    },

    /**
     * Consulte un jeu, quel que soit son statut ou son caractère historique.
     *
     * @param id UUID du jeu versionné.
     * @returns Toutes les métadonnées de la version.
     */
    getById(id: string): Promise<PlatformRuleSetsControllerFindByIdResponse> {
      return http.get<PlatformRuleSetsControllerFindByIdResponse>(TAX_BACKEND.ruleSets.byId(id));
    },

    /**
     * Crée un nouveau brouillon; l'auteur et le statut sont déterminés serveur.
     *
     * @param body Identité, portée et sources déclarées de la version.
     * @param options Options d'idempotence de la création.
     * @returns Le brouillon créé.
     */
    create(
      body: PlatformRuleSetsControllerCreateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleSetsControllerCreateResponse> {
      return http.post<PlatformRuleSetsControllerCreateResponse>(
        TAX_BACKEND.ruleSets.collection,
        body,
        options,
      );
    },

    /**
     * Modifie les métadonnées d'un brouillon.
     *
     * @param id UUID du brouillon.
     * @param body Champs descriptifs modifiables.
     * @param options Options d'idempotence de la mutation.
     * @returns Le brouillon après modification.
     */
    update(
      id: string,
      body: PlatformRuleSetsControllerUpdateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleSetsControllerUpdateResponse> {
      return http.patch<PlatformRuleSetsControllerUpdateResponse>(
        TAX_BACKEND.ruleSets.byId(id),
        body,
        options,
      );
    },

    /**
     * Supprime un brouillon vide qui n'est pas encore référencé.
     *
     * @param id UUID du brouillon.
     * @param options Options d'idempotence de la suppression.
     * @returns Une réponse vide après suppression réussie.
     */
    delete(id: string, options: TaxMutationOptions = {}): Promise<void> {
      return http.delete<void>(TAX_BACKEND.ruleSets.byId(id), options);
    },

    /**
     * Soumet le brouillon au contrôle indépendant.
     *
     * @param id UUID du jeu au statut brouillon.
     * @param options Options d'idempotence de la transition.
     * @returns Le jeu après transition vers `in_validation`.
     */
    submitForValidation(
      id: string,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleSetsControllerSubmitForValidationResponse> {
      return http.post<PlatformRuleSetsControllerSubmitForValidationResponse>(
        TAX_BACKEND.ruleSets.submitForValidation(id),
        undefined,
        options,
      );
    },

    /**
     * Renvoie une soumission en brouillon afin d'autoriser ses corrections.
     *
     * @param id UUID du jeu en validation.
     * @param options Options d'idempotence de la transition.
     * @returns Le jeu après retour au statut `draft`.
     */
    returnToDraft(
      id: string,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleSetsControllerReturnToDraftResponse> {
      return http.post<PlatformRuleSetsControllerReturnToDraftResponse>(
        TAX_BACKEND.ruleSets.returnToDraft(id),
        undefined,
        options,
      );
    },

    /**
     * Exécute les scénarios persistés et publie si tous les contrôles réussissent.
     *
     * @param id UUID du jeu soumis à la validation.
     * @param options Options d'idempotence du workflow de publication.
     * @returns Le jeu publié et la synthèse de validation des scénarios.
     */
    publish(
      id: string,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleSetsControllerPublishResponse> {
      return http.post<PlatformRuleSetsControllerPublishResponse>(
        TAX_BACKEND.ruleSets.publish(id),
        undefined,
        options,
      );
    },

    /**
     * Retire une version publiée sans effacer son historique.
     *
     * @param id UUID du jeu validé.
     * @param options Options d'idempotence de la transition.
     * @returns Le jeu après transition vers `retired`.
     */
    retire(
      id: string,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleSetsControllerRetireResponse> {
      return http.post<PlatformRuleSetsControllerRetireResponse>(
        TAX_BACKEND.ruleSets.retire(id),
        undefined,
        options,
      );
    },
  },

  /** Règles déclaratives détenues par les jeux plateforme. */
  rules: {
    /**
     * Liste les règles avec pagination et filtres de jeu/type.
     *
     * @param query Filtres facultatifs du catalogue.
     * @returns Une page des règles correspondantes.
     */
    list(
      query: PlatformRulesControllerListQuery = {},
    ): Promise<PlatformRulesControllerListResponse> {
      return http.get<PlatformRulesControllerListResponse>(TAX_BACKEND.rules.collection, {
        query: { ...query },
      });
    },

    /**
     * Consulte une règle par UUID.
     *
     * @param id UUID de la règle.
     * @returns La définition et la référence d'obligation associée.
     */
    getById(id: string): Promise<PlatformRulesControllerFindByIdResponse> {
      return http.get<PlatformRulesControllerFindByIdResponse>(TAX_BACKEND.rules.byId(id));
    },

    /**
     * Ajoute une règle à un jeu encore éditable.
     *
     * @param body Jeu parent, type d'obligation et expressions déclaratives.
     * @param options Options d'idempotence de la création.
     * @returns La règle persistée.
     */
    create(
      body: PlatformRulesControllerCreateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRulesControllerCreateResponse> {
      return http.post<PlatformRulesControllerCreateResponse>(
        TAX_BACKEND.rules.collection,
        body,
        options,
      );
    },

    /**
     * Modifie les expressions d'une règle dans un brouillon.
     *
     * @param id UUID de la règle.
     * @param body Applicabilité, formule et/ou échéance à remplacer.
     * @param options Options d'idempotence de la mutation.
     * @returns La règle mise à jour.
     */
    update(
      id: string,
      body: PlatformRulesControllerUpdateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRulesControllerUpdateResponse> {
      return http.patch<PlatformRulesControllerUpdateResponse>(
        TAX_BACKEND.rules.byId(id),
        body,
        options,
      );
    },

    /**
     * Supprime une règle selon les contraintes du jeu parent.
     *
     * @param id UUID de la règle.
     * @param options Options d'idempotence de la suppression.
     * @returns Une réponse vide après suppression réussie.
     */
    delete(id: string, options: TaxMutationOptions = {}): Promise<void> {
      return http.delete<void>(TAX_BACKEND.rules.byId(id), options);
    },
  },

  /** Scénarios de validation persistés pour les règles plateforme. */
  ruleTestCases: {
    /**
     * Recherche les scénarios par jeu, règle et nom.
     *
     * @param query Filtres et pagination keyset.
     * @returns Une page de scénarios de test.
     */
    list(
      query: PlatformRuleTestCasesControllerListQuery = {},
    ): Promise<PlatformRuleTestCasesControllerListResponse> {
      return http.get<PlatformRuleTestCasesControllerListResponse>(
        TAX_BACKEND.ruleTestCases.collection,
        {
          query: { ...query },
        },
      );
    },

    /**
     * Consulte un scénario par UUID, même pour une version historique.
     *
     * @param id UUID du scénario.
     * @returns Le scénario, ses entrées et son résultat attendu.
     */
    getById(id: string): Promise<PlatformRuleTestCasesControllerFindByIdResponse> {
      return http.get<PlatformRuleTestCasesControllerFindByIdResponse>(
        TAX_BACKEND.ruleTestCases.byId(id),
      );
    },

    /**
     * Exécute un scénario sauvegardé sans modifier la règle ni le jeu parent.
     *
     * @param id UUID du scénario à envoyer au moteur fiscal.
     * @param options Options d'idempotence de l'appel de calcul.
     * @returns Montants attendu/calculé, résultat exact et explication moteur.
     */
    runTest(
      id: string,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleTestCasesControllerRunTestResponse> {
      return http.post<PlatformRuleTestCasesControllerRunTestResponse>(
        TAX_BACKEND.ruleTestCases.runTest(id),
        undefined,
        options,
      );
    },

    /**
     * Calcule les attendus d'un brouillon sans accepter de formule cliente.
     *
     * @param body Identifiant de règle et entrées numériques.
     * @returns Sorties et étapes retournées par le moteur fiscal.
     */
    preview(
      body: PlatformRuleTestCasesControllerPreviewBody,
    ): Promise<PlatformRuleTestCasesControllerPreviewResponse> {
      return http.post<PlatformRuleTestCasesControllerPreviewResponse>(
        TAX_BACKEND.ruleTestCases.preview,
        body,
      );
    },

    /**
     * Crée un scénario dans un jeu encore éditable.
     *
     * @param body Règle, nom, entrées JSON et résultat décimal attendu.
     * @param options Options d'idempotence de la création.
     * @returns Le scénario créé.
     */
    create(
      body: PlatformRuleTestCasesControllerCreateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleTestCasesControllerCreateResponse> {
      return http.post<PlatformRuleTestCasesControllerCreateResponse>(
        TAX_BACKEND.ruleTestCases.collection,
        body,
        options,
      );
    },

    /**
     * Modifie un scénario tant que son jeu parent est éditable.
     *
     * @param id UUID du scénario.
     * @param body Champs partiels du scénario.
     * @param options Options d'idempotence de la mutation.
     * @returns Le scénario après modification.
     */
    update(
      id: string,
      body: PlatformRuleTestCasesControllerUpdateBody,
      options: TaxMutationOptions = {},
    ): Promise<PlatformRuleTestCasesControllerUpdateResponse> {
      return http.patch<PlatformRuleTestCasesControllerUpdateResponse>(
        TAX_BACKEND.ruleTestCases.byId(id),
        body,
        options,
      );
    },

    /**
     * Supprime un scénario si sa version parent reste éditable.
     *
     * @param id UUID du scénario.
     * @param options Options d'idempotence de la suppression.
     * @returns Une réponse vide après suppression réussie.
     */
    delete(id: string, options: TaxMutationOptions = {}): Promise<void> {
      return http.delete<void>(TAX_BACKEND.ruleTestCases.byId(id), options);
    },
  },

  /**
   * Obligations générées par le processus métier Tax.
   *
   * Cette API est en lecture seule : leur génération et leurs transitions
   * métier appartiennent aux workflows backend et aux déclarations.
   */
  obligations: {
    /** Lectures dans le tenant établi par la session courante. */
    organization: {
      /**
       * Liste les obligations du tenant avec leurs échéances et statuts.
       *
       * @param query Filtres d'état, échéance, retard et période.
       * @returns Une page des obligations de l'organisation active.
       */
      list(query: ObligationsControllerListQuery = {}): Promise<ObligationsControllerListResponse> {
        return http.get<ObligationsControllerListResponse>(
          TAX_BACKEND.obligations.organization.collection,
          { query: { ...query } },
        );
      },

      /**
       * Consulte une obligation du tenant de la session.
       *
       * @param id UUID de l'obligation.
       * @returns L'obligation et sa référence éventuelle de déclaration.
       */
      getById(id: string): Promise<ObligationsControllerFindByIdResponse> {
        return http.get<ObligationsControllerFindByIdResponse>(
          TAX_BACKEND.obligations.organization.byId(id),
        );
      },
    },

    /** Lectures d'administration plateforme, éventuellement filtrées par tenant. */
    platform: {
      /**
       * Liste les obligations visibles par la plateforme.
       *
       * @param query Filtres métier et `organizationId` facultatif en query.
       * @returns Une page de projections globales d'obligations.
       */
      list(
        query: PlatformOrganizationObligationsControllerListQuery = {},
      ): Promise<PlatformOrganizationObligationsControllerListResponse> {
        return http.get<PlatformOrganizationObligationsControllerListResponse>(
          TAX_BACKEND.obligations.platform.collection,
          { query: { ...query } },
        );
      },

      /**
       * Consulte une obligation dans la vue plateforme.
       *
       * L'identifiant de portée éventuel est passé en query, jamais dans le
       * chemin. Son omission laisse l'API appliquer sa vue globale.
       *
       * @param id UUID de l'obligation.
       * @param query Filtre de portée par organisation, facultatif.
       * @returns La projection d'administration de l'obligation.
       */
      getById(
        id: string,
        query: PlatformOrganizationObligationsControllerFindByIdQuery = {},
      ): Promise<PlatformOrganizationObligationsControllerFindByIdResponse> {
        return http.get<PlatformOrganizationObligationsControllerFindByIdResponse>(
          TAX_BACKEND.obligations.platform.byId(id),
          {
            query: { ...query },
          },
        );
      },
    },
  },

  /** Calculs fiscaux append-only exécutés dans le tenant de la session. */
  calculations: {
    /**
     * Liste les instantanés fiscaux de l'organisation active.
     *
     * @param query Filtres d'obligation et pagination keyset.
     * @returns Une page de calculs immuables.
     */
    list(
      query: TaxCalculationsControllerListQuery = {},
    ): Promise<TaxCalculationsControllerListResponse> {
      return http.get<TaxCalculationsControllerListResponse>(TAX_BACKEND.calculations.collection, {
        query: { ...query },
      });
    },

    /**
     * Consulte un calcul avec ses métadonnées persistées.
     *
     * @param id UUID du calcul.
     * @returns L'instantané immuable du tenant courant.
     */
    getById(id: string): Promise<TaxCalculationsControllerFindByIdResponse> {
      return http.get<TaxCalculationsControllerFindByIdResponse>(TAX_BACKEND.calculations.byId(id));
    },

    /**
     * Déclenche un calcul avec la règle canonique et les sources serveur.
     *
     * @param body Obligation, valeurs numériques, preuves et remplacement
     *   éventuel; la formule et la règle ne sont jamais fournies par le client.
     * @param options Options d'idempotence du workflow de calcul.
     * @returns Le nouvel instantané et ses drapeaux déterminés en base.
     */
    calculate(
      body: TaxCalculationsControllerCalculateBody,
      options: TaxMutationOptions = {},
    ): Promise<TaxCalculationsControllerCalculateResponse> {
      return http.post<TaxCalculationsControllerCalculateResponse>(
        TAX_BACKEND.calculations.collection,
        body,
        options,
      );
    },
  },

  /**
   * Preuves comptables immuables liées à un calcul fiscal.
   */
  calculationEntries: {
    /**
     * Liste les écritures justificatives d'un calcul.
     *
     * @param calculationId UUID du calcul parent.
     * @param query Limite et curseur UUID de pagination.
     * @returns Une page de références comptables et de montants conservés.
     */
    list(
      calculationId: string,
      query: TaxCalculationEntriesControllerListQuery = {},
    ): Promise<TaxCalculationEntriesControllerListResponse> {
      return http.get<TaxCalculationEntriesControllerListResponse>(
        TAX_BACKEND.calculationEntries.collection(calculationId),
        { query: { ...query } },
      );
    },

    /**
     * Consulte une preuve comptable d'un calcul précis.
     *
     * @param calculationId UUID du calcul parent.
     * @param accountingEntryId UUID de l'écriture justificative.
     * @returns La référence append-only et le montant utilisé au calcul.
     */
    getById(
      calculationId: string,
      accountingEntryId: string,
    ): Promise<TaxCalculationEntriesControllerFindByIdResponse> {
      return http.get<TaxCalculationEntriesControllerFindByIdResponse>(
        TAX_BACKEND.calculationEntries.byId(calculationId, accountingEntryId),
      );
    },
  },
} as const;

/** Type public de la façade d'appels HTTP Tax. */
export type TaxApi = typeof taxApi;

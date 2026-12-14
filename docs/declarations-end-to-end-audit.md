# État du web principal et de la console admin — audit GUC

Date : 1 décembre 2026  
Périmètre : application web principale, console admin/plateforme, API NestJS et règles PostgreSQL/RLS. Le parcours Déclarations sert d’étude détaillée, car c’est le module montré comme exemple.

## Résumé

Le dépôt contient des fondations réutilisables (authentification, rôles/permissions, organisations, accès, comptabilité, marketplace, référence, client API et RLS), mais plusieurs modules métier ne sont pas reliés de bout en bout. Un balayage du code source trouve **125 fichiers** sous `apps/web/features` avec des stubs `notImplemented`, et **63 fichiers** de `apps/api/src/features` qui lèvent explicitement `Not implemented`. Ce décompte repère les stubs explicites; il ne prétend pas mesurer chaque défaut fonctionnel.

Le schéma PostgreSQL des déclarations est déjà avancé : tables, contraintes métier, transitions de statut, journal append-only, alertes de correction et activation RLS existent. En revanche, le parcours applicatif n’est pas relié de bout en bout. L’API declarations n’est pas enregistrée, ses contrôleurs ne transmettent pas le contexte tenant, ses DTO/repositories/use-cases restent des squelettes, et le portail organisation utilise encore des données de démonstration ou des pages d’attente.

La console admin reconnaît les ressources declarations dans son catalogue, mais leur mode est `planned`; la page générique affiche un message d’attente et n’appelle aucun endpoint métier. Il n’existe donc pas encore de parcours admin spécialisé pour examiner une déclaration.

## Où se trouve chaque partie

### API

Racine : `apps/api/src/features/declarations/`

- `declaration-cases/` : dossier principal de déclaration (`declaration_cases`). Contient controller, service, repository, DTO et deux specs.
- `declaration-events/` : historique des transitions et échanges (`declaration_events`). Contient controller, service, repository, DTO et deux specs. La table est append-only dans la base.
- `declaration-review-flags/` : alertes demandant un nouvel examen (`declaration_review_flags`). Contient controller, service, repository, DTO et deux specs.
- `use-cases/` : `prepare-declaration`, `submit-declaration`, `approve-declaration`, `amend-declaration`, `request-review`, `resolve-review-flag`, `record-confirmation`; chacun a un fichier spec.
- `declarations.module.ts` : devrait assembler providers et controllers, mais ses listes sont vides.
- `declarations.permissions.ts` : catalogue local des permissions; il ne correspond pas encore au seed (voir ci-dessous).
- `.help` : contient actuellement un exemple de gestion d’erreur `RouteExecutor`, sans rapport direct avec declarations.

### Portail principal (par organisation)

Racine des pages : `apps/web/app/[locale]/(app)/o/[organizationId]/declarations/`.

- La page de liste des dossiers utilise `DemoDeclarationsPage` seulement en mode mock; hors mode mock, elle affiche un texte indiquant que les données réelles seront chargées ultérieurement.
- Les pages de création et plusieurs pages de détail sont des placeholders.
- Les dossiers `apps/web/features/declarations/` contiennent des stubs pour les appels API, types, hooks, formulaires, colonnes et les sept flows. Il existe aussi un jeu de données et des composants de démonstration.
- La page racine du module fournit des liens, mais certains libellés sont génériques et plusieurs liens ne correspondent pas encore à des écrans métier finis.

### Console admin/plateforme

- `apps/web/features/organizations/organizations/scoped-resource-catalog.ts` connaît les trois ressources declarations, mais les déclare en `routeMode: 'planned'`.
- `apps/web/app/[locale]/(app)/admin/organizations/[id]/[section]/[group]/[resource]/page.tsx` les envoie vers une page générique d’attente.
- Cette page ne lit aucun endpoint métier. Elle n’offre donc ni liste exploitable, ni historique, ni action de revue/approbation.
- La route admin est une consultation inter-organisation : elle doit avoir une autorisation plateforme dédiée côté serveur. Elle ne doit pas réutiliser le contexte d’un membre d’organisation ni désactiver la RLS de manière générale.

### État plus large du web et de l’admin

- Le web est une seule application Next.js avec les routes organisationnelles et admin sous `apps/web/app/[locale]/(app)/`; ce ne sont pas deux paquets web séparés.
- L’arborescence compte de nombreuses routes admin, mais plusieurs ressources organisationnelles sont encore `planned` dans le catalogue et affichent une page générique au lieu d’un écran relié aux données.
- Les dossiers `apps/web/features/<module>/` et `apps/api/src/features/<module>/` donnent un bon découpage et des modèles à suivre, mais la présence d’un fichier ne garantit pas que la fonction est implémentée. Les stubs explicites sont particulièrement présents dans `app-platform`, `tax`, `invoicing`, `treasury`, `payroll`, `payments`, `documents`, `integrations`, `ledger`, `support`, `compliance`, `notifications` et `declarations`.
- Les modèles les plus utiles pour le câblage sont le contexte d’accès de `auth`/`access`, les transactions tenant des repositories SQL, les modules NestJS complets comme `organizations`, et les composants/API génériques du web.
- Un audit précis module par module doit vérifier les routes, services, DTO, requêtes API, hooks, pages, menus, traductions, permissions seedées et protections RLS. Le nombre de fichiers n’est pas une mesure de fonctionnalité.

## Contrat métier déjà présent dans la base

Source principale : `database/migrations/0007_tax_declarations.sql` et `database/migrations/0016_declarations_advanced.sql`.

- `declaration_cases` stocke référence, obligation, calcul, statut, préparation, revue, transmission, confirmation externe et liens vers les amendements.
- Les contraintes imposent les traces attendues : auteur/date de préparation, séparation préparateur/réviseur si une seconde revue est requise, clé d’idempotence de transmission, preuve externe avant le statut accepté, motif pour un rejet.
- `declaration_events` trace les changements et échanges. La base refuse sa modification ou sa suppression.
- `declaration_review_flags` signale qu’une écriture comptable validée utilisée par une déclaration transmise a été corrigée ou annulée. La migration crée ces alertes depuis un trigger SQL.
- La migration `0011_row_level_security.sql` active la RLS sur les tables tenant, dont declarations. `TenantContextRunner` pose `app.user_id` et `app.organization_ids` transactionnellement.
- Les repositories métier doivent passer par `SqlRepository` avec un vrai `TenantContext`; un contexte vide ou inventé ne suffit pas.

La base porte donc une partie centrale de la logique métier. Le backend doit respecter ses contraintes et orchestrer les transitions au lieu de modifier librement le champ `status`.

## Permissions et rôles

Le seed `database/seeds/reference/001_reference_data.sql` définit quatre permissions organisationnelles :

- `declarations.read` : consulter les dossiers;
- `declarations.prepare` : préparer;
- `declarations.approve` : approuver;
- `declarations.submit` : demander la transmission.

Les rôles seedés distinguent déjà les responsabilités : `accountant` et `preparer` ont `read` et `prepare`; `approver` a `read` et `approve`; `org_admin` a les permissions organisationnelles sauf `submit`; `org_owner` reçoit toutes les permissions. Les migrations/tests montrent également que l’approbateur doit être distinct du préparateur si la seconde revue est activée.

Écart à corriger : `declarations.permissions.ts` expose `declarations.write`, qui n’est pas la permission du seed. Les commentaires des contrôleurs mentionnent `declarations.prepare`, mais il faut aussi appliquer les permissions distinctes `approve` et `submit` aux actions concernées.

## Manques confirmés

### API

1. Enregistrer `DeclarationsModule` dans `AppModule` (l’import et l’entrée de module sont commentés dans `apps/api/src/app.module.ts`).
2. Déclarer les trois contrôleurs, repositories et services dans le module NestJS.
3. Extraire le contexte réel posé par `SessionGuard` et `OrganizationGuard`; ne plus appeler les services avec `{ } as never`.
4. Aligner les routes sur le contrat organisationnel (`/v1/organizations/:organizationId/...`) et appliquer les décorateurs de permissions du projet.
5. Remplir les types Row/DTO à partir des migrations, ajouter filtres et pagination curseur réelle.
6. Implémenter les opérations de lecture et les écritures autorisées. Garder l’historique append-only et réaliser les transitions métier dans les use-cases, avec transaction, audit et idempotence.
7. Implémenter les sept use-cases; ils lèvent aujourd’hui `Not implemented`.
8. Remplacer les tests `it.todo` par des tests de contrat, d’autorisation, de transition, de rollback et de RLS.

### Portail organisation

1. Relier listes, détails et formulaire de préparation aux endpoints par `lib/api/client.ts` / `server.ts` selon le composant.
2. Ajouter les hooks TanStack Query et invalider les bonnes clés après mutations.
3. Présenter l’historique, les alertes ouvertes et les états de statut à partir des réponses réelles.
4. Brancher les boutons sur les use-cases dédiés, avec visibilité UX selon permission; le serveur demeure l’autorité.
5. Compléter les traductions, états chargement/vide/erreur/refus et confirmations des actions sensibles.

### Console plateforme/admin

1. Remplacer `routeMode: 'planned'` pour les ressources réellement prises en charge.
2. Ajouter un endpoint de consultation plateforme à accès contrôlé pour afficher une organisation, les dossiers concernés et leur historique. Ne pas utiliser un endpoint organisationnel avec un faux membership.
3. Définir l’action admin autorisée. Proposition sûre : consultation support en lecture seule; les actions de préparation, approbation et transmission restent dans le contexte de l’organisation, sauf mandat métier explicite permettant à un agent plateforme d’agir.
4. Ajouter une vue admin localisée, avec motif d’accès/audit si le modèle plateforme l’exige.

## Découpage recommandé

1. **Contrat métier/API** : aligner permissions, routes, types SQL et contexte RLS; câbler le module et les lectures.
2. **Parcours organisation** : préparation, revue, amendement, soumission/confirmation et alertes en s’appuyant sur les use-cases et les états SQL.
3. **Console admin** : consultation inter-organisation séparée et contrôlée; ajouter des actions uniquement après validation de leur mandat.
4. **Vérification** : tests ciblés API/RLS puis parcours web authentifié avec API et base configurées.

## Décisions ou accès réellement nécessaires

Le code existant permet de commencer l’alignement et le parcours organisationnel sans nouvel accès externe. Pour terminer le comportement réel de transmission, il faudra savoir si l’intégration à l’autorité fiscale reste manuelle ou si un fournisseur/API existe déjà, et disposer de ses spécifications/configurations hors secrets commités. Pour l’admin, il faut confirmer si ses agents peuvent seulement consulter ou également préparer/approuver/transmettre au nom d’une organisation. Les identifiants d’environnement (base/Supabase, API externe) sont nécessaires pour un essai de bout en bout, pas pour écrire le code.

## Ce qui peut commencer immédiatement

Le dépôt contient déjà les éléments nécessaires pour compléter une tranche Déclarations en contexte d’organisation : schéma SQL, statuts et contraintes, permissions seedées, rôles, guards, `CurrentContext`, `TenantContextRunner`, client HTTP, routes et écrans portail à connecter. Aucun nouvel outil métier n’est nécessaire pour construire cette partie en code.

La console admin peut être reliée en consultation plateforme, avec une permission et un chemin de lecture séparés, sans donner à ses agents les permissions `prepare`, `approve` ou `submit` d’un membre d’organisation.

## Informations nécessaires pour les parties dépendantes du métier/environnement

- **Admin métier** : confirmer si un administrateur plateforme peut seulement consulter les déclarations d’une organisation, ou aussi effectuer une revue au nom de cette organisation. La proposition par défaut est lecture seule.
- **Transmission fiscale** : pour la transmission automatique, il faut l’API/contrat de l’autorité ou du fournisseur, son mode d’authentification et un environnement de test. Sans ces éléments, on peut terminer le flux de préparation et le suivi manuel, mais pas prétendre intégrer une transmission réelle.
- **Exécution de bout en bout** : une configuration locale valide pour base/API et un compte de test avec les permissions pertinentes permettent de vérifier le parcours authentifié. Ces secrets ne doivent pas être ajoutés au dépôt.
- **Ordre des autres modules** : après Déclarations, le système complet doit être avancé par tranches; les dizaines de stubs détectés ne forment pas un seul petit changement.

## Proposition

Traiter d’abord `declarations` comme une tranche verticale complète : API et RLS, portail d’organisation connecté, puis consultation plateforme en lecture seule. Garder les permissions de rôle déjà définies dans les seeds et ne pas inventer de privilège d’admin métier. Étendre ensuite le même modèle aux autres modules, en suivant leur schéma et leurs permissions propres.

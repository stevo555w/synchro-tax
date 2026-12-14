# Intégrations : périmètre et contrat à implémenter

> **État actuel : non activé.** Les contrôleurs CRUD de ce dossier ne sont pas déclarés dans
> `IntegrationsModule`. Les pages web correspondantes sont des espaces réservés; elles ne lisent
> ni n’écrivent de données. Ne pas présenter les squelettes de contrôleurs, dépôts ou formulaires
> comme des endpoints utilisables.

Ce document est la référence pour activer ultérieurement les API d’intégration. Le schéma source
est dans `infrastructure/supabase/migrations/20261019000008_payments_links.sql`,
`20261019000015_integration_routing.sql`, `20261019000021_rls_supabase_hardening.sql`,
`20261019000023_integration_addons.sql` et
`20261108000025_integration_secrets_vault.sql`.

## 1. Portée des données

| Table                          | Portée déterminée par le schéma                | Relation / règles importantes                                                                                                                              |
| ------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `integration_providers`        | Plateforme                                     | Catalogue global. Les fournisseurs peuvent référencer des plans et des connexions.                                                                         |
| `integration_capability_types` | Référentiel global                             | `code` est la clé primaire des capacités connues du système.                                                                                               |
| `integration_connections`      | Plateforme                                     | La migration 0023 supprime `organization_id`; `provider_id` rattache la connexion à un fournisseur. `secret_reference` est uniquement une référence Vault. |
| `integration_plans`            | Plateforme                                     | `provider_id` obligatoire; code unique par fournisseur.                                                                                                    |
| `integration_capabilities`     | Plateforme                                     | `connection_id` obligatoire; `capability_code` référence le type global; unicité par connexion et type.                                                    |
| `integration_health`           | Plateforme, calculée                           | Clé primaire `capability_id`; état du disjoncteur, pas une ressource éditable.                                                                             |
| `integration_exchanges`        | Journal plateforme append-only                 | `connection_id` obligatoire; le trigger refuse mise à jour et suppression.                                                                                 |
| `integration_inbound_events`   | Journal plateforme avec résultat de traitement | `connection_id` obligatoire; l’événement ne se supprime pas et seul son résultat peut évoluer.                                                             |
| `integration_routes`           | Mixte, colonne `route_scope`                   | `platform`, `country` ou `organization`; les colonnes `country_code` et `organization_id` déterminent le scope et sont mutuellement exclusives.            |
| `integration_subscriptions`    | Organisation                                   | `organization_id` obligatoire; une souscription vivante par organisation et fournisseur.                                                                   |

Il n’existe pas de portée organisationnelle pour les connexions, capacités, plans, états de santé,
échanges ou événements entrants. Une page organisation ne doit donc pas les traiter comme des
ressources appartenant au tenant. `integration_exchanges` et `integration_inbound_events` ne
contiennent pas d’`organization_id`; leur accès doit rester administré plateforme tant qu’un
modèle de propriété tenant n’existe pas en base.

### Point de blocage RLS avant activation

La migration 0021 a créé des politiques tenant sur `integration_connections` et `integration_routes`.
La migration 0023 retire `integration_connections.organization_id` avec `CASCADE`, ce qui invalide
ses anciennes politiques sans en créer de nouvelles. Elle crée également pour `integration_plans`
une politique de lecture des seuls plans actifs, sans politique d’écriture plateforme. Enfin, la
politique `write_own` des routes ne couvre que les routes `organization`; les scopes `platform` et
`country` ont besoin d’une politique d’administration explicite. Ajouter une migration RLS dédiée et
des tests rôle/portée avant tout accès API; ne pas compenser avec une autorisation frontend.

## 2. Navigation web prévue

| Ressource                           | Route                                                                       |
| ----------------------------------- | --------------------------------------------------------------------------- |
| Fournisseurs                        | `/admin/integrations/providers`                                             |
| Types de capacité                   | `/admin/integrations/capability-types`                                      |
| Connexions globales                 | `/admin/integrations/connections`                                           |
| Capacités globales                  | `/admin/integrations/capabilities`                                          |
| Routes plateforme/pays              | `/admin/integrations/routes`                                                |
| Plans                               | `/admin/integrations/plans`                                                 |
| Santé, échanges, événements         | `/admin/integrations/health`, `/exchanges`, `/inbound-events`               |
| Connexions d’un fournisseur         | `/admin/integrations/providers/{providerId}/connections`                    |
| Détail et enfants d’une connexion   | `/admin/integrations/providers/{providerId}/connections/{connectionId}/...` |
| Capacités d’une connexion           | `.../connections/{connectionId}/capabilities`                               |
| Santé d’une capacité                | `.../capabilities/{capabilityId}/health`                                    |
| Échanges d’une connexion            | `.../connections/{connectionId}/exchanges`                                  |
| Événements entrants d’une connexion | `.../connections/{connectionId}/inbound-events`                             |
| Plans d’un fournisseur              | `/admin/integrations/providers/{providerId}/plans`                          |
| Routes organisationnelles           | `/o/{organizationId}/integrations/routes`                                   |
| Abonnements d’une organisation      | `/o/{organizationId}/integrations/subscriptions`                            |

Les routes de détail et les ressources enfants gardent les identifiants de tous leurs parents.
Ne pas ajouter les ressources de plateforme au menu organisationnel. Les index transverses du menu
administrateur servent à la découverte; les fiches parentes fournissent les liens contextualisés.

## 3. Contrat API à implémenter (non enregistré actuellement)

Les routes ci-dessous sont une proposition canonique pour l’implémentation future. Les chemins
existants dans les contrôleurs squelettes ne sont pas tous alignés sur les portées et ne doivent pas
être activés tels quels. Ajouter des DTO, décorateurs OpenAPI et tests avant tout enregistrement
dans `IntegrationsModule`.

### Plateforme

Préfixe recommandé : `/v1/platform/integrations`.

| Méthodes / route                                                                                    | Table(s)                       | Permission future              |
| --------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------ |
| `GET /providers`, `GET /providers/{providerId}`                                                     | `integration_providers`        | `platform.manage_integrations` |
| `POST /providers`, `PATCH /providers/{providerId}`, `DELETE /providers/{providerId}`                | `integration_providers`        | `platform.manage_integrations` |
| `GET /capability-types`, `GET /capability-types/{code}`                                             | `integration_capability_types` | `platform.manage_integrations` |
| `POST /capability-types`, `PATCH /capability-types/{code}`, `DELETE /capability-types/{code}`       | `integration_capability_types` | `platform.manage_integrations` |
| `GET /connections`, `GET /connections/{connectionId}`                                               | `integration_connections`      | `platform.manage_integrations` |
| `GET /providers/{providerId}/connections`, `GET .../{connectionId}`                                 | `integration_connections`      | `platform.manage_integrations` |
| `POST /providers/{providerId}/connections`, `PATCH .../{connectionId}`, `DELETE .../{connectionId}` | `integration_connections`      | `platform.manage_integrations` |
| `GET /plans` (filtrable par fournisseur)                                                            | `integration_plans`            | `platform.manage_integrations` |
| `GET /providers/{providerId}/plans`, `GET .../{planId}`                                             | `integration_plans`            | `platform.manage_integrations` |
| `POST /providers/{providerId}/plans`, `PATCH .../{planId}`, `DELETE .../{planId}`                   | `integration_plans`            | `platform.manage_integrations` |
| `GET /capabilities` (filtrable par connexion)                                                       | `integration_capabilities`     | `platform.manage_integrations` |
| `GET /providers/{providerId}/connections/{connectionId}/capabilities` et `GET .../{capabilityId}`   | `integration_capabilities`     | `platform.manage_integrations` |
| `POST .../capabilities`, `PATCH .../{capabilityId}`, `DELETE .../{capabilityId}`                    | `integration_capabilities`     | `platform.manage_integrations` |
| `GET .../capabilities/{capabilityId}/health`                                                        | `integration_health`           | `platform.manage_integrations` |
| `GET /routes`, `GET /routes/{routeId}`                                                              | `integration_routes`           | `platform.manage_integrations` |
| `POST /routes`, `PATCH /routes/{routeId}`, `DELETE /routes/{routeId}`                               | `integration_routes`           | `platform.manage_integrations` |
| `GET /health` (filtrable par capacité/connexion)                                                    | `integration_health`           | `platform.manage_integrations` |
| `GET /exchanges` (filtrable par connexion)                                                          | `integration_exchanges`        | `platform.manage_integrations` |
| `GET /inbound-events` (filtrable par connexion)                                                     | `integration_inbound_events`   | `platform.manage_integrations` |
| `GET /connections/{connectionId}/exchanges`                                                         | `integration_exchanges`        | `platform.manage_integrations` |
| `GET /connections/{connectionId}/inbound-events`                                                    | `integration_inbound_events`   | `platform.manage_integrations` |

Échanges et événements sont des lectures de journal. Aucun endpoint CRUD générique ne doit les
modifier ni les supprimer. Une action de retraitement d’événement, si elle est décidée, doit être
une commande explicite, auditée et limitée au résultat de traitement autorisé par le trigger.

### Organisation

Préfixe recommandé : `/v1/organizations/{organizationId}/integrations`.

| Méthodes / route                                                      | Table(s)                    | Permission future     |
| --------------------------------------------------------------------- | --------------------------- | --------------------- |
| `GET /routes`, `GET /routes/{routeId}`                                | `integration_routes`        | `integrations.manage` |
| `POST /routes`, `PATCH /routes/{routeId}`, `DELETE /routes/{routeId}` | `integration_routes`        | `integrations.manage` |
| `GET /subscriptions`, `GET /subscriptions/{subscriptionId}`           | `integration_subscriptions` | `integrations.manage` |
| `POST /subscriptions`, `PATCH /subscriptions/{subscriptionId}`        | `integration_subscriptions` | `integrations.manage` |
| `POST /subscriptions/{subscriptionId}/cancel`                         | `integration_subscriptions` | `integrations.manage` |

Chaque query et mutation organisationnelle prend l’identifiant d’organisation du chemin et le
contexte authentifié, jamais du body seul. Vérifier l’appartenance effective et renvoyer `404` pour
une ressource d’un autre tenant. L’API ne doit permettre que les mutations des lignes `route_scope =
'organization'`; les portées `platform` et `country` sont administrées plateforme.

### Permissions à réconcilier avant activation

Le seed contient `platform.manage_integrations` et `integrations.manage`. Les contrôleurs de ce
dossier utilisent actuellement le catalogue local `integrations.read` / `integrations.write`, et
leurs commentaires décrivent des chemins organisationnels pour des ressources devenues globales.
Ces contrats sont divergents. Avant activation, aligner les décorateurs, le catalogue de permissions,
les seeds et les contrôles RLS sur les permissions seedées; ne pas créer de permission ad hoc.

## 4. DTO, sécurité et comportements attendus

- Utiliser `limit` et `cursor` pour toute liste; valeur par défaut 50, maximum 200. Retourner les
  métadonnées de pagination et ne jamais matérialiser toute une table de journal.
- Exiger `Idempotency-Key` sur les créations non idempotentes, notamment abonnements et connexions.
- Valider en DTO les contraintes de la base : URL HTTPS, enums, bornes numériques, codes, relations,
  dates et cohérence `route_scope`. La base reste l’autorité finale.
- Traduire les violations attendues (`23505`, `23503`, `23514`, `42501`) en réponses problem+json
  RFC 9457, sans exposer de message SQL ni de secret.
- Ne jamais retourner le secret, le contenu déchiffré du Vault, ou une valeur permettant de le
  reconstruire. Les DTO exposent au plus un indicateur de présence et la référence opaque si le
  produit l’autorise.
- Auditer les changements plateforme, changements de configuration, créations/annulations
  d’abonnement et commandes de retraitement.
- Pour les journaux, limiter les champs de payload exposés, appliquer la politique de rétention et
  masquer les données personnelles ou secrets.
- Ne pas considérer les contrôles de sidebar ou de page comme des frontières de sécurité.

## 5. Séquence d’activation et tests requis

1. Réconcilier les permissions et la politique RLS des tables plateforme après la migration 0023.
2. Corriger les chemins et signatures des contrôleurs pour leur portée réelle; ajouter les
   contrôleurs/services/dépôts des plans et abonnements.
3. Implémenter les DTO/contrats OpenAPI et vérifier les références parentes avant chaque mutation.
4. Ajouter les contrôleurs à `IntegrationsModule` seulement une fois ces prérequis réalisés.
5. Ajouter des tests d’accès plateforme refusé, accès org autorisé/refusé, isolation entre tenants,
   clés étrangères, contraintes de scope, pagination, idempotence, journal append-only et absence de
   fuite de secrets.
6. Générer les contrats OpenAPI, vérifier leur diff et lancer les tests unitaires et d’intégration.

Les pages web actuelles affichent un état explicite « API non activée » et ne font aucun appel à ces
routes. Les modules `features/integrations/api/index.ts` et `features/integrations/hooks/index.ts`
documentent les façades et hooks à créer après l’activation du contrat; ils ne doivent pas simuler
un succès.

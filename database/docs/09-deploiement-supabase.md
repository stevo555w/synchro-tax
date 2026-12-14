# Déploiement sur Supabase

## Points d'attention

| Sujet                       | Ce que fait le schéma                                                                                                                                    | Ce qu'il faut faire                                                                                                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Extensions                  | `btree_gist` et `pg_trgm` installées dans le schéma `extensions`, `search_path` posé en tête de chaque migration                                         | Rien si les extensions sont déjà présentes                                                                                                                                |
| API REST publique           | La migration 0021 active la RLS sur toutes les tables du schéma `public`, retire tout droit à `anon` et `authenticated` et n'ouvre que le rôle `guc_app` | **Désactiver aussi l'API de données du projet** si seule l'API NestJS est utilisée                                                                                        |
| Rôle de l'API               | `guc_app` sans connexion                                                                                                                                 | `CREATE ROLE guc_api LOGIN PASSWORD '...' IN ROLE guc_app;` puis connecter l'API avec ce rôle, jamais avec `postgres`                                                     |
| Contexte de requête         | `set_config('app.user_id', ..., true)` et `app.organization_ids` dans une transaction                                                                    | Compatible avec le pooler en mode transaction. Une transaction par requête.                                                                                               |
| Authentification            | Table `users` propre, colonnes `identity_provider` et `identity_subject`                                                                                 | Décision D-017 : Supabase Auth ou authentification locale                                                                                                                 |
| Pièces                      | `documents.storage_key` opaque                                                                                                                           | Bucket privé Supabase Storage, URL signées de courte durée, analyse antivirale avant `scan_status = 'clean'`                                                              |
| Tâches planifiées           | Rien d'imposé                                                                                                                                            | `pg_cron` pour la purge des sessions, codes et clés d'idempotence expirés, ou un worker                                                                                   |
| Migrations                  | Dossier source `database/migrations`                                                                                                                     | `scripts/export_supabase.sh` les copie vers `infrastructure/supabase/migrations` avec horodatage ; la configuration CLI est dans ce même projet `infrastructure/supabase` |
| Droits du rôle propriétaire | Les migrations créent des rôles et des extensions                                                                                                        | Utiliser le rôle `postgres` du projet                                                                                                                                     |

## Ordre

1. `supabase init` puis `supabase link`.
2. `database/scripts/export_supabase.sh`.
3. `supabase db push --linked --include-all`.
4. Charger `database/seeds/reference/*.sql`.
5. Créer le rôle de connexion de l'API et désactiver l'API de données.

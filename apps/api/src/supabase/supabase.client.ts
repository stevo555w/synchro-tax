/**
 * Rôle : Tokens d'injection et type du client Supabase côté serveur.
 * Ce fichier ne contient AUCUNE logique : uniquement des constantes
 * typées et stables, importables partout sans risque de cycle.
 *
 * Dépend de : rien
 *
 * À respecter :
 *   - Un seul token pour le client `service_role`.
 *   - Ne jamais exposer ce token hors du module Supabase.
 *   - Le token est un `Symbol` pour éviter les collisions de chaînes.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Token d'injection du client Supabase serveur (`service_role`).
 *
 * ⚠️ Ce client bypass RLS. Il ne doit être injecté que dans :
 *   - `StorageService` (buckets `guc-documents` privé et
 *     `guc-organization-assets` public)
 *   - les workers de purge (`expiry-purger`)
 *
 * Il ne doit JAMAIS être injecté dans un service de feature métier.
 *
 * @example
 * constructor(
 *   @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
 * ) {}
 */
export const SUPABASE_CLIENT = Symbol('SUPABASE_CLIENT');

/**
 * Alias de type pour le client Supabase serveur.
 * Utilisé dans les signatures pour éviter de répéter l'import du SDK.
 */
export type GucSupabaseClient = SupabaseClient;

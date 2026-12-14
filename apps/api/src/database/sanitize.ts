/**
 * Rôle : Assainit une chaîne (message ou stack) avant tout log ou
 * exposition. Retire les credentials PostgreSQL et les hostnames
 * d'infrastructure pour éviter une fuite dans les logs applicatifs
 * ou un APM tiers.
 *
 * **Fichier feuille** — n'importe RIEN. C'est ce qui casse le cycle
 * `pool.ts ↔ tenant-context.ts` introduit quand `sanitizeDbMessage`
 * vivait dans `tenant-context.ts`.
 *
 * À respecter :
 *   - Pur, idempotent, sans effet de bord — utilisable partout.
 *   - Ne remplace pas la décision de NE PAS exposer le message : il
 *     ne sert qu'à rédiger ce qui reste (logs, dev mode).
 *
 * @example
 * ```ts
 * sanitizeDbMessage(
 *   'connect ECONNREFUSED postgres://guc_api:s3cr3t@db.abc.supabase.co:6543/postgres',
 * );
 * // → 'connect ECONNREFUSED postgres://***@db.***.supabase.co:6543/postgres'
 * ```
 */
export function sanitizeDbMessage(raw: string): string {
  return raw
    .replace(/postgres(ql)?:\/\/[^@\s]+@/gi, 'postgres://***@')
    .replace(/db\.[a-z0-9-]+\.supabase\.co/gi, 'db.***.supabase.co')
    .replace(/password=[^\s&]+/gi, 'password=***');
}

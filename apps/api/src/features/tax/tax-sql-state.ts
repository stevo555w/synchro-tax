/**
 * Rôle : utilitaire interne des services Tax pour reconnaître un SQLSTATE
 * PostgreSQL sans laisser fuiter le message brut du pilote.
 *
 * Dépend de la forme d'erreur standard du pilote `pg`; n'exécute aucune
 * requête et ne transforme pas les erreurs. Chaque service traduit ensuite
 * les codes pertinents selon les règles de sa ressource.
 *
 * Ressources DB concernées indirectement : référentiels et règles Tax.
 */
export function hasTaxSqlState(error: unknown, sqlState: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === sqlState
  );
}

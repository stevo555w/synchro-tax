import type { ParseStatementImportDto } from '../statement-import.dto';

/**
 * Entrée d'orchestration de l'import d'un relevé bancaire.
 *
 * Le contrôleur compose cette entrée à partir du DTO validé et des
 * métadonnées de requête. Le tenant et l'acteur restent dans `ctx`, plutôt que
 * d'être acceptés dans le corps du relevé.
 */
export interface ImportStatementInput {
  /**
   * Contenu et compte validés par `ParseStatementImportSchema`.
   *
   * Le fichier base64 est transmis au parseur externe mais n'est pas persisté.
   */
  request: ParseStatementImportDto;

  /**
   * Identifiant de traçabilité fourni par le contexte de requête et transmis
   * au service externe.
   */
  correlationId: string;

  /**
   * Clé stable de l'opération, transmise au parseur externe.
   *
   * La requête HTTP complète est également protégée par
   * `IdempotencyInterceptor`.
   */
  idempotencyKey: string;
}

/**
 * Rôle : contrat, token et erreur normalisée pour le service transversal
 * de gestion des secrets stockés dans Supabase Vault.
 *
 * Le contrat est volontairement indépendant du domaine appelant. Les
 * intégrations, les facteurs MFA et toute autre feature qui conserve une
 * colonne `secret_reference` utilisent la même API et le même format opaque
 * `vault://<uuid>`.
 *
 * Dépend de : aucune dépendance runtime.
 *
 * Ressources DB touchées : AUCUNE directement.
 */

/**
 * Token NestJS du service partagé de secrets.
 */
export const SECRET_RESOLVER = Symbol('SECRET_RESOLVER');

/**
 * Contrat partagé pour enregistrer, résoudre et supprimer un secret Vault.
 *
 * Les valeurs en clair ne doivent être journalisées, mises en cache ou
 * exposées dans une réponse API par aucun appelant.
 */
export interface SecretResolver {
  /**
   * Enregistre une valeur en clair dans Supabase Vault.
   *
   * @param plaintext Secret à protéger; ne jamais le journaliser.
   * @param name Nom opérationnel non secret destiné au dashboard Vault.
   * @param description Description opérationnelle sans donnée personnelle.
   * @returns Référence opaque `vault://<uuid>`.
   */
  store(plaintext: string, name: string, description: string): Promise<string>;

  /**
   * Résout une référence Vault et retourne le secret en clair en mémoire.
   *
   * @param reference Référence opaque `vault://<uuid>`.
   * @returns Valeur du secret; ne doit jamais être journalisée.
   * @throws SecretResolutionError si la référence est invalide, absente
   *         ou si Supabase Vault est indisponible.
   */
  resolve(reference: string): Promise<string>;

  /**
   * Supprime un secret Vault après révocation de sa référence métier.
   *
   * @param reference Référence opaque `vault://<uuid>`.
   * @throws SecretResolutionError si la référence est invalide ou si la
   *         suppression ne peut pas être effectuée.
   */
  delete(reference: string): Promise<void>;
}

/**
 * Erreur normalisée sans référence complète ni valeur secrète.
 *
 * Le `code` permet aux appels métier de distinguer les défauts de
 * configuration des indisponibilités sans propager les détails SQL.
 */
export class SecretResolutionError extends Error {
  constructor(
    readonly code:
      | 'secret_reference_invalid'
      | 'secret_not_found'
      | 'secret_vault_unavailable',
  ) {
    super(code);
    this.name = 'SecretResolutionError';
  }
}

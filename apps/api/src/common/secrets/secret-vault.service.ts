/**
 * Rôle : service transversal d'accès contrôlé à Supabase Vault.
 *
 * Il gère l'ensemble du cycle de vie des références persistées dans les
 * colonnes `secret_reference` :
 *   - insertion d'un secret dans le coffre et émission d'une référence
 *     opaque `vault://<uuid>` ;
 *   - résolution d'une référence au moment où le domaine en a besoin ;
 *   - suppression du secret à la révocation de son propriétaire métier.
 *
 * L'accès au schéma `vault` est exclusivement encapsulé dans les fonctions
 * SQL `SECURITY DEFINER` de la migration `0025_integration_secrets_vault`.
 * Le rôle runtime `guc_api` ne peut pas lire `vault.decrypted_secrets`
 * directement.
 *
 * Sécurité :
 *   - les requêtes applicatives sont paramétrées ;
 *   - les références acceptées sont strictement `vault://<uuid>` ;
 *   - aucun plaintext n'est journalisé, mis en cache ou inclus dans les
 *     erreurs ;
 *   - aucune erreur SQL brute ne remonte à l'appelant ;
 *   - les secrets ne sont pas conservés après la fin de l'opération.
 *
 * Dépend de :
 *   - `../database/pool.js` (`Pool`, accès aux fonctions SQL protégées)
 *   - `./secret-resolver.js` (contrat et erreurs)
 *
 * Ressources DB touchées :
 *   - `vault.decrypted_secrets`, uniquement via les wrappers SQL sécurisés.
 *
 * Migration requise : `0025_integration_secrets_vault`.
 */

import { Inject, Injectable, Logger } from '@nestjs/common';

import { Pool } from '../../database/pool.js';
import {
  SecretResolutionError,
  type SecretResolver,
} from './secret-resolver.js';

/** Préfixe versionné des références Supabase Vault stockées par les domaines. */
const VAULT_REFERENCE_PREFIX = 'vault://';

/** UUID strictement validé avant toute exécution SQL. */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Service d'accès commun à Supabase Vault.
 *
 * Le service s'appuie sur le pool `guc_api`; ce rôle n'a accès qu'aux
 * wrappers SQL de portée étroite, jamais aux vues/tables du schéma `vault`.
 */
@Injectable()
export class SecretVaultService implements SecretResolver {
  private readonly logger = new Logger(SecretVaultService.name);

  constructor(@Inject(Pool) private readonly pool: Pick<Pool, 'query'>) {}

  /**
   * Stocke un secret et retourne une référence opaque destinée à une colonne
   * métier `secret_reference`.
   *
   * @param plaintext Valeur secrète à transmettre à Supabase Vault.
   * @param name Nom Vault non sensible, limité à 255 caractères.
   * @param description Description Vault non sensible, limitée à 1000
   *        caractères.
   * @returns Référence sous la forme `vault://<uuid>`.
   * @throws SecretResolutionError si les métadonnées sont invalides ou si
   *         le coffre ne peut pas créer le secret.
   */
  async store(
    plaintext: string,
    name: string,
    description: string,
  ): Promise<string> {
    if (
      typeof plaintext !== 'string' ||
      plaintext.length === 0 ||
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      name.length > 255 ||
      typeof description !== 'string' ||
      description.length > 1000
    ) {
      throw new SecretResolutionError('secret_reference_invalid');
    }

    try {
      const result = await this.pool.query<{ secret_id: string | null }>(
        'SELECT public.store_secret($1, $2, $3) AS secret_id',
        [plaintext, name, description],
      );
      const secretId = result.rows[0]?.secret_id;
      if (typeof secretId !== 'string' || !UUID_PATTERN.test(secretId)) {
        throw new SecretResolutionError('secret_vault_unavailable');
      }
      return `${VAULT_REFERENCE_PREFIX}${secretId}`;
    } catch (error) {
      if (error instanceof SecretResolutionError) throw error;

      this.logger.error('Supabase Vault secret creation failed');
      throw new SecretResolutionError('secret_vault_unavailable');
    }
  }

  /**
   * Résout une référence Vault opaque vers son plaintext.
   *
   * @param reference Référence opaque extraite de la colonne métier.
   * @returns Secret déchiffré par Supabase Vault.
   * @throws SecretResolutionError si la référence est invalide, absente ou
   *         si Supabase Vault/DB est indisponible.
   */
  async resolve(reference: string): Promise<string> {
    const secretId = this.parseReference(reference);
    if (!secretId) {
      throw new SecretResolutionError('secret_reference_invalid');
    }

    try {
      const result = await this.pool.query<{ secret: string | null }>(
        'SELECT public.resolve_secret($1::uuid) AS secret',
        [secretId],
      );
      const secret = result.rows[0]?.secret;
      if (typeof secret !== 'string' || secret.length === 0) {
        throw new SecretResolutionError('secret_not_found');
      }
      return secret;
    } catch (error) {
      if (error instanceof SecretResolutionError) throw error;

      this.logger.error('Supabase Vault secret lookup failed');
      throw new SecretResolutionError('secret_vault_unavailable');
    }
  }

  /**
   * Supprime le secret associé à une référence Vault.
   *
   * @param reference Référence opaque `vault://<uuid>`.
   * @throws SecretResolutionError si le format est invalide ou si la
   *         suppression Vault échoue.
   */
  async delete(reference: string): Promise<void> {
    const secretId = this.parseReference(reference);
    if (!secretId) {
      throw new SecretResolutionError('secret_reference_invalid');
    }

    try {
      await this.pool.query('SELECT public.delete_secret($1::uuid)', [
        secretId,
      ]);
    } catch {
      this.logger.error('Supabase Vault secret deletion failed');
      throw new SecretResolutionError('secret_vault_unavailable');
    }
  }

  /**
   * Valide la référence et en extrait l'UUID.
   *
   * @param reference Chaîne fournie par une colonne métier.
   * @returns UUID valide ou `null` si le format n'est pas accepté.
   */
  private parseReference(reference: string): string | null {
    if (
      typeof reference !== 'string' ||
      !reference.startsWith(VAULT_REFERENCE_PREFIX)
    ) {
      return null;
    }
    const secretId = reference.slice(VAULT_REFERENCE_PREFIX.length);
    return UUID_PATTERN.test(secretId) ? secretId : null;
  }
}

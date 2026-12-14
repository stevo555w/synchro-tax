/**
 * Rôle : Dépôt SQL de la table `document_sequences`. Seul point
 * d'accès à la table depuis l'API. Toutes les requêtes passent par
 * `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table SANS UUID, SANS `created_at`, SANS soft-delete** — la PK
 *    est composite `(organization_id, sequence_key, sequence_year)`.
 *    Le compteur est **monotone croissant** — il ne se réinitialise
 *    jamais, il ne se supprime jamais. Aucune méthode de mutation en
 *    dehors de `nextValue()`.
 *
 * ⚠️ **Deux modes d'accès** :
 *      - `nextValue(ctx, orgId, key, year)` — **mutation atomique**.
 *        `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`. Une seule
 *        instruction SQL — pas de SELECT-puis-UPDATE, donc pas de
 *        race. Deux appels concurrents ne peuvent pas obtenir le
 *        même numéro. Retourne la nouvelle valeur (`bigint` castée
 *        `::text`).
 *      - `peek(ctx, orgId, key, year)` — **lecture seule**, sans
 *        incrément. Utilisé par l'UI « prochain numéro prévu ».
 *        Retourne la valeur actuelle (`last_value`) ou `null` si
 *        aucune ligne n'existe encore.
 *
 * ⚠️ **Inline UPSERT — pas d'appel à `next_sequence_value`** — la
 *    fonction `next_sequence_value` définie en migration 0001
 *    implémente la même logique, mais le repo inline le SQL pour :
 *      1. Contrôler le cast `::text` (précision bigint préservée
 *         au-delà de 2^53)
 *      2. Permettre au spec de vérifier `ON CONFLICT DO UPDATE`
 *         (garantie de l'atomicité)
 *      3. Éviter une dépendance à la fonction (si elle est supprimée
 *         en migration ultérieure, le repo continue de fonctionner)
 *
 *    **Dette technique** : la logique est dupliquée (fonction
 *    migration 0001 vs SQL inline). Si le comportement évolue (ex.
 *    audit interne à la fonction), la version inline NE sera PAS
 *    mise à jour. Corriger en migration + version inline si
 *    nécessaire.
 *
 * ⚠️ **`last_value bigint` casté `::text`** — précision préservée
 *    au-delà de 2^53. Le driver `pg` renvoie déjà `string` pour
 *    bigint par défaut, mais le cast explicite sécurise le contrat
 *    et documente l'intention.
 *
 * ⚠️ **`peek` retourne `null` quand aucune ligne n'existe** — pas
 *    "0". `nextValue` sur une clé inexistante crée la ligne avec
 *    `last_value = 1`. Le service (`peek`) transforme `null` en
 *    `"1"` pour la réponse HTTP (prochaine allocation). Le repo
 *    reste transparent.
 *
 * ⚠️ **RLS** : `organization_id` doit correspondre à une org dont
 *    l'utilisateur est membre actif — policy
 *    `document_sequences_org_isolation` (migration 0011). Le
 *    `TenantContextRunner` pose `app.organization_ids` via
 *    `set_config`. Un appel cross-org échoue avec `42501` → **403**
 *    via le filtre.
 *
 * ⚠️ **FK `organization_id`** — si l'org n'existe pas (ne devrait
 *    jamais arriver — `OrganizationGuard` l'a déjà validée),
 *    SQLSTATE 23503 → **409**.
 *
 * ⚠️ **`sequence_key` regex DB** — si le caller passe une clé
 *    invalide (chiffres, tirets), la DB rejette (23514 → 422). Le
 *    repo ne fait PAS de pré-validation (Zod le fait en amont pour
 *    `peek` ; les use-cases passent des littéraux connus pour
 *    `nextValue`).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./document-sequences.dto.ts` (constantes partagées avec `peek`)
 *
 * Ressources DB touchées : `document_sequences`.
 *
 * Migrations d'origine :
 *   - `0001_foundations`
 *   - `0003_organizations_access` (FK)
 *   - `0011_row_level_security` (RLS)
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `document_sequences` — projection exacte des
 * 4 colonnes métier.
 *
 * ⚠️ **`lastValue` en string** — cast `::text` dans le SELECT pour
 *    préserver la précision `bigint` au-delà de 2^53.
 */
export interface DocumentSequencesRow {
  organizationId: string;
  sequenceKey: string;
  sequenceYear: number;
  lastValue: string;
}

/**
 * Résultat de `nextValue()` — uniquement la nouvelle valeur, pas la
 * row complète (le caller connaît déjà `orgId`, `key`, `year`).
 */
interface NextValueResult {
  nextValue: string;
}

/**
 * Résultat de `peek()` — uniquement la valeur actuelle (ou null via
 * `queryOne`), pas la row complète (le caller connaît déjà `orgId`,
 * `key`, `year`).
 */
interface PeekResult {
  lastValue: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `document_sequences`.
 */
@Injectable()
export class DocumentSequencesRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MUTATION — ATOMIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Alloue le prochain numéro d'une séquence (org, key, year).
   *
   * **Atomicité garantie** — `INSERT ... ON CONFLICT DO UPDATE ...
   * RETURNING` en une seule instruction. Deux appels concurrents ne
   * peuvent PAS obtenir la même valeur :
   *   - appel A : INSERT échoue (conflit), UPSERT met `last_value = 1`
   *     à `2`, RETURNING `2`
   *   - appel B (concurrent) : idem, `last_value` passe à `3`,
   *     RETURNING `3`
   *   - PostgreSQL sérialise via le row lock implicite de l'UPSERT.
   *
   * **Sémantique des valeurs** :
   *   - Premier appel pour `(org, key, year)` → INSERT avec
   *     `last_value = 1`, retourne `"1"`.
   *   - N-ième appel → `last_value = N`, retourne `String(N)`.
   *
   * **Jamais de trou** — chaque appel consomme un numéro strictement
   * croissant. Aucune valeur n'est sautée (même en cas de rollback :
   * la transaction annule l'incrément).
   *
   * **Usage** — appelé uniquement par les use-cases
   * (`RecordEntryUseCase`, `CorrectEntryUseCase`, futurs
   * `CreateInvoiceUseCase`, etc.) qui numérotent leurs documents.
   * **PAS exposé en HTTP** — pas d'endpoint `POST /sequences/next`.
   *
   * @param ctx            Contexte tenant (RLS + `organizationIds`
   *                       doit contenir `organizationId`)
   * @param organizationId UUID de l'organisation propriétaire
   * @param key            Clé de séquence (`snake_case`, cf.
   *                       `SEQUENCE_KEY_REGEX`)
   * @param year           Année (2000–9999)
   * @returns Nouveau numéro alloué (`bigint` casté `::text`)
   *
   * @throws Error si INSERT/UPSERT sans RETURNING (ne devrait jamais
   *         arriver)
   * @throws SQLSTATE 23503 si `organizationId` n'existe pas (org
   *         supprimée, ne devrait jamais arriver — `OrganizationGuard`)
   * @throws SQLSTATE 23514 si `key` viole la regex ou `year` sort des
   *         bornes (défense en profondeur — Zod en amont normalement)
   * @throws SQLSTATE 42501 si RLS rejette (utilisateur pas membre de
   *         l'org)
   */
  async nextValue(
    ctx: TenantContext,
    organizationId: string,
    key: string,
    year: number,
  ): Promise<string> {
    const row = await this.queryOne<NextValueResult>(
      ctx,
      `INSERT INTO document_sequences (
         organization_id, sequence_key, sequence_year, last_value
       ) VALUES (
         $1, $2, $3, 1
       )
       ON CONFLICT (organization_id, sequence_key, sequence_year)
       DO UPDATE SET last_value = document_sequences.last_value + 1
       RETURNING last_value::text AS "nextValue"`,
      [organizationId, key, year],
    );
    if (!row) {
      throw new Error('document_sequences: UPSERT sans RETURNING');
    }
    return row.nextValue;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — SANS INCRÉMENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne la **dernière valeur allouée** d'une séquence (org, key,
   * year), **sans incrémenter**.
   *
   * Utilisé par :
   *   - `GET /v1/accounting/document-sequences/peek?key=&year=` — UI
   *     « prochain numéro prévu » (le service ajoute 1 à la valeur
   *     retournée, ou retourne `"1"` si null).
   *   - Tests d'intégration qui vérifient l'état après `nextValue()`.
   *
   * ⚠️ **NON atomique par rapport à `nextValue()`** — entre le moment
   *    où `peek()` retourne `N` et le moment où l'utilisateur clique
   *    « Valider » (qui appelle `nextValue()`), un autre utilisateur
   *    peut consommer `N+1`. Le client NE DOIT PAS utiliser
   *    `peek()` pour présenter un numéro comme définitif.
   *
   * ⚠️ **Retourne `null` si aucune ligne** — pas `"0"`. C'est le
   *    service (Vague 4) qui traduit `null` en `"1"` (prochaine
   *    allocation) pour la réponse HTTP. Le repo reste transparent.
   *
   * @param ctx            Contexte tenant (RLS + `organizationIds`
   *                       doit contenir `organizationId`)
   * @param organizationId UUID de l'organisation propriétaire
   * @param key            Clé de séquence (`snake_case`)
   * @param year           Année (2000–9999)
   * @returns Dernière valeur allouée (`bigint` castée `::text`), ou
   *          `null` si aucune allocation n'a encore eu lieu pour ce
   *          triplet
   */
  async peek(
    ctx: TenantContext,
    organizationId: string,
    key: string,
    year: number,
  ): Promise<string | null> {
    const row = await this.queryOne<PeekResult>(
      ctx,
      `SELECT last_value::text AS "lastValue"
         FROM document_sequences
        WHERE organization_id = $1
          AND sequence_key = $2
          AND sequence_year = $3`,
      [organizationId, key, year],
    );
    return row?.lastValue ?? null;
  }
}

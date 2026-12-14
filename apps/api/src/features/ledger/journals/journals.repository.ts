/**
 * Repository tenant-scoped de persistance et pagination des journaux.
 *
 * Les opérations de lecture et de mutation contraignent explicitement
 * `organization_id`; aucune méthode n'offre de portée globale. La création
 * et la modification n'exigent pas ici un plan validé : cette précondition
 * fonctionnelle est centralisée dans `JournalsService` avant l'appel SQL.
 *
 * La pagination suit l'ordre stable `(code ASC, id ASC)` et utilise un
 * curseur base64url opaque. Les données de curseur sont non fiables et sont
 * validées avant l'exécution SQL. Les mutations retournent une projection
 * normalisée et traduisent l'absence de ligne en `null`/`false` pour que le
 * service distingue ressource absente et refus métier.
 *
 * Invariants persistants :
 *   - un journal appartient à une seule organisation;
 *   - son code est unique dans cette organisation;
 *   - la suppression est conditionnée à l'absence de toute écriture;
 *   - la modification du type est permise seulement si le type est inchangé
 *     ou si aucune écriture ne référence le journal.
 *
 * Dépend de `SqlRepository`, `TenantContextRunner`, `Buffer` et des DTO
 * stricts du module.
 *
 * Tables consultées/modifiées : `journals`, `organizations`, `account_plans`,
 * `journal_entries`.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { Buffer } from 'node:buffer';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreateJournalDto,
  JournalKind,
  ListJournalsQuery,
  UpdateJournalDto,
} from './journals.dto';

/** Projection SQL normalisée d'un journal d'organisation. */
export interface JournalsRow {
  /** UUID primaire du journal. */
  id: string;
  /** UUID de l'organisation propriétaire. */
  organizationId: string;
  /** Code court unique dans l'organisation. */
  code: string;
  /** Libellé fonctionnel affiché à l'utilisateur. */
  label: string;
  /** Type fonctionnel parmi les valeurs de `JournalKind`. */
  kind: JournalKind;
  /** Autorise la création de nouvelles écritures dans ce journal. */
  isActive: boolean;
}

/** Projection SQL centralisée et alias camelCase de `JournalsRow`. */
const COLUMNS = `
  id,
  organization_id AS "organizationId",
  code,
  label,
  kind::text AS kind,
  is_active AS "isActive"
`;

/** UUID RFC valide exigé dans un curseur décodé avant de construire la clause SQL. */
const JOURNAL_CURSOR_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class JournalsRepository extends SqlRepository {
  /**
   * Initialise les primitives SQL avec un runner qui établit le tenant.
   *
   * @param runner Runner de requêtes organisationnelles.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Cherche un journal dans une organisation donnée.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId UUID de l'organisation visible.
   * @param id UUID du journal.
   * @returns Projection normalisée ou null si absent/hors tenant.
   */
  findById(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<JournalsRow | null> {
    return this.queryOne<JournalsRow>(
      ctx,
      `SELECT ${COLUMNS} FROM journals WHERE id = $1 AND organization_id = $2`,
      [id, organizationId],
    );
  }

  /**
   * Indique si l'organisation dispose d'un plan comptable validé.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId UUID de l'organisation à vérifier.
   * @returns `true` uniquement lorsqu'un plan validé est affecté.
   */
  async hasValidatedPlan(
    ctx: TenantContext,
    organizationId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ id: string }>(
      ctx,
      `SELECT p.id
         FROM organizations o
         JOIN account_plans p
           ON p.id = o.account_plan_id AND p.status = 'validated'
        WHERE o.id = $1`,
      [organizationId],
    );
    return row !== null;
  }

  /**
   * Retourne une page triée de journaux et applique les filtres facultatifs.
   *
   * Le `limit + 1` distingue la dernière page; le curseur encode le couple
   * `(code, id)` de la dernière ligne visible pour reprendre sans doublon.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId UUID de l'organisation.
   * @param query Filtres stricts, taille de page et curseur.
   * @returns Lignes de la page et curseur suivant éventuel.
   * @throws BadRequestException si le curseur est mal formé.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListJournalsQuery,
  ): Promise<{ rows: JournalsRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId];
    const filters = ['organization_id = $1'];
    if (query.kind) {
      params.push(query.kind);
      filters.push(`kind = $${params.length}`);
    }
    if (query.isActive) {
      params.push(query.isActive === 'true');
      filters.push(`is_active = $${params.length}`);
    }
    if (query.cursor) {
      const { key, id } = decodeJournalCursor(query.cursor);
      params.push(key, id);
      filters.push(`(code, id) > ($${params.length - 1}, $${params.length})`);
    }
    params.push(query.limit + 1);
    const rows = await this.query<JournalsRow>(
      ctx,
      `SELECT ${COLUMNS}
         FROM journals
        WHERE ${filters.join(' AND ')}
        ORDER BY code ASC, id ASC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor:
        hasMore && last ? encodeJournalCursor(last.code, last.id) : null,
    };
  }

  /**
   * Insère un journal dans l'organisation et retourne sa projection.
   *
   * L'appelant a déjà vérifié le plan validé; les contraintes uniques et
   * référentielles demeurent garanties par la base et traduites en amont.
   *
   * @param ctx Contexte tenant de l'insertion.
   * @param organizationId Organisation propriétaire.
   * @param input Code, libellé et type validés.
   * @returns Journal créé, ou null si la base n'a retourné aucune ligne.
   */
  create(
    ctx: TenantContext,
    organizationId: string,
    input: CreateJournalDto,
  ): Promise<JournalsRow | null> {
    return this.queryOne<JournalsRow>(
      ctx,
      `INSERT INTO journals (organization_id, code, label, kind)
       VALUES ($1, $2, $3, $4)
       RETURNING ${COLUMNS}`,
      [organizationId, input.code, input.label, input.kind],
    );
  }

  /**
   * Applique les seuls champs définis par le DTO et protège l'immutabilité du type.
   *
   * Les noms de colonnes sont fixes et proviennent des propriétés autorisées;
   * les valeurs restent des paramètres SQL. Si le type demandé diffère et
   * qu'une écriture existe, la requête ne modifie aucune ligne et retourne null.
   *
   * @param ctx Contexte tenant de l'opération.
   * @param id UUID du journal.
   * @param organizationId Organisation propriétaire.
   * @param input Champs à modifier.
   * @returns Projection après modification ou null en cas d'absence/refus.
   */
  update(
    ctx: TenantContext,
    id: string,
    organizationId: string,
    input: UpdateJournalDto,
  ): Promise<JournalsRow | null> {
    const assignments: string[] = [];
    const params: unknown[] = [];
    const add = (column: string, value: unknown) => {
      params.push(value);
      assignments.push(`${column} = $${params.length}`);
    };
    if (input.code !== undefined) add('code', input.code);
    if (input.label !== undefined) add('label', input.label);
    if (input.kind !== undefined) add('kind', input.kind);
    if (input.isActive !== undefined) add('is_active', input.isActive);
    params.push(input.kind ?? null);
    const kindParam = params.length;
    params.push(id, organizationId);
    return this.queryOne<JournalsRow>(
      ctx,
      `UPDATE journals
          SET ${assignments.join(', ')}
        WHERE id = $${params.length - 1}
          AND organization_id = $${params.length}
          AND (
            $${kindParam}::journal_kind IS NULL
            OR kind = $${kindParam}::journal_kind
            OR NOT EXISTS (
              SELECT 1 FROM journal_entries WHERE journal_id = journals.id
            )
          )
       RETURNING ${COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime un journal seulement s'il appartient au tenant et reste inutilisé.
   *
   * @param ctx Contexte tenant de suppression.
   * @param id UUID du journal.
   * @param organizationId Organisation propriétaire.
   * @returns `true` si une ligne a été supprimée; sinon `false`.
   */
  async deleteIfUnused(
    ctx: TenantContext,
    id: string,
    organizationId: string,
  ): Promise<boolean> {
    return (
      (await this.execute(
        ctx,
        `DELETE FROM journals j
          WHERE j.id = $1
            AND j.organization_id = $2
            AND NOT EXISTS (
              SELECT 1 FROM journal_entries je WHERE je.journal_id = j.id
            )`,
        [id, organizationId],
      )) > 0
    );
  }
}

/**
 * Encode le couple d'ordre `(code, id)` en curseur opaque base64url.
 *
 * @param key Code du dernier journal visible.
 * @param id UUID du dernier journal visible.
 * @returns Curseur utilisable pour la page suivante.
 */
function encodeJournalCursor(key: string, id: string): string {
  return Buffer.from(JSON.stringify({ key, id }), 'utf8').toString('base64url');
}

/**
 * Décode et valide un curseur de journal fourni par le client.
 *
 * @param cursor Valeur base64url provenant de la query string.
 * @returns Code et UUID du dernier journal de la page précédente.
 * @throws BadRequestException si le JSON ou l'UUID est mal formé.
 */
function decodeJournalCursor(cursor: string): { key: string; id: string } {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      typeof value === 'object' &&
      value !== null &&
      'key' in value &&
      typeof value.key === 'string' &&
      'id' in value &&
      typeof value.id === 'string' &&
      JOURNAL_CURSOR_UUID_PATTERN.test(value.id)
    ) {
      return { key: value.key, id: value.id };
    }
  } catch {
    // The cursor is untrusted input; return a uniform validation error below.
  }
  throw new BadRequestException({
    type: 'https://guc.cm/errors/invalid-cursor',
    title: 'Curseur de pagination invalide',
    status: 400,
    detail: 'Le curseur Ledger est mal formé.',
    code: 'pagination.invalid_cursor',
  });
}

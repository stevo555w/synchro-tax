/**
 * Rôle : accès SQL tenant-aware et pagination des propositions `import_rows`.
 *
 * Les lectures sont toujours filtrées par organisation; la liste vérifie
 * d'abord l'appartenance du lot parent avant de retourner ses lignes.
 *
 * Pagination :
 * - l'ordre est strictement croissant sur l'identifiant PostgreSQL `bigint`;
 * - le curseur local ne contient que cet identifiant décimal validé;
 * - le helper commun `common/pagination/cursor` encode `(created_at, id)` et
 *   construit une clause descendante, incompatible avec cet ordre bigint
 *   croissant; le curseur spécialisé ci-dessous conserve donc la sémantique
 *   propre à cette table.
 *
 * Les mutations des lignes ne sont pas exposées ici : le repository des lots
 * les applique en transaction avec la création des mouvements Treasury.
 *
 * Dépendances : `SqlRepository`, `TenantContextRunner`, `node:buffer`,
 * `TreasuryContext` et les contrats de `import-rows.dto.ts`.
 * Ressources DB : `import_rows`, `import_batches`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Buffer } from 'node:buffer';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TreasuryContext } from '../treasury.types';
import {
  ImportRowIdSchema,
  type ImportRowId,
  type ImportRowResponseDto,
  type ImportRowsListResultDto,
  type ListImportRowsQuery,
} from './import-rows.dto';

/**
 * Décode et valide un curseur contenant l'identifiant bigint de reprise.
 *
 * @param cursor Curseur base64url opaque retourné par une page précédente.
 * @returns Identifiant bigint positif utilisable dans une clause SQL liée.
 * @throws BadRequestException si le JSON ou l'identifiant bigint est invalide.
 */
function decodeCursor(cursor: string): ImportRowId {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException('Curseur de lignes d’import invalide.');
  }
  if (typeof parsed === 'object' && parsed !== null && 'id' in parsed) {
    const result = ImportRowIdSchema.safeParse(parsed.id);
    if (result.success) return result.data;
  }
  throw new BadRequestException('Curseur de lignes d’import invalide.');
}

/**
 * Encode un identifiant bigint en curseur URL-safe pour l'ordre croissant.
 *
 * L'identifiant provient d'une ligne validée en base; il ne contient aucune
 * donnée d'organisation ni donnée métier.
 *
 * @param id Identifiant bigint décimal de la dernière ligne retournée.
 * @returns Curseur base64url opaque pour la page suivante.
 */
function encodeCursor(id: ImportRowId): string {
  return Buffer.from(JSON.stringify({ id }), 'utf8').toString('base64url');
}

/**
 * Repository en lecture seule des lignes et erreurs d'import.
 */
@Injectable()
export class ImportRowsRepository extends SqlRepository {
  /**
   * Construit le dépôt des propositions de lignes.
   *
   * @param runner Exécuteur SQL qui active le contexte tenant et la RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche une ligne par bigint dans l'organisation active.
   *
   * @param ctx Contexte Treasury validé.
   * @param id Identifiant bigint décimal sérialisé en chaîne.
   * @returns La ligne trouvée, ou null si absente/hors organisation.
   */
  async findById(
    ctx: TreasuryContext,
    id: ImportRowId,
  ): Promise<ImportRowResponseDto | null> {
    return this.queryOne<ImportRowResponseDto>(
      ctx,
      `SELECT id::text AS id, organization_id AS "organizationId",
              batch_id AS "batchId", row_number AS "rowNumber", status,
              fingerprint, raw, error_code AS "errorCode",
              error_detail AS "errorDetail", target_type AS "targetType",
              target_id AS "targetId"
         FROM import_rows
        WHERE organization_id = $1 AND id = $2::bigint`,
      [ctx.organizationId, id],
    );
  }

  /**
   * Liste les propositions d'un lot avec curseur bigint.
   *
   * @param ctx Contexte Treasury validé.
   * @param query Lot parent, filtres et pagination.
   * @returns Les lignes de la page et un curseur de continuation éventuel.
   * @throws NotFoundException si le lot n'existe pas dans l'organisation.
   * @throws BadRequestException si le curseur ne contient pas un bigint valide.
   */
  async list(
    ctx: TreasuryContext,
    query: ListImportRowsQuery,
  ): Promise<ImportRowsListResultDto> {
    const batch = await this.queryOne<{
      /** UUID du lot retourné uniquement pour valider son existence tenant. */
      id: string;
    }>(
      ctx,
      `SELECT id FROM import_batches
        WHERE organization_id = $1 AND id = $2`,
      [ctx.organizationId, query.batchId],
    );
    if (!batch) throw new NotFoundException('Lot d’import introuvable.');

    const params: unknown[] = [ctx.organizationId, query.batchId];
    const filters = ['organization_id = $1', 'batch_id = $2'];
    if (query.status) {
      params.push(query.status);
      filters.push(`status = $${params.length}`);
    }
    if (query.cursor) {
      params.push(decodeCursor(query.cursor));
      filters.push(`id > $${params.length}::bigint`);
    }
    params.push(query.limit + 1);
    const rows = await this.query<ImportRowResponseDto>(
      ctx,
      `SELECT id::text AS id, organization_id AS "organizationId",
              batch_id AS "batchId", row_number AS "rowNumber", status,
              fingerprint, raw, error_code AS "errorCode",
              error_detail AS "errorDetail", target_type AS "targetType",
              target_id AS "targetId"
         FROM import_rows
        WHERE ${filters.join(' AND ')}
        ORDER BY id ASC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      rows: page,
      nextCursor:
        hasMore && page.length ? encodeCursor(page[page.length - 1].id) : null,
    };
  }
}

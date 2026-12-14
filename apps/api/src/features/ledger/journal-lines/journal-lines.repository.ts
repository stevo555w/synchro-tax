/**
 * Repository tenant-scoped de consultation keyset des lignes du grand livre.
 *
 * Le dépôt propose deux ordres stables complémentaires :
 *   - traversée globale : `(journal_entry_id, line_no, id)` croissant;
 *   - traversée d'une écriture : `(line_no, id)` croissant.
 *
 * Chaque filtre inclut `organization_id`; les curseurs encodent exactement
 * les composantes de l'ordre correspondant. Les curseurs sont des données
 * non fiables : leur base64url, leur forme JSON, les UUID et le numéro de
 * ligne sont validés avant qu'une requête SQL ne soit exécutée.
 *
 * Le paramètre `limit` est fourni par le DTO strict et borné. Le repository
 * demande `limit + 1` lignes, retire l'élément de détection et n'émet un
 * curseur que lorsqu'une page suivante existe.
 *
 * Ce dépôt est en lecture seule. La vérification `entryExists` évite que la
 * route imbriquée confonde un parent absent/hors tenant avec une écriture
 * existante sans lignes.
 *
 * Dépend de `SqlRepository`, `TenantContextRunner`, `Buffer` et des types de
 * contrats définis dans ce module. Aucune permission n'est vérifiée ici.
 *
 * Tables consultées : `journal_lines`, `journal_entries`, `ledger_accounts`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { Buffer } from 'node:buffer';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

/** Projection SQL normalisée d'une ligne comptable de journal. */
export interface JournalLinesRow {
  /** UUID primaire de la ligne. */
  id: string;
  /** UUID du tenant propriétaire. */
  organizationId: string;
  /** UUID de l'écriture parente. */
  journalEntryId: string;
  /** Numéro séquentiel de la ligne au sein de l'écriture. */
  lineNo: number;
  /** UUID du compte de grand livre imputé. */
  ledgerAccountId: string;
  /** Numéro du compte joint à la lecture. */
  accountNumber: string;
  /** Libellé de référence du compte joint à la lecture. */
  accountLabel: string;
  /** Montant débit en texte décimal. */
  debit: string;
  /** Montant crédit en texte décimal. */
  credit: string;
  /** Libellé facultatif propre à la ligne. */
  description: string | null;
  /** UUID du tiers associé, s'il existe. */
  partyId: string | null;
  /** Devise avant conversion, sinon null. */
  originalCurrency: string | null;
  /** Montant avant conversion, sinon null. */
  originalAmount: string | null;
  /** Taux de conversion appliqué, sinon null. */
  exchangeRate: string | null;
}

/**
 * Projection SQL centralisée des colonnes et alias de `JournalLinesRow`.
 *
 * `numeric` est toujours converti en texte pour maintenir une représentation
 * exacte des montants.
 */
export const JOURNAL_LINE_COLUMNS = `
  jl.id,
  jl.organization_id AS "organizationId",
  jl.journal_entry_id AS "journalEntryId",
  jl.line_no AS "lineNo",
  jl.ledger_account_id AS "ledgerAccountId",
  la.number AS "accountNumber",
  la.label AS "accountLabel",
  jl.debit::text AS debit,
  jl.credit::text AS credit,
  jl.description,
  jl.party_id AS "partyId",
  jl.original_currency AS "originalCurrency",
  jl.original_amount::text AS "originalAmount",
  jl.exchange_rate::text AS "exchangeRate"
`;

/** Expression régulière des UUID acceptés dans les curseurs non fiables. */
const UUID_CURSOR_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class JournalLinesRepository extends SqlRepository {
  /**
   * Initialise les méthodes SQL avec le runner de contexte organisationnel.
   *
   * @param runner Runner tenant qui fournit le contexte de base de données.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Parcourt les lignes du tenant, éventuellement limitées à une écriture.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId Organisation utilisée dans le filtre explicite.
   * @param limit Taille maximale de page validée par le DTO.
   * @param journalEntryId Filtre facultatif par écriture.
   * @param cursor Curseur global encodant l'écriture, la ligne et l'UUID.
   * @returns Lignes triées et curseur de la page suivante, le cas échéant.
   * @throws BadRequestException si le curseur est mal formé.
   */
  async listForOrganization(
    ctx: TenantContext,
    organizationId: string,
    limit: number,
    journalEntryId?: string,
    cursor?: string,
  ): Promise<{ rows: JournalLinesRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId];
    const filters = ['jl.organization_id = $1'];
    if (journalEntryId) {
      params.push(journalEntryId);
      filters.push(`jl.journal_entry_id = $${params.length}`);
    }
    if (cursor) {
      const {
        journalEntryId: cursorEntryId,
        lineNo,
        id,
      } = decodeOrganizationJournalLineCursor(cursor);
      params.push(cursorEntryId, lineNo, id);
      filters.push(
        `(jl.journal_entry_id, jl.line_no, jl.id) > ` +
          `($${params.length - 2}::uuid, $${params.length - 1}, $${params.length}::uuid)`,
      );
    }
    params.push(limit + 1);
    const rows = await this.query<JournalLinesRow>(
      ctx,
      `SELECT ${JOURNAL_LINE_COLUMNS}
         FROM journal_lines jl
         JOIN ledger_accounts la ON la.id = jl.ledger_account_id
        WHERE ${filters.join(' AND ')}
        ORDER BY jl.journal_entry_id ASC, jl.line_no ASC, jl.id ASC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor:
        hasMore && last ? encodeOrganizationJournalLineCursor(last) : null,
    };
  }

  /**
   * Parcourt les lignes d'une écriture selon leur numéro croissant.
   *
   * L'écriture parente doit avoir été vérifiée par le service. Le curseur
   * encode son numéro de ligne et l'UUID de ligne comme clé de départ.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId Organisation utilisée dans le filtre explicite.
   * @param journalEntryId UUID de l'écriture parente.
   * @param limit Taille maximale de page validée par le DTO.
   * @param cursor Curseur propre à cette écriture, s'il y a une page précédente.
   * @returns Lignes et éventuel curseur de continuation.
   * @throws BadRequestException si le curseur ne contient pas une clé valide.
   */
  async listForEntry(
    ctx: TenantContext,
    organizationId: string,
    journalEntryId: string,
    limit: number,
    cursor?: string,
  ): Promise<{ rows: JournalLinesRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId, journalEntryId];
    const filters = ['jl.organization_id = $1', 'jl.journal_entry_id = $2'];
    if (cursor) {
      const { key, id } = decodeJournalLineCursor(cursor);
      const lineNo = Number(key);
      if (!Number.isSafeInteger(lineNo) || lineNo < 1) {
        throw new BadRequestException({
          type: 'https://guc.cm/errors/invalid-cursor',
          title: 'Curseur de pagination invalide',
          status: 400,
          detail: 'Le curseur ne contient pas un numéro de ligne valide.',
          code: 'pagination.invalid_cursor',
        });
      }
      params.push(lineNo, id);
      filters.push(
        `(jl.line_no, jl.id) > ($${params.length - 1}, $${params.length})`,
      );
    }
    params.push(limit + 1);
    const rows = await this.query<JournalLinesRow>(
      ctx,
      `SELECT ${JOURNAL_LINE_COLUMNS}
         FROM journal_lines jl
         JOIN ledger_accounts la ON la.id = jl.ledger_account_id
        WHERE ${filters.join(' AND ')}
        ORDER BY jl.line_no ASC, jl.id ASC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor:
        hasMore && last
          ? encodeJournalLineCursor(String(last.lineNo), last.id)
          : null,
    };
  }

  /**
   * Vérifie qu'une écriture existe dans le tenant indiqué.
   *
   * Cette vérification tenant-scoped est utilisée avant la pagination
   * imbriquée afin de distinguer une écriture absente d'une écriture vide.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId Organisation propriétaire.
   * @param journalEntryId UUID de l'écriture candidate.
   * @returns `true` uniquement si la ressource appartient à l'organisation.
   */
  async entryExists(
    ctx: TenantContext,
    organizationId: string,
    journalEntryId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ id: string }>(
      ctx,
      `SELECT id
         FROM journal_entries
        WHERE organization_id = $1 AND id = $2`,
      [organizationId, journalEntryId],
    );
    return row !== null;
  }
}

/**
 * Encode une clé de curseur d'écriture en base64url JSON.
 *
 * @param key Numéro de ligne sous forme textuelle.
 * @param id UUID de ligne.
 * @returns Curseur opaque transmissible par la query string.
 */
function encodeJournalLineCursor(key: string, id: string): string {
  return Buffer.from(JSON.stringify({ key, id }), 'utf8').toString('base64url');
}

/**
 * Décode et valide la structure d'un curseur limité à une écriture.
 *
 * La validation du numéro est faite par l'appelant, qui le convertit et
 * impose un entier positif; cette fonction garantit la forme textuelle et
 * l'UUID avant toute requête SQL.
 *
 * @param cursor Curseur opaque fourni par le client.
 * @returns Clé textuelle et UUID validés.
 * @throws BadRequestException pour tout JSON, champ ou UUID invalide.
 */
function decodeJournalLineCursor(cursor: string): { key: string; id: string } {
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
      UUID_CURSOR_PATTERN.test(value.id)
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

/**
 * Encode les composantes de tri d'une traversée organisationnelle.
 *
 * @param row Ligne de la dernière page, source de la prochaine clé.
 * @returns Curseur base64url JSON contenant écriture, numéro et UUID.
 */
function encodeOrganizationJournalLineCursor(
  row: Pick<JournalLinesRow, 'journalEntryId' | 'lineNo' | 'id'>,
): string {
  return Buffer.from(
    JSON.stringify({
      journalEntryId: row.journalEntryId,
      lineNo: row.lineNo,
      id: row.id,
    }),
    'utf8',
  ).toString('base64url');
}

/**
 * Décode le curseur global et valide toutes ses composantes de tri.
 *
 * @param cursor Curseur non fiable envoyé par le client.
 * @returns UUID d'écriture, numéro de ligne et UUID de la ligne.
 * @throws BadRequestException si une valeur est mal formée ou hors domaine.
 */
function decodeOrganizationJournalLineCursor(cursor: string): {
  journalEntryId: string;
  lineNo: number;
  id: string;
} {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      typeof value === 'object' &&
      value !== null &&
      'journalEntryId' in value &&
      typeof value.journalEntryId === 'string' &&
      'lineNo' in value &&
      typeof value.lineNo === 'number' &&
      Number.isSafeInteger(value.lineNo) &&
      value.lineNo > 0 &&
      'id' in value &&
      typeof value.id === 'string' &&
      UUID_CURSOR_PATTERN.test(value.journalEntryId) &&
      UUID_CURSOR_PATTERN.test(value.id)
    ) {
      return {
        journalEntryId: value.journalEntryId,
        lineNo: value.lineNo,
        id: value.id,
      };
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

/**
 * Rôle : accès SQL et orchestration transactionnelle des lots d'import.
 *
 * Le repository porte les transitions atomiques du cycle de vie, la
 * persistance du lot et de ses propositions, ainsi que l'application des
 * propositions acceptées en mouvements Treasury. Il ne parse pas les fichiers
 * et ne reçoit aucun identifiant d'organisation depuis une requête HTTP.
 *
 * Invariants d'accès et de transaction :
 * - toutes les requêtes sont exécutées avec `TreasuryContext` et les
 *   politiques tenant/RLS;
 * - filtres, IDs et valeurs importées sont transmis en paramètres SQL;
 * - création et application verrouillent les comptes/lots nécessaires;
 * - le lot, les lignes, les mouvements, les statuts et compteurs changent
 *   dans une même transaction;
 * - les mouvements en doublon ne sont jamais créés une seconde fois;
 * - les `bigint` sont transmis comme chaînes pour conserver leur précision.
 *
 * Dépendances : `SqlRepository`, `TenantContextRunner`, les helpers de
 * pagination, `ParsedStatement` et les contrats de `import-batches.dto.ts`.
 * Ressources DB : `import_batches`, `import_rows`, `financial_accounts`,
 * `account_transactions`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { ParsedStatement } from '../../documents/services/document-intelligence.client';
import type { TreasuryContext } from '../treasury.types';
import type {
  AppliedImportResponseDto,
  ApplyImportDto,
  ImportBatchResponseDto,
  ImportBatchesListResultDto,
  ListImportBatchesQuery,
} from './import-batches.dto';

/**
/**
 * Données internes nécessaires à la création d'un lot de relevé bancaire.
 *
 * L'appelant est `ImportStatementUseCase`, qui a déjà vérifié le compte et
 * normalisé la réponse du service de parsing externe.
 */
export interface CreateStatementBatchInput {
  /** Compte financier auquel rattacher les propositions. */
  financialAccountId: string;
  /** Utilisateur à enregistrer comme créateur du lot. */
  userId: string;
  /** Résultat normalisé et validé du service de parsing. */
  statement: ParsedStatement;
}

/**
 * Repository tenant-aware des lots et des propositions d'import.
 *
 * Les retours partagés sont déclarés dans `import-batches.dto.ts`; les
 * projections SQL sont typées directement avec ces contrats.
 */
@Injectable()
export class ImportBatchesRepository extends SqlRepository {
  /**
   * Construit le dépôt des lots d'import.
   *
   * @param runner Exécuteur SQL qui active le contexte tenant et la RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche un lot par UUID dans l'organisation active.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du lot.
   * @returns La projection du lot, ou null s'il est absent/hors organisation.
   */
  async findById(
    ctx: TreasuryContext,
    id: string,
  ): Promise<ImportBatchResponseDto | null> {
    return this.queryOne<ImportBatchResponseDto>(
      ctx,
      `SELECT id, organization_id AS "organizationId", kind,
              source_document_id AS "sourceDocumentId",
              financial_account_id AS "financialAccountId", status,
              total_rows AS "totalRows", accepted_rows AS "acceptedRows",
              rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows",
              error_summary AS "errorSummary", created_by AS "createdBy",
              created_at::text AS "createdAt", applied_at::text AS "appliedAt",
              applied_by AS "appliedBy"
         FROM import_batches
        WHERE organization_id = $1 AND id = $2`,
      [ctx.organizationId, id],
    );
  }

  /**
   * Liste les lots filtrés avec pagination keyset décroissante.
   *
   * @param ctx Contexte Treasury validé.
   * @param query Filtres de type, statut et curseur.
   * @returns Les lignes de la page et le curseur suivant éventuel.
   */
  async list(
    ctx: TreasuryContext,
    query: ListImportBatchesQuery,
  ): Promise<ImportBatchesListResultDto> {
    const params: unknown[] = [ctx.organizationId];
    const filters = ['organization_id = $1'];
    if (query.kind) {
      params.push(query.kind);
      filters.push(`kind = $${params.length}`);
    }
    if (query.status) {
      params.push(query.status);
      filters.push(`status = $${params.length}`);
    }
    const cursor = buildCursorClause(query.cursor, params.length + 1);
    if (cursor) {
      filters.push(cursor.where);
      params.push(...cursor.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<ImportBatchResponseDto>(
      ctx,
      `SELECT id, organization_id AS "organizationId", kind,
              source_document_id AS "sourceDocumentId",
              financial_account_id AS "financialAccountId", status,
              total_rows AS "totalRows", accepted_rows AS "acceptedRows",
              rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows",
              error_summary AS "errorSummary", created_by AS "createdBy",
              created_at::text AS "createdAt", applied_at::text AS "appliedAt",
              applied_by AS "appliedBy"
         FROM import_batches
        WHERE ${filters.join(' AND ')}
        ORDER BY created_at DESC, id DESC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      rows: page,
      nextCursor:
        hasMore && page.length
          ? encodeCursor({
              createdAt: page[page.length - 1].createdAt,
              id: page[page.length - 1].id,
            })
          : null,
    };
  }

  /**
   * Persiste le lot et toutes ses propositions dans la même transaction.
   *
   * Verrouille le compte pour vérifier sa devise et son état, marque les
   * empreintes déjà présentes comme doublons, puis insère le lot et les lignes.
   *
   * @param ctx Contexte Treasury validé.
   * @param input Compte, acteur créateur et relevé normalisé.
   * @returns Le lot `uploaded` avec les compteurs initiaux.
   * @throws NotFoundException ou ConflictException si le compte ne peut pas être utilisé.
   */
  async createStatementBatch(
    ctx: TreasuryContext,
    input: CreateStatementBatchInput,
  ): Promise<ImportBatchResponseDto> {
    return this.withTenant(ctx, async (q) => {
      const { rows: accounts } = await q.query<{
        /** Devise du compte utilisée pour valider celle du relevé. */
        currency: string;
        /** Horodatage de clôture, ou null si le compte est ouvert. */
        closed_at: string | null;
      }>(
        `SELECT currency, closed_at::text AS closed_at
           FROM financial_accounts
          WHERE organization_id = $1 AND id = $2
          FOR UPDATE`,
        [ctx.organizationId, input.financialAccountId],
      );
      const account = accounts[0];
      if (!account)
        throw new NotFoundException('Compte de trésorerie introuvable.');
      if (account.closed_at) {
        throw new ConflictException(
          'Un relevé ne peut pas être importé dans un compte clôturé.',
        );
      }
      if (
        input.statement.currency &&
        input.statement.currency !== account.currency
      ) {
        throw new BadRequestException(
          'La devise détectée dans le relevé ne correspond pas au compte de trésorerie.',
        );
      }

      const fingerprints = input.statement.proposals.map(
        (proposal) => proposal.fingerprint,
      );
      const knownFingerprints = new Set<string>();
      if (fingerprints.length > 0) {
        const { rows: duplicates } = await q.query<{
          /** Empreinte déjà attribuée à un mouvement ou une proposition. */
          fingerprint: string;
        }>(
          `SELECT external_id AS fingerprint FROM account_transactions
            WHERE organization_id = $1 AND financial_account_id = $2
              AND external_id = ANY($3::text[])
           UNION
           SELECT r.fingerprint
             FROM import_rows r
             JOIN import_batches b
               ON b.id = r.batch_id AND b.organization_id = r.organization_id
            WHERE r.organization_id = $1 AND b.financial_account_id = $2
              AND r.fingerprint = ANY($3::text[])`,
          [ctx.organizationId, input.financialAccountId, fingerprints],
        );
        for (const duplicate of duplicates)
          knownFingerprints.add(duplicate.fingerprint);
      }

      const seen = new Set<string>();
      const rowsToInsert = input.statement.proposals.map((proposal, index) => {
        const duplicate =
          knownFingerprints.has(proposal.fingerprint) ||
          seen.has(proposal.fingerprint);
        seen.add(proposal.fingerprint);
        return {
          rowNumber: index + 1,
          status: duplicate ? 'duplicate' : 'accepted',
          fingerprint: proposal.fingerprint,
          raw: {
            date: proposal.date,
            label: proposal.label,
            amount: proposal.amount,
            direction: proposal.direction,
            fingerprint: proposal.fingerprint,
            detectedFormat: input.statement.detectedFormat,
          },
        };
      });
      const acceptedRows = rowsToInsert.filter(
        (row) => row.status === 'accepted',
      ).length;
      const duplicateRows = rowsToInsert.length - acceptedRows;
      const errorSummary =
        input.statement.warnings.join('; ').slice(0, 4000) || null;

      const { rows: batches } = await q.query<ImportBatchResponseDto>(
        `INSERT INTO import_batches
           (organization_id, kind, source_document_id, financial_account_id,
            status, total_rows, accepted_rows, rejected_rows, duplicate_rows,
            error_summary, created_by)
         VALUES ($1, 'bank_statement', NULL, $2, 'uploaded', $3, $4, 0, $5, $6, $7)
         RETURNING id, organization_id AS "organizationId", kind,
                   source_document_id AS "sourceDocumentId",
                   financial_account_id AS "financialAccountId", status,
                   total_rows AS "totalRows", accepted_rows AS "acceptedRows",
                   rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows",
                   error_summary AS "errorSummary", created_by AS "createdBy",
                   created_at::text AS "createdAt", applied_at::text AS "appliedAt",
                   applied_by AS "appliedBy"`,
        [
          ctx.organizationId,
          input.financialAccountId,
          rowsToInsert.length,
          acceptedRows,
          duplicateRows,
          errorSummary,
          input.userId,
        ],
      );
      const batch = batches[0];
      if (!batch) throw new Error('La création du lot de relevé a échoué.');
      if (rowsToInsert.length > 0) {
        await q.query(
          `INSERT INTO import_rows
             (batch_id, organization_id, row_number, status, fingerprint, raw,
              error_code, error_detail)
           SELECT $1, $2, row_number, status::import_row_status, fingerprint,
                  raw, CASE WHEN status = 'duplicate' THEN 'duplicate_fingerprint' END,
                  CASE WHEN status = 'duplicate' THEN 'Un doublon a été détecté.' END
             FROM jsonb_to_recordset($3::jsonb) AS x(
               row_number integer, status text, fingerprint text, raw jsonb
             )`,
          [
            batch.id,
            ctx.organizationId,
            JSON.stringify(
              rowsToInsert.map((row) => ({
                row_number: row.rowNumber,
                status: row.status,
                fingerprint: row.fingerprint,
                raw: row.raw,
              })),
            ),
          ],
        );
      }
      return batch;
    });
  }

  /**
   * Applique une sélection de propositions et crée ses mouvements atomiquement.
   *
   * Verrouille le lot et son compte, refuse les propositions non valides ou
   * dupliquées, met à jour les statuts/compteurs et insère les mouvements
   * avant de valider la transaction.
   *
   * @param ctx Contexte Treasury validé.
   * @param batchId UUID du lot à appliquer.
   * @param input Identifiants bigint des propositions retenues.
   * @param userId UUID de l'acteur authentifié responsable de l'application.
   * @returns Le lot appliqué et le nombre de mouvements créés.
   * @throws NotFoundException si le lot ou son compte est absent.
   * @throws BadRequestException si le lot ou la sélection de lignes est invalide.
   * @throws ConflictException si le lot ou le compte n'est plus applicable.
   */
  async applyStatement(
    ctx: TreasuryContext,
    batchId: string,
    input: ApplyImportDto,
    userId: string,
  ): Promise<AppliedImportResponseDto> {
    return this.withTenant(ctx, async (q) => {
      const { rows: batches } = await q.query<{
        /** UUID du lot verrouillé pour toute la transaction. */
        id: string;
        /** Statut courant contrôlé avant toute mutation. */
        status: string;
        /** Nature du lot; seul le relevé bancaire est applicable. */
        kind: string;
        /** UUID du compte associé au lot, fourni par la base. */
        financial_account_id: string;
      }>(
        `SELECT id, status, kind, financial_account_id
           FROM import_batches
          WHERE organization_id = $1 AND id = $2
          FOR UPDATE`,
        [ctx.organizationId, batchId],
      );
      const batch = batches[0];
      if (!batch) throw new NotFoundException('Lot d’import introuvable.');
      if (batch.kind !== 'bank_statement') {
        throw new BadRequestException(
          'Seuls les relevés bancaires sont applicables dans Treasury.',
        );
      }
      if (batch.status !== 'uploaded') {
        throw new ConflictException('Ce lot ne peut plus être appliqué.');
      }
      const { rows: accounts } = await q.query<{
        /** Horodatage de clôture, ou null si le compte est encore ouvert. */
        closed_at: string | null;
      }>(
        `SELECT closed_at::text AS closed_at FROM financial_accounts
          WHERE organization_id = $1 AND id = $2 FOR UPDATE`,
        [ctx.organizationId, batch.financial_account_id],
      );
      if (!accounts[0])
        throw new NotFoundException('Compte de trésorerie introuvable.');
      if (accounts[0].closed_at) {
        throw new ConflictException('Le compte de trésorerie est clôturé.');
      }

      const acceptedIds = [...new Set(input.acceptedRowIds)];
      if (acceptedIds.length !== input.acceptedRowIds.length) {
        throw new BadRequestException(
          'La liste des lignes acceptées contient des doublons.',
        );
      }
      if (acceptedIds.length > 0) {
        const { rows: selected } = await q.query<{
          /** ID bigint converti en chaîne pour comparaison sans perte. */
          id: string;
        }>(
          `SELECT id::text AS id FROM import_rows
            WHERE organization_id = $1 AND batch_id = $2
              AND status = 'accepted' AND id = ANY($3::bigint[])
            FOR UPDATE`,
          [ctx.organizationId, batchId, acceptedIds],
        );
        if (selected.length !== acceptedIds.length) {
          throw new BadRequestException(
            'Une ou plusieurs lignes ne sont pas des propositions acceptées de ce lot.',
          );
        }
      }

      await q.query(
        `UPDATE import_rows
            SET status = 'rejected', error_code = 'not_selected',
                error_detail = 'La ligne n’a pas été sélectionnée pour application.'
          WHERE organization_id = $1 AND batch_id = $2
            AND status = 'accepted' AND NOT (id = ANY($3::bigint[]))`,
        [ctx.organizationId, batchId, acceptedIds],
      );
      const { rows: countsBeforeApply } = await q.query<{
        /** Nombre de lignes encore acceptées après la sélection. */
        accepted: number;
        /** Nombre de lignes rejetées avant ou pendant l'application. */
        rejected: number;
        /** Nombre de lignes identifiées comme doublons. */
        duplicate: number;
      }>(
        `SELECT count(*) FILTER (WHERE status = 'accepted')::int AS accepted,
                count(*) FILTER (WHERE status = 'rejected')::int AS rejected,
                count(*) FILTER (WHERE status = 'duplicate')::int AS duplicate
           FROM import_rows WHERE organization_id = $1 AND batch_id = $2`,
        [ctx.organizationId, batchId],
      );
      await q.query(
        `UPDATE import_batches
            SET status = 'validated', accepted_rows = $3,
                rejected_rows = $4, duplicate_rows = $5
          WHERE organization_id = $1 AND id = $2`,
        [
          ctx.organizationId,
          batchId,
          countsBeforeApply[0].accepted,
          countsBeforeApply[0].rejected,
          countsBeforeApply[0].duplicate,
        ],
      );

      if (acceptedIds.length > 0) {
        await q.query(
          `WITH inserted AS (
             INSERT INTO account_transactions
               (organization_id, financial_account_id, occurred_on, amount, currency,
                description, external_id, source, match_status, import_batch_id)
             SELECT $1, $2, (r.raw->>'date')::date,
                    CASE r.raw->>'direction'
                      WHEN 'in' THEN (r.raw->>'amount')::numeric
                      ELSE -(r.raw->>'amount')::numeric
                    END,
                    fa.currency, r.raw->>'label', r.fingerprint,
                    'import', 'unmatched', $3
               FROM import_rows r
               JOIN financial_accounts fa
                 ON fa.id = $2 AND fa.organization_id = $1
              WHERE r.organization_id = $1 AND r.batch_id = $3
                AND r.id = ANY($4::bigint[]) AND r.status = 'accepted'
             ON CONFLICT (financial_account_id, external_id)
               WHERE external_id IS NOT NULL DO NOTHING
             RETURNING id, external_id
           ), resolved AS (
             SELECT r.id AS row_id, t.id AS target_id,
                    CASE WHEN inserted.id IS NULL
                         THEN 'duplicate'::import_row_status
                         ELSE 'accepted'::import_row_status END AS row_status
               FROM import_rows r
               JOIN account_transactions t
                 ON t.organization_id = r.organization_id
                AND t.financial_account_id = $2
                AND t.external_id = r.fingerprint
               LEFT JOIN inserted ON inserted.id = t.id
              WHERE r.organization_id = $1 AND r.batch_id = $3
                AND r.id = ANY($4::bigint[]) AND r.status = 'accepted'
           )
           UPDATE import_rows r
              SET status = resolved.row_status,
                  target_type = 'account_transaction',
                  target_id = resolved.target_id,
                  error_code = CASE WHEN resolved.row_status = 'duplicate'
                                    THEN 'duplicate_external_id' END,
                  error_detail = CASE WHEN resolved.row_status = 'duplicate'
                                      THEN 'Un mouvement identique a été importé simultanément.' END
             FROM resolved WHERE r.id = resolved.row_id`,
          [
            ctx.organizationId,
            batch.financial_account_id,
            batchId,
            acceptedIds,
          ],
        );
      }

      const { rows: finalCounts } = await q.query<{
        /** Nombre final de propositions restées acceptées. */
        accepted: number;
        /** Nombre final de propositions rejetées. */
        rejected: number;
        /** Nombre final de propositions en doublon. */
        duplicate: number;
      }>(
        `SELECT count(*) FILTER (WHERE status = 'accepted')::int AS accepted,
                count(*) FILTER (WHERE status = 'rejected')::int AS rejected,
                count(*) FILTER (WHERE status = 'duplicate')::int AS duplicate
           FROM import_rows WHERE organization_id = $1 AND batch_id = $2`,
        [ctx.organizationId, batchId],
      );
      const counts = finalCounts[0];
      const { rows: applied } = await q.query<ImportBatchResponseDto>(
        `UPDATE import_batches
            SET status = 'applied', accepted_rows = $3,
                rejected_rows = $4, duplicate_rows = $5,
                applied_at = now(), applied_by = $6
          WHERE organization_id = $1 AND id = $2
        RETURNING id, organization_id AS "organizationId", kind,
                  source_document_id AS "sourceDocumentId",
                  financial_account_id AS "financialAccountId", status,
                  total_rows AS "totalRows", accepted_rows AS "acceptedRows",
                  rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows",
                  error_summary AS "errorSummary", created_by AS "createdBy",
                  created_at::text AS "createdAt", applied_at::text AS "appliedAt",
                  applied_by AS "appliedBy"`,
        [
          ctx.organizationId,
          batchId,
          counts.accepted,
          counts.rejected,
          counts.duplicate,
          userId,
        ],
      );
      const result = applied[0];
      if (!result) throw new Error('L’application du lot d’import a échoué.');
      return {
        batch: result,
        createdTransactions: counts.accepted,
      };
    });
  }

  /**
   * Annule un lot encore en état `uploaded` ou `validated`.
   *
   * @param ctx Contexte Treasury validé.
   * @param batchId UUID du lot.
   * @returns Le lot après transition vers `cancelled`.
   * @throws NotFoundException si le lot est absent.
   * @throws ConflictException si son état interdit l'annulation.
   */
  async cancel(
    ctx: TreasuryContext,
    batchId: string,
  ): Promise<ImportBatchResponseDto> {
    const row = await this.queryOne<ImportBatchResponseDto>(
      ctx,
      `UPDATE import_batches
          SET status = 'cancelled'
        WHERE organization_id = $1 AND id = $2
          AND status IN ('uploaded', 'validated')
      RETURNING id, organization_id AS "organizationId", kind,
                source_document_id AS "sourceDocumentId",
                financial_account_id AS "financialAccountId", status,
                total_rows AS "totalRows", accepted_rows AS "acceptedRows",
                rejected_rows AS "rejectedRows", duplicate_rows AS "duplicateRows",
                error_summary AS "errorSummary", created_by AS "createdBy",
                created_at::text AS "createdAt", applied_at::text AS "appliedAt",
                applied_by AS "appliedBy"`,
      [ctx.organizationId, batchId],
    );
    if (row) return row;
    const existing = await this.findById(ctx, batchId);
    if (!existing) throw new NotFoundException('Lot d’import introuvable.');
    throw new ConflictException(
      'Seuls les lots non appliqués peuvent être annulés.',
    );
  }
}

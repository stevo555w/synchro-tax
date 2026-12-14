/**
 * Rôle : Cas d'usage « détecter les écritures potentiellement
 * dupliquées » — scanne les écritures d'une période, identifie les
 * groupes qui partagent `(kind, amount, party_id)` ET tombent à ±1
 * jour les uns des autres.
 *
 * **Séquence** :
 *   1. Valide `ctx.userId` + `ctx.organizationId` (guards).
 *   2. Charge l'utilisateur (`UsersRepository.findById`) et vérifie
 *      `status = 'active'`.
 *   3. `SELECT` toutes les écritures non-annulées de la période
 *      (`TenantContextRunner.run()` — raw SQL).
 *   4. Groupe en JS par `(kind, amount, partyId)` — O(n).
 *   5. Au sein de chaque groupe, trie par `entry_date` et clusterise
 *      les entrées consécutives à ±1 jour (JS — pas de transitivity
 *      forcée : A-B ≤ 1, B-C ≤ 1 n'implique PAS A-C ≤ 1).
 *   6. Filtre les clusters de taille ≥ `minOccurrences` (default 2).
 *   7. Mappe au DTO `DetectDuplicatesResponse`.
 *
 * ⚠️ **Exclusion `cancelled`** — une écriture annulée n'est jamais
 *    un doublon (elle a été remplacée ou invalidée). Le SELECT ajoute
 *    `status <> 'cancelled'`.
 *
 * ⚠️ **Périmètre de la période** — le SELECT filtre par
 *    `entry_date BETWEEN periodFrom AND periodTo`. Deux écritures
 *    identiques à J-1 et J+1 de la borne NE SONT PAS détectées (l'une
 *    est hors période). C'est volontaire : l'utilisateur demande
 *    "sur cette période", pas "autour de cette période".
 *
 * ⚠️ **Clustering à ±1 jour** — la sémantique est "consécutif dans
 *    la liste triée, écart ≤ 1 jour". Un cluster A-B-C où A et C sont
 *    à 3 jours d'écart mais B à 1 jour de chacun est inclus (B joue
 *    le rôle de pont). Un cluster A-C seul (2 jours d'écart) est
 *    exclu.
 *
 * ⚠️ **Pas de détection cross-`kind`** — un `income` et un `expense`
 *    de même montant ne sont PAS des doublons (l'un est une recette,
 *    l'autre une dépense — sémantique opposée). Le groupement par
 *    `kind` est stricte.
 *
 * ⚠️ **Pas de détection cross-devise** — V1 suppose que `amount` est
 *    dans la même devise (`currency`) car `v_monthly_cashflow` agrège
 *    par devise. Le groupement par devise implicite (via la
 *    représentation identique d'`amount` — NUMERIC → string) est
 *    approximatif. V2 : ajouter `currency` au groupement.
 *
 * ⚠️ **Pas de détection cross-partie** — `party_id IS NOT DISTINCT
 *    FROM` (NULL matche NULL). Deux écritures sans tiers (NULL) sont
 *    groupées ensemble SI les montants/kinds/dates matchent. Un tiers
 *    A et un tiers B (différents) ne sont jamais groupés.
 *
 * ⚠️ **Performance** — scanne toutes les écritures de la période
 *    (pas de LIMIT). Pour des orgs à fort volume (> 100k écritures),
 *    passer à un `EXISTS` self-join en SQL (le repo a
 *    `findPotentialDuplicates` pour cette approche). V1 préfère la
 *    simplicité + la flexibilité du clustering JS.
 *
 * ⚠️ **Pas d'audit** — pure lecture, aucun événement.
 *
 * Dépend de :
 *   - `../../../database/tenant-context.ts` (`TenantContextRunner`)
 *   - `../../auth/users/users.repository.ts` (`findById` — vérif
 *     user actif)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `zod`
 *
 * Ressources DB touchées : `accounting_entries` (SELECT)
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';
import type {
  DetectDuplicatesQuery,
  DetectDuplicatesResponseDto,
  DuplicateGroupResponse,
} from '../entries/accounting-entries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ══════════════════════════════════════════════════════════════════════════════

interface RawEntryRow {
  id: string;
  entryNumber: string;
  entryDate: string;
  amount: string;
  kind: 'income' | 'expense';
  currency: string;
  partyId: string | null;
  status: string;
  description: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class DetectDuplicatesUseCase {
  private readonly logger = new Logger(DetectDuplicatesUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Détecte les groupes d'écritures potentiellement dupliquées.
   *
   * @param ctx   Contexte requête (`userId` + `organizationId` requis)
   * @param query Période + `minOccurrences`
   * @returns `{ groups, totalGroups, totalEntries }`
   *
   * @throws InternalServerErrorException (500) si ctx incomplet
   * @throws NotFoundException (404) si user introuvable
   * @throws BadRequestException (400) si user non-actif
   */
  async execute(
    ctx: RequestContext,
    query: DetectDuplicatesQuery,
  ): Promise<DetectDuplicatesResponseDto> {
    // ── 1. Guards ────────────────────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'DetectDuplicatesUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'DetectDuplicatesUseCase : organizationId manquant ' +
          '(OrganizationGuard ?)',
      );
    }

    // ── 2. User actif ────────────────────────────────────────────────
    const user = await this.users.findById(ctx, ctx.userId);
    if (!user) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        detail: `Aucun utilisateur avec l’identifiant ${ctx.userId}.`,
        code: 'users.not_found',
      });
    }
    if (user.status !== 'active') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Utilisateur non actif',
        status: 400,
        detail:
          `L’utilisateur ${ctx.userId} est dans le statut « ` +
          `${user.status} ». Seuls les comptes « active » peuvent ` +
          `détecter des doublons.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Charge toutes les écritures de la période ─────────────────
    const rows = await this.runner.run(
      { userId: ctx.userId, organizationIds: ctx.organizationIds },
      async (q) => {
        const { rows: data } = await q.query<RawEntryRow>(
          `SELECT
             id::text             AS id,
             entry_number         AS "entryNumber",
             entry_date::text     AS "entryDate",
             amount::text         AS amount,
             kind::text           AS kind,
             currency,
             party_id::text       AS "partyId",
             status::text         AS status,
             description
           FROM accounting_entries
           WHERE organization_id = $1
             AND status <> 'cancelled'::entry_status
             AND entry_date >= $2::date
             AND entry_date <= $3::date
           ORDER BY entry_date ASC, id ASC`,
          [ctx.organizationId, query.periodFrom, query.periodTo],
        );
        return data;
      },
    );

    // ── 4. Groupe par (kind, amount, currency, partyId) ──────────────
    const bySignature = new Map<string, RawEntryRow[]>();
    for (const row of rows) {
      const key = `${row.kind}|${row.amount}|${row.currency}|${row.partyId ?? 'NULL'}`;
      const existing = bySignature.get(key);
      if (existing) existing.push(row);
      else bySignature.set(key, [row]);
    }

    // ── 5. Clusterise par proximité temporelle (±1 jour) ─────────────
    const groups: DuplicateGroupResponse[] = [];
    for (const signatureRows of bySignature.values()) {
      if (signatureRows.length < query.minOccurrences) continue;

      const clusters = this.clusterByDateProximity(
        signatureRows,
        query.minOccurrences,
      );

      for (const cluster of clusters) {
        const first = cluster[0];
        groups.push({
          kind: first.kind,
          amount: first.amount,
          currency: first.currency,
          partyId: first.partyId,
          count: cluster.length,
          entries: cluster.map((r) => ({
            id: r.id,
            entryNumber: r.entryNumber,
            entryDate: r.entryDate,
            status: r.status,
            description: r.description,
          })),
        });
      }
    }

    // ── 6. Tri final : clusters les plus gros d'abord, puis par date ─
    groups.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.entries[0].entryDate.localeCompare(b.entries[0].entryDate);
    });

    // ── 7. Compteurs ─────────────────────────────────────────────────
    const totalGroups = groups.length;
    const totalEntries = groups.reduce((sum, g) => sum + g.count, 0);

    this.logger.log(
      `Détection doublons (org=${ctx.organizationId}, ` +
        `${query.periodFrom} → ${query.periodTo}, ` +
        `${rows.length} écritures scannées, ${totalGroups} groupes, ` +
        `${totalEntries} écritures suspectes)`,
    );

    return { groups, totalGroups, totalEntries };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — clustering
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Regroupe des écritures triées par date en clusters consécutifs à
   * ±1 jour.
   *
   * ⚠️ **Pas de transitivité forcée** — A-B ≤ 1, B-C ≤ 1 n'implique
   *    PAS A-C ≤ 1. Le clustering est basé sur les écarts CONSÉCUTIFS :
   *    dès qu'un écart > 1 jour sépare deux entrées triées, on ferme
   *    le cluster courant et on en ouvre un nouveau.
   *
   * @param rows Tableau d'écritures (même signature), trié par
   *             `entryDate ASC`
   * @param minOccurrences Taille minimale du cluster pour le retourner
   * @returns Clusters éligibles
   */
  private clusterByDateProximity(
    rows: RawEntryRow[],
    minOccurrences: number,
  ): RawEntryRow[][] {
    const clusters: RawEntryRow[][] = [];
    if (rows.length === 0) return clusters;

    let current: RawEntryRow[] = [rows[0]];

    const flush = (): void => {
      if (current.length >= minOccurrences) {
        clusters.push(current);
      }
      current = [];
    };

    for (let i = 1; i < rows.length; i++) {
      const prevDate = parseIsoDate(rows[i - 1].entryDate);
      const currDate = parseIsoDate(rows[i].entryDate);
      const diffDays =
        (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24);

      if (diffDays <= 1) {
        current.push(rows[i]);
      } else {
        flush();
        current = [rows[i]];
      }
    }
    flush();

    return clusters;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Parse `YYYY-MM-DD` en `Date` UTC (minuit).
 *
 * ⚠️ **UTC** — le parsing natif `new Date('2026-01-15')` interprète
 *    la chaîne comme UTC. On garde cette sémantique pour être cohérent
 *    avec `entry_date` (type `date` SQL, pas de timezone).
 */
function parseIsoDate(s: string): Date {
  return new Date(`${s}T00:00:00Z`);
}

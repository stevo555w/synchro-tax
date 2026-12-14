/**
 * Rôle : Règles métier HTTP-facing de `document_sequences` — **LECTURE
 * SEULE** (`peek` uniquement). Le service est **volontairement
 * minimal** : il n'expose PAS `nextValue()` (mutation interne aux
 * use-cases) et ne fait QUE transformer `last_value` (ou `null`) en
 * `nextValue` (prochain numéro qui SERA alloué) pour la réponse HTTP.
 *
 * ⚠️ **PAS de `nextValue()` exposée** — l'incrément est
 *    **internal-only**. Les use-cases (`RecordEntryUseCase`,
 *    `CorrectEntryUseCase`, futurs `CreateInvoiceUseCase`) appellent
 *    `DocumentSequencesRepository.nextValue()` **directement**
 *    (convention use-case → repo). Aucune route HTTP ne déclenche
 *    d'incrément — c'est une décision de design : la numérotation est
 *    toujours consommée par un workflow métier (création d'écriture,
 *    facture…) qui a besoin d'atomicité transactionnelle avec
 *    d'autres INSERTs. Exposer `nextValue()` en HTTP ouvrirait la
 *    porte à des numéros orphelins (alloués mais jamais utilisés).
 *
 * ⚠️ **Transformation `lastValue` → `nextValue`** :
 *      - `lastValue === null` (aucune allocation encore) → `"1"`
 *        (le prochain `nextValue()` crée la ligne avec `last_value = 1`)
 *      - `lastValue === "N"` → `String(BigInt(N) + 1n)` = `"N+1"`
 *        (le prochain `nextValue()` incrémente à `N+1` et retourne
 *        `"N+1"`)
 *    **BigInt** — la valeur `N+1` est calculée en `bigint` (pas en
 *    `Number`), pour préserver la précision au-delà de
 *    `Number.MAX_SAFE_INTEGER` (2^53 − 1 ≈ 9e15). En pratique, un
 *    compteur annuel par org reste très loin de cette limite, mais
 *    la conversion coûte zéro et sécurise le contrat.
 *
 * ⚠️ **Prévisualisation, PAS de garantie** — entre le `peek()` (qui
 *    retourne `"43"`) et le `nextValue()` ultérieur (déclenché par
 *    une création), un autre utilisateur peut consommer `"43"`. Le
 *    client NE DOIT PAS persister cette valeur — c'est un affichage
 *    UI « prochain numéro prévu », pas un engagement. Documenté dans
 *    la JSDoc du DTO (`DocumentSequencePeekResponse`).
 *
 * ⚠️ **Jamais de 404** — `peek` sur une clé inexistante retourne
 *    `"1"` (pas 404). La vue métier « prévisualisation » n'a pas de
 *    notion de « ressource absente » : le prochain numéro SERA `"1"`.
 *    Le client ne peut PAS distinguer « clé jamais utilisée » de
 *    « clé utilisée avec lastValue=0 » (cas impossible via
 *    `nextValue()` qui commence toujours à `1`).
 *
 * ⚠️ **500 si `ctx.organizationId` absent** — bug de câblage
 *    (`SessionGuard` manquant). Le repo recevrait `null` pour
 *    `organizationId`, et la RLS ne poserait pas le filtre → 0 rows
 *    → retour `"1"` silencieux. On préfère échouer bruyamment (500)
 *    pour révéler le bug.
 *
 * ⚠️ **Aucun audit** — `peek` est une lecture pure, aucune mutation,
 *    aucun `audit_events`. Le client peut appeler `peek` en boucle
 *    sans saturer le trail d'audit.
 *
 * Dépend de :
 *   - `./document-sequences.repository.ts` (`peek`)
 *   - `./document-sequences.dto.ts` (`PeekSequenceQuery`,
 *     `DocumentSequencePeekResponse`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `document_sequences` (SELECT via repo).
 *
 * Migrations d'origine :
 *   - `0001_foundations` (table + fonction `next_sequence_value`)
 *   - `0003_organizations_access` (FK `organization_id`)
 *   - `0011_row_level_security` (RLS)
 */

import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  DocumentSequencePeekResponse,
  PeekSequenceQuery,
} from './document-sequences.dto';
import { DocumentSequencesRepository } from './document-sequences.repository';

@Injectable()
export class DocumentSequencesService {
  private readonly logger = new Logger(DocumentSequencesService.name);

  constructor(private readonly repo: DocumentSequencesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE SEULE — PEEK
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le **prochain numéro qui SERA alloué** par `nextValue()`
   * pour le triplet `(org, key, year)` de la query.
   *
   * ⚠️ **Pas d'incrément** — la ligne `document_sequences` n'est PAS
   *    modifiée. Le client peut appeler cette méthode en boucle sans
   *    consommer de numéro. C'est une simple prévisualisation.
   *
   * ⚠️ **`null` → `"1"`** — aucune ligne n'existe encore pour ce
   *    triplet : le prochain `nextValue()` créera la ligne avec
   *    `last_value = 1`. Le client voit `"1"`.
   *
   * ⚠️ **`N` → `N+1` (BigInt)** — `BigInt(N) + 1n` puis
   *    `toString()`, pour préserver la précision au-delà de 2^53.
   *
   * ⚠️ **Prévisualisation, PAS de garantie** — entre l'appel à
   *    `peek()` et le `nextValue()` ultérieur, un autre utilisateur
   *    peut consommer le numéro. Voir la JSDoc du DTO
   *    `DocumentSequencePeekResponse` pour le détail de la
   *    documentation client.
   *
   * @param ctx   Contexte requête (RLS + `organizationId` posé par le
   *              `SessionGuard`)
   * @param query `{ key, year }` validés par `PeekSequenceQuerySchema`
   * @returns `{ nextValue: string }` — prochain numéro allouable
   *          (`"1"` pour la première allocation)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug de câblage — `SessionGuard` manquant)
   */
  async peek(
    ctx: RequestContext,
    query: PeekSequenceQuery,
  ): Promise<DocumentSequencePeekResponse> {
    const organizationId = this.requireOrgId(ctx);

    const lastValue = await this.repo.peek(
      ctx,
      organizationId,
      query.key,
      query.year,
    );

    // null → première allocation → "1"
    // "N"  → prochaine allocation → "N+1" (BigInt, précision préservée)
    const nextValue =
      lastValue === null ? '1' : (BigInt(lastValue) + 1n).toString();

    this.logger.debug(
      `Peek séquence (org=${organizationId}, key=${query.key}, ` +
        `year=${query.year}) → last=${lastValue ?? '∅'}, ` +
        `next="${nextValue}"`,
    );

    return { nextValue };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par
   * `SessionGuard` (depuis `user_sessions.organization_id`). Son
   * absence est un bug de câblage (route sans session) → 500. Un
   * 500 bruyant est préférable à un retour silencieux `"1"` (0 rows
   * matchées sur `organization_id = NULL`).
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'DocumentSequencesService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par SessionGuard (session active).',
      );
    }
    return ctx.organizationId;
  }
}

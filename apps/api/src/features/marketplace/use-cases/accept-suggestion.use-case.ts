/**
 * Rôle : Cas d'usage « décider d'une suggestion de classification
 * produit ». Deux méthodes publiques qui partagent la même logique :
 *
 *   - `accept(ctx, id)` → `accepted=TRUE, accepted_at=now()`
 *   - `reject(ctx, id)` → `accepted=FALSE, accepted_at=now()`
 *
 * ⚠️ **Décision TERMINALE** — une suggestion ne peut être décidée
 *    qu'UNE fois. `SuggestionsRepository.accept()` et `.reject()`
 *    incluent `WHERE accepted IS NULL`, donc un second appel (même
 *    avec la même décision) retourne `null`. Le use-case distingue :
 *      - row retournée              → 200 (succès)
 *      - null + findById null       → **404 `suggestions.not_found`**
 *      - null + findById non-null   → **409 `suggestions.already_resolved`**
 *      - null + findById pending    → **409 `suggestions.race_condition`**
 *        (état impossible sauf bug repo — filet de sécurité)
 *
 * ⚠️ **Race condition** — deux appels concurrents (accept + reject)
 *    sur la même suggestion : le premier UPDATE `WHERE accepted IS
 *    NULL` réussit, le second affecte 0 ligne → null → findById montre
 *    `accepted IS NOT NULL` → 409. Pas de risque d'état inconsistant.
 *    Pas besoin de verrou explicite (le WHERE fait office de CAS).
 *
 * ⚠️ **RLS fait foi** — le use-case n'a AUCUN check cross-org explicite.
 *    Si la suggestion appartient à une autre organisation, `accept()` /
 *    `reject()` (RLS) retourne `null` comme si elle n'existait pas →
 *    404. Le client ne peut PAS deviner l'existence d'une suggestion
 *    d'une autre org (pas de fuite d'information — comportement
 *    strictement identique à un ID inexistant).
 *
 * ⚠️ **`ctx.userId` — vérif mais pas de persistance** — le use-case
 *    vérifie que l'utilisateur est `active` (defense-in-depth, comme
 *    `SuggestProductTypeUseCase`). Mais la décision ne porte PAS
 *    `accepted_by` en base (le schéma `product_type_suggestions`
 *    n'a pas cette colonne en V1). L'audit trail de « qui a décidé »
 *    passera par `audit_events` (V2, hors scope).
 *
 * ⚠️ **Réponse — SuggestionResponse complet** — on renvoie la row
 *    dans son état final (accepted + acceptedAt renseignés, tous les
 *    champs input inchangés). Le client peut afficher immédiatement
 *    le détail « décision enregistrée » sans re-fetch.
 *
 * ⚠️ **Pas d'audit `audit_events` en V1** — la décision elle-même est
 *    un événement tracé (UPDATE atomique sur `accepted`/`accepted_at`).
 *    Un audit `marketplace.suggestion_accepted` / `.rejected` avec
 *    metadata `{ previousAccepted, newAccepted, decidedBy }` est prévu
 *    V2.
 *
 * Dépend de :
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../auth/users/users.repository.ts` (`UsersRepository` —
 *     vérif user actif)
 *   - `../suggestions/suggestions.repository.ts` (`accept`, `reject`,
 *     `findById`)
 *   - `../suggestions/suggestions.dto.ts` (`SuggestionResponse`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT — vérif user actif)
 *   - `product_type_suggestions` (SELECT + UPDATE)
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create)
 *   - `0021_rls_supabase_hardening` (RLS)
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';
import type { SuggestionResponse } from '../suggestions/suggestions.dto';
import { SuggestionsRepository } from '../suggestions/suggestions.repository';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Forme minimale d'une row `SuggestionRow` nécessaire au mapper
 * `toSuggestionResponse`. Évite d'importer le type complet depuis le
 * repo (couplage faible, projection explicite).
 */
interface SuggestionRowLike {
  id: string;
  organizationId: string;
  inputText: string;
  inputImages: string[];
  suggestedTypeCode: string | null;
  suggestedAttributes: Record<string, unknown>;
  confidence: string | null;
  accepted: boolean | null;
  acceptedAt: Date | null;
  createdBy: string;
  createdAt: Date;
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Mapper `SuggestionRow → SuggestionResponse` (DTO OpenAPI).
 *
 * ⚠️ Duplication volontaire du mapper porté par
 *    `SuggestProductTypeUseCase.toSuggestionResponse` (privé dans
 *    l'autre use-case). La factorisation viendra en Vague 4 avec
 *    `SuggestionsService.toResponse`. En attendant, chaque use-case
 *    reste autonome (pas de dépendance inter-use-case).
 *
 * ⚠️ **Dates sérialisées en ISO** — `Date → string` via
 *    `.toISOString()`. `null` préservé. Le client reçoit toujours du
 *    string ou du null (jamais de Date sérialisée implicitement).
 */
function toSuggestionResponse(row: SuggestionRowLike): SuggestionResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    inputText: row.inputText,
    inputImages: row.inputImages,
    suggestedTypeCode: row.suggestedTypeCode,
    suggestedAttributes: row.suggestedAttributes,
    confidence: row.confidence,
    accepted: row.accepted,
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class AcceptSuggestionUseCase {
  private readonly logger = new Logger(AcceptSuggestionUseCase.name);

  /**
   * @param suggestions Repository des suggestions (`accept`, `reject`,
   *                    `findById` — 3 méthodes utilisées).
   * @param users       Repository utilisateurs (vérif `status='active'`).
   */
  constructor(
    private readonly suggestions: SuggestionsRepository,
    private readonly users: UsersRepository,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // MÉTHODES PUBLIQUES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Accepte une suggestion (`accepted=TRUE, accepted_at=now()`).
   *
   * @param ctx          Contexte requête (`userId` + `organizationId`
   *                     requis — posés par `SessionGuard` +
   *                     `OrganizationGuard`).
   * @param suggestionId UUID de la suggestion à accepter.
   * @returns La suggestion dans son état final (accepted=true).
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` manquant (bug câblage guards).
   * @throws NotFoundException (404) si l'utilisateur est introuvable.
   * @throws BadRequestException (400) si l'utilisateur n'est pas `active`.
   * @throws NotFoundException (404) si la suggestion est introuvable.
   * @throws ConflictException (409) si la suggestion est déjà résolue.
   */
  async accept(
    ctx: RequestContext,
    suggestionId: string,
  ): Promise<SuggestionResponse> {
    return this.decide(ctx, suggestionId, true);
  }

  /**
   * Refuse une suggestion (`accepted=FALSE, accepted_at=now()`).
   *
   * @param ctx          Contexte requête (`userId` + `organizationId`
   *                     requis).
   * @param suggestionId UUID de la suggestion à refuser.
   * @returns La suggestion dans son état final (accepted=false).
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` manquant.
   * @throws NotFoundException (404) si l'utilisateur est introuvable.
   * @throws BadRequestException (400) si l'utilisateur n'est pas `active`.
   * @throws NotFoundException (404) si la suggestion est introuvable.
   * @throws ConflictException (409) si la suggestion est déjà résolue.
   */
  async reject(
    ctx: RequestContext,
    suggestionId: string,
  ): Promise<SuggestionResponse> {
    return this.decide(ctx, suggestionId, false);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — logique partagée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Logique partagée `accept` / `reject`.
   *
   * **Stratégie d'erreur — UPDATE d'abord, puis `findById` de
   * diagnostic** — évite un SELECT systématique sur le happy path
   * (1 seul round-trip SQL en succès) :
   *
   *   1. UPDATE `WHERE accepted IS NULL` (atomique, CAS-style).
   *   2. Si row retournée → 200 (happy path).
   *   3. Sinon (0 ligne affectée) → `findById` pour distinguer :
   *      - row absente                    → 404 (`not_found`)
   *      - row présente + accepted non-null → 409 (`already_resolved`)
   *      - row présente + accepted null   → 409 (`race_condition`,
   *        impossible sauf bug repo)
   *
   * ⚠️ **Pourquoi pas `findById` d'abord ?** — le happy path est le
   *    cas dominant (l'admin clique « accepter » une fois). Faire un
   *    SELECT préalable doublerait le coût sur 99 % des appels. Le
   *    UPDATE CAS-style échoue naturellement en cas de conflit, et le
   *    `findById` de diagnostic ne tourne qu'en cas d'échec.
   *
   * ⚠️ **Vérif user actif en début** — cohérent avec
   *    `SuggestProductTypeUseCase`. Empêche un utilisateur suspendu
   *    de décider une suggestion (il ne devrait même pas pouvoir
   *    appeler l'endpoint, mais defense-in-depth).
   */
  private async decide(
    ctx: RequestContext,
    suggestionId: string,
    accepted: boolean,
  ): Promise<SuggestionResponse> {
    // ── 1. Garde-fous contexte ──────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'AcceptSuggestionUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'AcceptSuggestionUseCase : organizationId manquant ' +
          '(OrganizationGuard ?)',
      );
    }

    // Contexte tenant « propre » pour les repositories (RLS).
    const tenantCtx: TenantContext = {
      userId: ctx.userId,
      organizationIds: ctx.organizationIds,
    };

    // ── 2. Vérif utilisateur actif (defense-in-depth) ───────────────
    const user = await this.users.findById(tenantCtx, ctx.userId);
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
          `décider d’une suggestion.`,
        code: 'users.not_active',
      });
    }

    // ── 3. UPDATE atomique — `WHERE accepted IS NULL` (garde idempotence)
    const updated = accepted
      ? await this.suggestions.accept(tenantCtx, suggestionId)
      : await this.suggestions.reject(tenantCtx, suggestionId);

    if (updated) {
      this.logger.log(
        `Suggestion ${accepted ? 'acceptée' : 'refusée'} ` +
          `(id=${updated.id}, org=${updated.organizationId}, ` +
          `user=${ctx.userId})`,
      );
      return toSuggestionResponse(updated);
    }

    // ── 4. UPDATE a affecté 0 ligne — diagnostic ────────────────────
    const existing = await this.suggestions.findById(tenantCtx, suggestionId);

    // 4a. Row absente (ou RLS bloque → identique à inexistante)
    if (!existing) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Suggestion introuvable',
        status: 404,
        detail:
          `Aucune suggestion avec l’identifiant ${suggestionId} ` +
          `pour cette organisation.`,
        code: 'suggestions.not_found',
      });
    }

    // 4b. Décision déjà prise — terminal
    if (existing.accepted !== null) {
      const decidedAt = existing.acceptedAt
        ? existing.acceptedAt.toISOString()
        : '?';
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Suggestion déjà résolue',
        status: 409,
        detail:
          `La suggestion ${suggestionId} a déjà été ` +
          `${existing.accepted ? 'acceptée' : 'refusée'} ` +
          `le ${decidedAt}. Créez une nouvelle suggestion pour ` +
          `changer d’avis.`,
        code: 'suggestions.already_resolved',
      });
    }

    // 4c. État incohérent — ne devrait jamais arriver (bug repo)
    this.logger.error(
      `Race condition impossible sur suggestion ${suggestionId} : ` +
        `UPDATE a affecté 0 ligne mais findById montre accepted IS NULL. ` +
        `Vérifier la requête accept/reject du repo.`,
    );
    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Suggestion modifiée entre-temps',
      status: 409,
      detail:
        `La suggestion ${suggestionId} a été modifiée entre-temps. ` +
        `Rechargez et réessayez.`,
      code: 'suggestions.race_condition',
    });
  }
}

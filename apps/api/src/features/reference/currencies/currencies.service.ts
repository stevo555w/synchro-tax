/**
 * Rôle : Règles métier du référentiel `currencies` (feature reference).
 * Aucune requête SQL ici — tout est délégué à `CurrenciesRepository`.
 *
 * ⚠️ **Table globale plateforme-managed** :
 *    - La lecture est ouverte à tout utilisateur authentifié (référentiel
 *      public — utilisé par les formulaires d'inscription, les factures,
 *      les conversions FX).
 *    - Les **écritures** (create / update / delete) sont réservées aux
 *      admins plateforme via `PlatformRoleGuard` (local `@UseGuards`) au
 *      niveau du contrôleur. La RLS de `currencies` (policy
 *      `currencies_platform_admin_write`) refuse l'écriture si
 *      `app.user_id()` n'a pas de rôle plateforme actif →
 *      `42501 insufficient_privilege` → **403** mappé par le filtre.
 *
 * ⚠️ **Module extensible** — seule `XAF` est seedée (`0004_reference_data`
 *    + D-019 : FCFA uniquement au lancement), mais de nouvelles devises
 *    peuvent être ajoutées via l'API admin (EUR, USD, GBP, XOF…) pour
 *    les paiements internationaux, les imports comptables, ou l'expansion
 *    vers d'autres zones monétaires.
 *
 * ⚠️ **Aucun `requireOrgId`** — cette table n'est PAS org-scoped
 *    (`ctx.organizationId` est `null` sur les routes `/reference/*`).
 *    Le `ctx.userId` suffit : il est lu par la RLS pour la policy
 *    admin plateforme. Une absence de `userId` (bug de câblage
 *    `SessionGuard`) serait rejetée par la RLS (42501 → 403), pas par
 *    un pré-check applicatif. Le service ne fait PAS de vérification
 *    explicite de `ctx.userId`.
 *
 * ⚠️ **`is_enabled` défaut DB `TRUE`** — contrairement à `countries`
 *    (`FALSE`). Une devise créée est **immédiatement activée** — elle
 *    est sélectionnable dans les formulaires (register, create-org,
 *    create-invoice…). Pour la désactiver, `PATCH { isEnabled: false }`.
 *    Justification métier : une devise sans historique (fraîchement
 *    créée) peut être activée sans risque — contrairement à un pays qui
 *    doit être validé administrativement avant d'apparaître dans le
 *    tunnel d'inscription.
 *
 * ⚠️ **`minorUnit` (0–4)** — nombre de décimales pour l'arrondi après
 *    conversion (`0` XAF/XOF, `2` EUR/USD, `3` BHD/KWD, `4` CLF).
 *    Utilisé par `ConvertAmountUseCase.convertWithRate()`. La valeur
 *    est immuable dans la pratique (alignée sur ISO 4217) mais
 *    modifiable via `PATCH` pour corriger une erreur de saisie.
 *
 * ⚠️ **Conventions de retour** :
 *    - `findByCode` → `CurrencyResponse` (404 si absent)
 *    - `list` → `{ items, nextCursor }` (jamais de throw — liste vide OK)
 *    - `listEnabled` → `CurrencyResponse[]` (jamais de throw — tableau
 *      vide OK, le frontend affiche « aucune devise activée » si
 *      nécessaire)
 *    - `create` → `CurrencyResponse` (le repo jette 23505 → 409 si
 *      conflit — pas de pré-check applicatif, la DB est la source de
 *      vérité)
 *    - `update` → `CurrencyResponse` (404 si absent)
 *    - `delete` → `void` (404 si absent, 409 si FK bloque — le
 *      contrôleur fera `@HttpCode(204)`)
 *
 * ⚠️ **Mapping `toResponse`** — passage explicite champ par champ de
 *    `CurrenciesRow` vers `CurrencyResponse` (4 colonnes). Le mapping
 *    explicite (pas un spread) garantit que tout changement futur du
 *    DTO de réponse casse la compilation avant la prod.
 *
 * Dépend de :
 *   - `./currencies.repository.ts` (`findByCode`, `list`, `listEnabled`,
 *     `create`, `update`, `delete`)
 *   - `./currencies.dto.ts` (`CurrencyResponse`,
 *     `ListCurrenciesResponseDto`, `ListCurrenciesQuery`,
 *     `CreateCurrencyDto`, `UpdateCurrencyDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext` — porte `userId` pour la RLS)
 *
 * Ressources DB touchées : `currencies` (via repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateCurrencyDto,
  CurrencyResponse,
  ListCurrenciesQuery,
  ListCurrenciesResponseDto,
  UpdateCurrencyDto,
} from './currencies.dto';
import {
  CurrenciesRepository,
  type CurrenciesRow,
} from './currencies.repository';

@Injectable()
export class CurrenciesService {
  private readonly logger = new Logger(CurrenciesService.name);

  constructor(private readonly repo: CurrenciesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une devise par son code ISO 4217 alpha-3.
   *
   * Utilisé par `GET /reference/currencies/:code` (SessionGuard-only),
   * et par les validateurs de devise :
   *   - `CreateOrganizationUseCase` (vérifie `baseCurrency` active)
   *   - `ConvertAmountUseCase` (récupère `minorUnit` pour l'arrondi)
   *   - Formulaire de facture (vérifie la devise avant création)
   *
   * ⚠️ **Pas de vérification `isEnabled`** ici — un admin peut vouloir
   *    consulter une devise désactivée (historique, debug). L'appelant
   *    qui a besoin de restreindre aux devises activées doit soit
   *    filtrer côté service (`listEnabled`), soit vérifier
   *    `response.isEnabled` explicitement.
   *
   * @param ctx  Contexte tenant (RLS — `userId` requis pour la policy
   *             SELECT des devises, même publiques — la policy est
   *             `USING (TRUE)` mais documentée pour l'audit)
   * @param code Code ISO 4217 alpha-3 (3 lettres majuscules, ex. `XAF`)
   * @returns Le DTO complet de la devise
   *
   * @throws NotFoundException (404, `currencies.not_found`) si le code
   *         n'existe pas dans `currencies`
   */
  async findByCode(
    ctx: RequestContext,
    code: string,
  ): Promise<CurrencyResponse> {
    const row = await this.repo.findByCode(ctx, code);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtre (admin ou public authentifié).
   *
   * Filtres :
   *   - `isEnabled` — devise activée
   *   - `q` — recherche insensible à la casse sur le code et le nom
   *
   * Tri : `code ASC` (curseur keyset = dernier `code`).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide (pas de
   *    404). Le frontend affiche « aucune devise ne correspond aux
   *    filtres » si `items.length === 0`.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod au contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière
   *          page (ou si la page est vide)
   */
  async list(
    ctx: RequestContext,
    query: ListCurrenciesQuery,
  ): Promise<ListCurrenciesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste des devises **activées** (`is_enabled = TRUE`), triées par
   * `code ASC`.
   *
   * Utilisé par les endpoints publics (`GET /reference/currencies/enabled`)
   * et par les validateurs de devise (register, create-organization,
   * `ConvertAmountUseCase`). Une devise désactivée ne peut pas être
   * choisie pour une nouvelle facture ou un nouveau compte.
   *
   * Pas de pagination — un référentiel devise activé < 50 lignes.
   *
   * ⚠️ **Aucun throw** — un tableau vide est un résultat valide (pas de
   *    devise activée — config error côté admin, mais pas 404).
   *
   * @param ctx Contexte tenant
   * @returns Tableau de DTOs (vide si aucune devise activée)
   */
  async listEnabled(ctx: RequestContext): Promise<CurrencyResponse[]> {
    const rows = await this.repo.listEnabled(ctx);
    return rows.map((r) => this.toResponse(r));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme uniquement — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle devise.
   *
   * ⚠️ **Conflits DB gérés par le filtre global** (pas de pré-check
   *    applicatif — la DB est la source de vérité) :
   *    - `code` déjà existant → SQLSTATE 23505 → **409 Conflict**
   *    - `code` ne respecte pas ISO 4217 → Zod a déjà validé (400)
   *    - `minorUnit` hors 0–4 → Zod a déjà validé (400)
   *
   * ⚠️ **Défauts du DTO Zod appliqués** — `isEnabled` a `default(true)`
   *    dans `CreateCurrencySchema`. Une devise créée est **immédiatement
   *    activée** (contrairement à `countries` où `isEnabled` défaut
   *    `false`). Un admin qui veut créer une devise désactivée
   *    (préparer une migration future) passe `isEnabled: false`
   *    explicitement.
   *
   * @param ctx   Contexte tenant — `userId` requis pour la policy
   *              `currencies_platform_admin_write` (sinon 42501 → 403)
   * @param input Champs validés par `CreateCurrencySchema`
   * @returns Le DTO de la devise créée
   *
   * @throws ConflictException (409) si `code` existe déjà (SQLSTATE
   *         23505 mappé par le filtre global)
   * @throws ForbiddenException (403) si l'appelant n'a pas de rôle
   *         plateforme actif (42501 mappé par le filtre global)
   */
  async create(
    ctx: RequestContext,
    input: CreateCurrencyDto,
  ): Promise<CurrencyResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Devise créée (code=${row.code}, name=${row.name}, ` +
        `minorUnit=${row.minorUnit}, enabled=${row.isEnabled}, ` +
        `by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement une devise (patch).
   *
   * ⚠️ **`code` immuable** — exclu du `UpdateCurrencyDto` par
   *    construction. Le client ne peut pas changer la PK d'une devise
   *    existante (des `accounting_entries.currency`,
   *    `invoices.currency`, `exchange_rates.base_currency` la
   *    référencent). Pour changer un code, supprimer + recréer — ce
   *    qui échouera si la devise est référencée (409).
   *
   * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
   *    retourne l'état courant SANS exécuter d'UPDATE inutile
   *    (sémantique PATCH idempotente).
   *
   * ⚠️ **`minorUnit` modifiable** — permet de corriger une erreur de
   *    saisie (rare, car ISO 4217 est stable). Attention : les montants
   *    historiques conservent leur arrondi d'origine (pas de re-calcul
   *    rétroactif — la modification n'affecte que les futures
   *    conversions).
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code ISO 4217 de la devise à modifier (PK, 3 lettres
   *             majuscules)
   * @param dto  Champs à modifier (validés par `UpdateCurrencySchema`)
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404, `currencies.not_found`) si le code
   *         n'existe pas
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async update(
    ctx: RequestContext,
    code: string,
    dto: UpdateCurrencyDto,
  ): Promise<CurrencyResponse> {
    const row = await this.repo.update(ctx, code, dto);
    if (!row) throw this.notFound();
    this.logger.log(`Devise mise à jour (code=${code}, by=${ctx.userId})`);
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement une devise (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si la devise est référencée par au moins une
   *    ligne des tables suivantes, le DELETE échoue avec SQLSTATE
   *    23503 → **409 Conflict** via le filtre global :
   *    - `organizations.base_currency`
   *    - `exchange_rates.base_currency` / `quote_currency`
   *    - `accounting_entries.currency`
   *    - `invoices.currency`
   *    - `invoice_payments.currency`
   *    - `catalog_items.currency`
   *    - `customer_advances.currency`
   *    - `payment_attempts.currency`
   *    - `payment_receipts.currency`
   *    - `tax_calculations.currency`
   *    - `payroll_runs.currency`
   *    - `journal_entries.currency`
   *    - `journal_lines.original_currency`
   *    - `financial_accounts.currency`
   *    - `account_transactions.currency`
   *    - `integration_plans.price_currency`
   *    - `app_plans.currency`
   *
   *    En pratique, `XAF` et `EUR` sont référencées par défaut (seed) —
   *    leur suppression est impossible. Seules les devises jamais
   *    utilisées (ajout par erreur) peuvent être hard-deleted.
   *
   * ⚠️ **Préférer `update({ isEnabled: false })`** pour "retirer" une
   *    devise d'usage (soft-disable). Le hard DELETE n'est utile que
   *    pour les devises jamais utilisées.
   *
   * ⚠️ **Aucun retour de body** — `void` (204 No Content au contrôleur).
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code ISO 4217 de la devise à supprimer (PK)
   *
   * @throws NotFoundException (404, `currencies.not_found`) si le code
   *         n'existe pas
   * @throws ConflictException (409) si la devise est référencée
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async delete(ctx: RequestContext, code: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, code);
    if (!deleted) throw this.notFound();
    this.logger.log(`Devise supprimée (code=${code}, by=${ctx.userId})`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de devise.
   * Centralisé pour ne pas dupliquer le format ProblemDetails entre
   * `findByCode`, `update` et `delete`.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Devise introuvable',
      status: 404,
      detail:
        'Aucune devise ne correspond à ce code ISO 4217. Utiliser GET ' +
        '/reference/currencies pour la liste complète.',
      code: 'currencies.not_found',
    });
  }

  /**
   * Mapping exhaustif `CurrenciesRow → CurrencyResponse`.
   *
   * Aucune colonne sensible sur cette table (référentiel public). Le
   * mapping est explicite (4 champs) pour garantir la type safety et
   * la cohérence avec les autres services du module.
   *
   * ⚠️ `minorUnit` reste un `number` (pas de cast string) — c'est un
   *    `smallint` PG sérialisé en `number` par le driver. Utilisé tel
   *    quel par `ConvertAmountUseCase` (`Math.pow(10, minorUnit)`).
   */
  private toResponse(row: CurrenciesRow): CurrencyResponse {
    return {
      code: row.code,
      name: row.name,
      minorUnit: row.minorUnit,
      isEnabled: row.isEnabled,
    };
  }
}

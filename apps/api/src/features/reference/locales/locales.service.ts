/**
 * Rôle : Règles métier du référentiel `locales` (feature reference).
 * Aucune requête SQL ici — tout est délégué à `LocalesRepository`.
 *
 * ⚠️ **TOUS les endpoints sont `@Public()`** — c'est la particularité
 *    critique de cette table par rapport aux autres référentiels :
 *    - **Lecture** : `@Public()` sur TOUTES les routes
 *      (`GET /locales`, `GET /locales/enabled`, `GET /locales/:code`).
 *      Les pages de login et d'inscription doivent lister les langues
 *      disponibles AVANT qu'un utilisateur n'ait une session. Un
 *      anonyme non authentifié peut donc lire la liste.
 *    - **Écriture** : `PlatformRoleGuard` (local `@UseGuards`) au
 *      niveau du contrôleur. La RLS de `locales` (policy
 *      `locales_platform_admin_write`) refuse l'écriture si
 *      `app.user_id()` n'a pas de rôle plateforme actif →
 *      `42501 insufficient_privilege` → **403** mappé par le filtre.
 *    Conséquence côté service : `ctx.userId` peut être `null` en
 *    lecture publique (aucune vérification n'est faite) et reste
 *    requis en écriture (rejeté par la RLS si null).
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id`.
 *    Aucun `requireOrgId` — `ctx.organizationId` est `null` sur les
 *    routes `/reference/*`.
 *
 * ⚠️ **Module extensible** — 5 locales seedées (`fr`, `en`, `es`,
 *    `pt`, `ar` — `0004_reference_data`), mais de nouvelles locales
 *    peuvent être ajoutées via l'API admin (swahili, haoussa, etc.)
 *    pour l'expansion linguistique future.
 *
 * ⚠️ **`is_enabled` défaut DB `TRUE`** — une locale créée est
 *    **immédiatement activée**. Elle apparaît dans le sélecteur de
 *    langue du login/register au prochain chargement. Pour la retirer
 *    du sélecteur, `PATCH { isEnabled: false }`.
 *
 * ⚠️ **`logo_url` nullable** — permet de représenter la locale par un
 *    drapeau stylisé (icône SVG). `null` si aucun drapeau fourni
 *    (affichage texte seul). Contrainte DB : URL HTTPS uniquement
 *    (`locales_logo_url_check` → `^https://`).
 *
 * ⚠️ **`is_rtl` boolean** — direction d'écriture droite-à-gauche
 *    (arabe, hébreu, persan). Utilisé par le frontend pour basculer
 *    `dir="rtl"` sur la page HTML. **Pas de validation croisée** —
 *    `ar` n'est pas forcé à `isRtl: true` par la DB (le champ est
 *    piloté par l'admin). Un `PATCH { isRtl: true }` sur `fr` serait
 *    accepté (pas de CHECK DB).
 *
 * ⚠️ **Conventions de retour** — identiques aux autres services du
 *    module :
 *    - `findByCode` → `LocaleResponse` (404 si absent)
 *    - `list` → `{ items, nextCursor }` (jamais de throw)
 *    - `listEnabled` → `LocaleResponse[]` (jamais de throw)
 *    - `create` → `LocaleResponse` (le repo jette 23505 → 409 si
 *      conflit — pas de pré-check applicatif)
 *    - `update` → `LocaleResponse` (404 si absent)
 *    - `delete` → `void` (404 si absent, 409 si FK bloque — le
 *      contrôleur fera `@HttpCode(204)`)
 *
 * ⚠️ **Mapping `toResponse`** — passage explicite champ par champ de
 *    `LocalesRow` vers `LocaleResponse` (5 colonnes). `logoUrl` peut
 *    être `null` — préservé tel quel (pas de `?? ''` qui
 *    convertirait en string vide, sémantique différente pour le
 *    frontend).
 *
 * Dépend de :
 *   - `./locales.repository.ts` (`findByCode`, `list`, `listEnabled`,
 *     `create`, `update`, `delete`)
 *   - `./locales.dto.ts` (`LocaleResponse`,
 *     `ListLocalesResponseDto`, `ListLocalesQuery`,
 *     `CreateLocaleDto`, `UpdateLocaleDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext` — porte `userId` pour la RLS)
 *
 * Ressources DB touchées : `locales` (via repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateLocaleDto,
  ListLocalesQuery,
  ListLocalesResponseDto,
  LocaleResponse,
  UpdateLocaleDto,
} from './locales.dto';
import { LocalesRepository, type LocalesRow } from './locales.repository';

@Injectable()
export class LocalesService {
  private readonly logger = new Logger(LocalesService.name);

  constructor(private readonly repo: LocalesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE (toutes `@Public()` au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une locale par son code ISO 639.
   *
   * Utilisé par `GET /locales/:code` (`@Public()` — un client anonyme
   * peut consulter une locale spécifique avant login).
   *
   * ⚠️ **`ctx.userId` peut être `null`** — cette méthode est appelée
   *    sur une route publique, `SessionGuard` n'est PAS actif. Le
   *    service ne fait aucun check de `userId` (la policy SELECT de
   *    `locales` est `USING (TRUE)`).
   *
   * ⚠️ **Pas de vérification `isEnabled`** — une locale désactivée
   *    reste lisible (historique, debug). Un client qui veut
   *    restreindre aux locales activées utilise `listEnabled()` ou
   *    vérifie `response.isEnabled` explicitement.
   *
   * @param ctx  Contexte tenant (RLS — `userId` non requis)
   * @param code Code ISO 639 (2–3 lettres minuscules, ex. `fr`, `ar`,
   *             `swa`)
   * @returns Le DTO complet de la locale
   *
   * @throws NotFoundException (404, `locales.not_found`) si le code
   *         n'existe pas dans `locales`
   */
  async findByCode(ctx: RequestContext, code: string): Promise<LocaleResponse> {
    const row = await this.repo.findByCode(ctx, code);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres (public — `@Public()` au contrôleur).
   *
   * Filtres :
   *   - `isEnabled` — locale activée
   *   - `isRtl` — locales à écriture droite-à-gauche
   *   - `q` — recherche insensible à la casse sur le code et le nom
   *
   * Tri : `code ASC` (curseur keyset = dernier `code`).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide (pas de
   *    404).
   *
   * ⚠️ **Utilisé par les pages publiques** — le frontend de login et
   *    register affiche le sélecteur de langue en appelant
   *    `GET /locales?isEnabled=true` (ou `/locales/enabled` qui est
   *    plus simple).
   *
   * @param ctx   Contexte tenant (peut être anonymous)
   * @param query Filtres + pagination (validés par Zod au contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière
   *          page (ou si la page est vide)
   */
  async list(
    ctx: RequestContext,
    query: ListLocalesQuery,
  ): Promise<ListLocalesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste des locales **activées** (`is_enabled = TRUE`), triées par
   * `code ASC`.
   *
   * **Endpoint critique** : `GET /locales/enabled` (`@Public()`) est
   * appelé par le frontend AVANT login pour peupler le sélecteur de
   * langue. Un utilisateur qui arrive sur la page de connexion voit
   * la liste des langues disponibles AVANT toute authentification.
   *
   * Pas de pagination — un référentiel locale activé < 20 lignes.
   *
   * ⚠️ **Aucun throw** — un tableau vide est un résultat valide (pas
   *    de locale activée — config error côté admin, mais pas 404).
   *
   * @param ctx Contexte tenant (peut être anonymous)
   * @returns Tableau de DTOs (vide si aucune locale activée)
   */
  async listEnabled(ctx: RequestContext): Promise<LocaleResponse[]> {
    const rows = await this.repo.listEnabled(ctx);
    return rows.map((r) => this.toResponse(r));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme uniquement — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle locale.
   *
   * ⚠️ **Conflits DB gérés par le filtre global** :
   *    - `code` déjà existant → SQLSTATE 23505 → **409 Conflict**
   *    - `code` ne respecte pas ISO 639 → Zod a déjà validé (400)
   *    - `logoUrl` non HTTPS → Zod a déjà validé (400)
   *
   * ⚠️ **Défauts du DTO Zod appliqués** :
   *    - `isRtl` → `default(false)` — une nouvelle locale est LTR par
   *      défaut. Pour l'arabe, passer explicitement `isRtl: true`.
   *    - `isEnabled` → `default(true)` — une locale créée est
   *      **immédiatement sélectionnable** sur la page de login.
   *
   * @param ctx   Contexte tenant — `userId` requis pour la policy
   *              `locales_platform_admin_write` (sinon 42501 → 403)
   * @param input Champs validés par `CreateLocaleSchema`
   * @returns Le DTO de la locale créée
   *
   * @throws ConflictException (409) si `code` existe déjà (SQLSTATE
   *         23505 mappé par le filtre global)
   * @throws ForbiddenException (403) si l'appelant n'a pas de rôle
   *         plateforme actif (42501 mappé par le filtre global)
   */
  async create(
    ctx: RequestContext,
    input: CreateLocaleDto,
  ): Promise<LocaleResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Locale créée (code=${row.code}, name=${row.name}, ` +
        `rtl=${row.isRtl}, enabled=${row.isEnabled}, ` +
        `by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement une locale (patch).
   *
   * ⚠️ **`code` immuable** — exclu du `UpdateLocaleDto` par
   *    construction. Le client ne peut pas changer la PK d'une locale
   *    existante (`users.locale`, `countries.default_locale`,
   *    `message_templates.locale` la référencent). Pour changer un
   *    code, supprimer + recréer.
   *
   * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
   *    retourne l'état courant SANS exécuter d'UPDATE inutile
   *    (sémantique PATCH idempotente).
   *
   * ⚠️ **`logoUrl: null`** — passer `null` explicitement retire le
   *    drapeau (affichage texte seul côté frontend). Attention : un
   *    client qui envoie un body sans `logoUrl` ne le supprime PAS
   *    (patch partiel — `logoUrl` reste inchangé).
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code ISO 639 de la locale à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdateLocaleSchema`)
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404, `locales.not_found`) si le code
   *         n'existe pas
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async update(
    ctx: RequestContext,
    code: string,
    dto: UpdateLocaleDto,
  ): Promise<LocaleResponse> {
    const row = await this.repo.update(ctx, code, dto);
    if (!row) throw this.notFound();
    this.logger.log(`Locale mise à jour (code=${code}, by=${ctx.userId})`);
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement une locale (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si la locale est référencée par au moins une
   *    ligne des tables suivantes, le DELETE échoue avec SQLSTATE
   *    23503 → **409 Conflict** via le filtre global :
   *    - `users.locale` (chaque utilisateur a une locale)
   *    - `countries.default_locale`
   *    - `message_templates.locale`
   *
   *    En pratique, `fr` et `en` sont référencées par défaut (tous les
   *    utilisateurs, tous les pays seedés) — leur suppression est
   *    impossible. Seules les locales jamais utilisées peuvent être
   *    hard-deleted.
   *
   * ⚠️ **Préférer `update({ isEnabled: false })`** pour "retirer" une
   *    locale d'usage (soft-disable — la locale disparaît du sélecteur
   *    de langue public, mais reste visible sur les profils existants).
   *
   * ⚠️ **Aucun retour de body** — `void` (204 No Content au contrôleur).
   *
   * @param ctx  Contexte tenant — `userId` requis (policy admin)
   * @param code Code ISO 639 de la locale à supprimer (PK)
   *
   * @throws NotFoundException (404, `locales.not_found`) si le code
   *         n'existe pas
   * @throws ConflictException (409) si la locale est référencée
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   */
  async delete(ctx: RequestContext, code: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, code);
    if (!deleted) throw this.notFound();
    this.logger.log(`Locale supprimée (code=${code}, by=${ctx.userId})`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de locale.
   * Centralisé pour ne pas dupliquer le format ProblemDetails entre
   * `findByCode`, `update` et `delete`.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Locale introuvable',
      status: 404,
      detail:
        'Aucune locale ne correspond à ce code ISO 639. Utiliser GET ' +
        '/reference/locales pour la liste complète.',
      code: 'locales.not_found',
    });
  }

  /**
   * Mapping exhaustif `LocalesRow → LocaleResponse`.
   *
   * Aucune colonne sensible sur cette table (référentiel public). Le
   * mapping est explicite (5 champs) pour garantir la type safety et
   * la cohérence avec les autres services du module.
   *
   * ⚠️ `logoUrl: null` est **préservé tel quel** — pas de
   *    `?? ''` ni de fallback (le frontend distingue `null` = pas de
   *    drapeau, vs `''` = URL vide, sémantique différente).
   *
   * ⚠️ `isRtl` est un booléen strict (pas de cast string `'true'`/
   *    `'false'`).
   */
  private toResponse(row: LocalesRow): LocaleResponse {
    return {
      code: row.code,
      name: row.name,
      logoUrl: row.logoUrl,
      isRtl: row.isRtl,
      isEnabled: row.isEnabled,
    };
  }
}

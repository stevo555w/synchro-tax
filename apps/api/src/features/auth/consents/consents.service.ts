/**
 * Rôle : Règles métier de `user_consents` :
 *   - calcul du **statut courant** par type (vs. versions attendues) ;
 *   - exposition de l’**historique complet** (audit trail user-facing) ;
 *   - **enregistrement idempotent** d’une acceptation ;
 *   - helper `isUserUpToDate()` pour les autres use-cases (login,
 *     register, paiement) qui doivent savoir si l’utilisateur a accepté
 *     les CGU/RGPD à jour.
 *
 * Ne fait aucun SQL — toutes les requêtes passent par
 * `UserConsentsRepository`.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/consents/consents.repository.ts`
 *   - `apps/api/src/features/auth/consents/consents.dto.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `user_consents` (délégué au repo).
 *
 * À implémenter :
 *   - `listConsents(ctx, userId)` → un item par `ConsentType`
 *   - `recordConsent(ctx, userId, dto)` → `RecordConsentResponseDto`
 *   - `isUserUpToDate(ctx, userId)` → `{ allUpToDate, pending[] }`
 *
 * À respecter :
 *   - **Ne jamais UPDATE/DELETE** une ligne de consentement (append-only).
 *     Le retrait RGPD passe par `UsersService.anonymize()`.
 *   - **Statut calculé, jamais stocké** : `up_to_date` / `pending_renewal` /
 *     `never_accepted` sont dérivés à la volée. Une nouvelle version
 *     courante n’écrit rien en DB — elle change juste le calcul.
 *   - **Idempotence stricte** : re-poster la même `(consent, version)`
 *     retourne l’existant (`idempotent: true`), jamais un 409.
 *   - **`user_id` jamais sérialisé** côté HTTP (self-service).
 *   - **Versions attendues** : centralisées dans `CURRENT_DOCUMENT_VERSIONS`
 *     (TODO : externaliser en config/env en production).
 *
 * Migrations d’origine : 0002_identity, 0003_organizations_access
 */

import { Injectable, Logger } from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import {
  CONSENT_TYPES,
  type ConsentStatus,
  type ConsentStatusItemDto,
  type ConsentType,
  type RecordConsentDto,
  type RecordConsentResponseDto,
} from './consents.dto';
import { UserConsentsRepository, type ConsentRow } from './consents.repository';

// ══════════════════════════════════════════════════════════════════════════════
// CONFIGURATION DES VERSIONS ATTENDUES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Versions courantes des documents contractuels.
 *
 * ⚠️ **En production, ces valeurs doivent venir d’une source
 * configurable** (variable d’environnement, table `app_settings`, ou
 * config centralisée) pour permettre la publication d’une nouvelle
 * version sans redéploiement. Pour Phase 3, elles sont hardcodées.
 *
 * Effet d’une montée de version :
 *   - Les utilisateurs qui avaient accepté l’ancienne version passent
 *     en `pending_renewal` à leur prochaine `GET /v1/me/consents`.
 *   - Aucune écriture DB n’est nécessaire — le calcul de statut se fait
 *     à la volée.
 *   - Les nouveaux inscrits doivent accepter la nouvelle version dès
 *     le `register.use-case`.
 */
export const CURRENT_DOCUMENT_VERSIONS: Readonly<Record<ConsentType, string>> =
  Object.freeze({
    terms_of_use: '1.0',
    personal_data_processing: '1.0',
  });

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class UserConsentsService {
  private readonly logger = new Logger(UserConsentsService.name);

  constructor(private readonly repo: UserConsentsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE AGRÉGÉE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un item par `ConsentType`, avec statut calculé et
   * historique complet.
   *
   * Contrat :
   *   - Un item est **toujours** retourné pour chaque type connu, même
   *     si l’utilisateur n’a jamais accepté (`status: 'never_accepted'`,
   *     `history: []`).
   *   - `latestAcceptedVersion` et `latestAcceptedAt` reflètent la
   *     dernière acceptation (toutes versions confondues) — la plus
   *     récente en date d’acceptation.
   *   - `history` liste toutes les acceptations, de la plus récente à
   *     la plus ancienne.
   *   - `status` compare la version courante à l’historique :
   *       - acceptation de `CURRENT_DOCUMENT_VERSIONS[type]` présente
   *         → `up_to_date`
   *       - au moins une acceptation mais pas la version courante
   *         → `pending_renewal`
   *       - aucune acceptation → `never_accepted`
   *
   * @param ctx    Contexte tenant (RLS : `user_id = app.user_id`)
   * @param userId UUID de l’utilisateur
   */
  async listConsents(
    ctx: TenantContext,
    userId: string,
  ): Promise<ConsentStatusItemDto[]> {
    const rows = await this.repo.findAllByUser(ctx, userId);
    const byConsent = this.groupByConsent(rows);

    return CONSENT_TYPES.map((consent) => {
      const userRows = byConsent.get(consent) ?? [];
      const currentVersion = CURRENT_DOCUMENT_VERSIONS[consent];
      const latest = userRows[0] ?? null; // déjà trié DESC côté repo
      const hasCurrent = userRows.some(
        (r) => r.documentVersion === currentVersion,
      );

      const status: ConsentStatus = hasCurrent
        ? 'up_to_date'
        : userRows.length > 0
          ? 'pending_renewal'
          : 'never_accepted';

      return {
        consent,
        currentVersion,
        latestAcceptedVersion: latest?.documentVersion ?? null,
        latestAcceptedAt: latest?.acceptedAt.toISOString() ?? null,
        status,
        history: userRows.map((r) => ({
          documentVersion: r.documentVersion,
          acceptedAt: r.acceptedAt.toISOString(),
        })),
      };
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENREGISTREMENT (IDEMPOTENT)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enregistre une acceptation.
   *
   * Idempotent par construction (UNIQUE en DB + relecture) :
   *   - 1ʳᵉ requête pour `(consent, version)` → INSERT, `idempotent: false`
   *   - 2ⁿᵈ requête identique → relecture, `idempotent: true`
   *
   * ⚠️ **Jamais de 409** : l’utilisateur a le droit de re-cliquer sur
   * « J’accepte » (double-clic, refresh navigateur, réseau instable).
   * Le client ne doit pas avoir à gérer ce cas comme une erreur.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l’utilisateur
   * @param dto    `{ consent, documentVersion }` validé par Zod
   * @throws `Error` (500) uniquement dans le cas — anormal — où l’INSERT
   *         échoue ET que la ligne est introuvable (corruption DB).
   */
  async recordConsent(
    ctx: TenantContext,
    userId: string,
    dto: RecordConsentDto,
  ): Promise<RecordConsentResponseDto> {
    // 1. Fast path : déjà enregistré → idempotent.
    const existing = await this.repo.findByUserConsentAndVersion(
      ctx,
      userId,
      dto.consent,
      dto.documentVersion,
    );
    if (existing) {
      return this.toRecordResponse(existing, true);
    }

    // 2. Insertion (ON CONFLICT DO NOTHING).
    const inserted = await this.repo.insert(
      ctx,
      userId,
      dto.consent,
      dto.documentVersion,
    );
    if (inserted) {
      this.logger.log(
        `Consentement enregistré (user=${userId}, consent=${dto.consent}, version=${dto.documentVersion})`,
      );
      return this.toRecordResponse(inserted, false);
    }

    // 3. Course : une autre requête a inséré entre le SELECT et l’INSERT.
    //    Relit et retourne l’existant (idempotent).
    const afterConflict = await this.repo.findByUserConsentAndVersion(
      ctx,
      userId,
      dto.consent,
      dto.documentVersion,
    );
    if (!afterConflict) {
      throw new Error(
        `user_consents: état incohérent après conflit — (user=${userId}, consent=${dto.consent}, version=${dto.documentVersion})`,
      );
    }
    return this.toRecordResponse(afterConflict, true);
  }

  /**
   * Enregistre TOUS les consentements courants pour un utilisateur —
   * helper de commodité pour les flows d'inscription automatique (OAuth
   * signup, USSD signup) où l'acceptation est implicite (mention affichée
   * sous le bouton côté frontend).
   *
   * **Comportement** — pour chaque `ConsentType` de `CONSENT_TYPES`,
   * appelle `recordConsent()` avec la version courante
   * (`CURRENT_DOCUMENT_VERSIONS[consent]`). Bénéficie de l'idempotence
   * de `recordConsent()` (re-appel = no-op, jamais 409).
   *
   * **Séquence en cas d'échec partiel** — si le 1er `recordConsent()`
   * réussit et le 2ᵉ échoue (panne réseau), l'utilisateur a un
   * consentement `terms_of_use` mais pas `personal_data_processing`. Il
   * peut re-tenter via `POST /v1/me/consents` (idempotent — la première
   * ligne sera retrouvée). Pas de transaction requise (l'append-only
   * protège contre les doublons).
   *
   * ⚠️ **Utilisé par** :
   *   - `OAuthCallbackUseCase.handleNewUser()` — création compte OAuth-only ;
   *   - futur `UssdSignupUseCase` — création via USSD (même pattern).
   *
   * ⚠️ **Ne PAS utiliser pour `register.use-case.ts`** — le register
   *    password reçoit `acceptedConsents` EXPLICITEMENT validés (versions
   *    précises fournies par le client, `assertConsentsCurrent()` refuse
   *    les versions obsolètes). Cette méthode-ci force les versions
   *    courantes — adaptée uniquement aux acceptations implicites.
   *
   * @param ctx    Contexte tenant (RLS : `user_id = app.user_id`)
   * @param userId UUID de l'utilisateur (peut être `ctx.userId` ou un
   *               user créé dans la même transaction si `ctx.userId`
   *               n'est pas encore posé — voir OAuthCallbackUseCase)
   */
  async recordCurrentConsents(
    ctx: TenantContext,
    userId: string,
  ): Promise<void> {
    for (const consent of CONSENT_TYPES) {
      await this.recordConsent(ctx, userId, {
        consent,
        documentVersion: CURRENT_DOCUMENT_VERSIONS[consent],
      });
    }
    this.logger.log(
      `Consentements courants enregistrés (user=${userId}, ` +
        `types=${CONSENT_TYPES.join(',')})`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPER CROSS-USE-CASE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie si l’utilisateur a accepté TOUS les consentements attendus
   * à leur version courante.
   *
   * Utilisé par :
   *   - `login.use-case` → inclure `requiresConsent` dans la réponse
   *     de login (le frontend peut afficher une modale bloquante).
   *   - `payment.use-case` → bloquer un paiement si l’utilisateur n’a
   *     pas accepté les CGU à jour (refus légal).
   *   - `register.use-case` → décider si le consentement initial est
   *     suffisant (après une mise à jour de version entre l’inscription
   *     et la première connexion).
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l’utilisateur
   * @returns `{ allUpToDate: true, pending: [] }` si tout est OK,
   *          sinon `{ allUpToDate: false, pending: [types manquants] }`
   */
  async isUserUpToDate(
    ctx: TenantContext,
    userId: string,
  ): Promise<{ allUpToDate: boolean; pending: ConsentType[] }> {
    const items = await this.listConsents(ctx, userId);
    const pending = items
      .filter((i) => i.status !== 'up_to_date')
      .map((i) => i.consent);
    return { allUpToDate: pending.length === 0, pending };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Groupe les rows par `consent` en préservant l’ordre décroissant
   * d’`acceptedAt` (le repo trie déjà DESC).
   */
  private groupByConsent(rows: ConsentRow[]): Map<ConsentType, ConsentRow[]> {
    const map = new Map<ConsentType, ConsentRow[]>();
    for (const row of rows) {
      const list = map.get(row.consent) ?? [];
      list.push(row);
      map.set(row.consent, list);
    }
    return map;
  }

  /**
   * Mappe `ConsentRow` → `RecordConsentResponseDto`. Le `userId` n’est
   * jamais sérialisé.
   */
  private toRecordResponse(
    row: ConsentRow,
    idempotent: boolean,
  ): RecordConsentResponseDto {
    return {
      id: row.id,
      consent: row.consent,
      documentVersion: row.documentVersion,
      acceptedAt: row.acceptedAt.toISOString(),
      idempotent,
    };
  }
}

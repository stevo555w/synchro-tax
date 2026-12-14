/**
 * Rôle : Cas d'usage « vérifier un identifiant officiel » — consigne le
 * résultat d'un contrôle (revue manuelle OU appel d'intégration) sur
 * un identifiant existant (`organization_identifiers`).
 *
 * Deux effets **atomiques côté application** (mais non transactionnels
 * entre les deux repos — dette technique notée) :
 *
 *   1. UPDATE `organization_identifiers.verification_result` (+ source +
 *      verified_at si `result='verified'`).
 *   2. INSERT une ligne dans `organization_verifications` (append-only,
 *      audit trail) — alimente l'historique affiché dans l'UI admin.
 *
 * ⚠️ **Cohérence `result ↔ source`** :
 *    - `result='verified'` → `source` OBLIGATOIRE (CHECK DB
 *      `organization_identifiers_verified_trace`). Refusé 400 si null.
 *    - `result='failed'|'pending'|'unavailable'` → `source` optionnel
 *      sur l'identifiant. Sur la ligne d'audit
 *      `organization_verifications`, `source` est **non-null** ;
 *      l'absence côté DTO est défautée à `'manual_review'` (le caller
 *      est authentifié).
 *
 * ⚠️ **`checkType` inféré** depuis le `schemeCode` de l'identifiant :
 *    - contient `'niu'` → `'niu'`
 *    - contient `'rccm'` → `'activity'` (registre du commerce = activité)
 *    - sinon → `'identity'` (défaut prudent pour tout autre schéma)
 *    Cette heuristique vit ici — si la liste des schémas s'étoffe, la
 *    centraliser dans un `map` côté `identifier-schemes`.
 *
 * ⚠️ **Non transactionnel entre identifier + audit** : si l'INSERT audit
 *    échoue (rare — table append-only sans contrainte critique), la
 *    ligne `organization_identifiers` reste modifiée mais sans trace.
 *    Acceptable en dev ; à corriger par `withTenant(tx => …)` avant
 *    production (dette technique Vague 4).
 *
 * Dépend de :
 *   - `../identifiers/identifiers.repository.ts`
 *   - `../organization-verifications/organization-verifications.repository.ts`
 *   - `../identifiers/identifiers.dto.ts`
 *     (`VerifyIdentifierDto`, `IdentifierResponse`)
 *   - `../organization-verifications/organization-verifications.dto.ts`
 *     (`CreateVerificationDto`, `VerificationCheckType`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `organization_identifiers`,
 *   `organization_verifications`.
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  IdentifierResponse,
  VerifyIdentifierDto,
  VerificationSource,
} from '../identifiers/identifiers.dto';
import {
  OrganizationIdentifiersRepository,
  type OrganizationIdentifiersRow,
} from '../identifiers/identifiers.repository';
import type { VerificationCheckType } from '../verifications/verifications.dto';
import { OrganizationVerificationsRepository } from '../verifications/verifications.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HEURISTIQUE checkType
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Déduit le `checkType` d'audit à partir du `schemeCode` de l'identifiant.
 *
 * ⚠️ Heuristique — voir la docstring du use-case. À centraliser dans un
 *    `map` si la liste des schémas s'étoffe.
 */
function inferCheckType(schemeCode: string): VerificationCheckType {
  if (schemeCode.includes('niu')) return 'niu';
  if (schemeCode.includes('rccm')) return 'activity';
  return 'identity';
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class VerifyIdentifierUseCase {
  private readonly logger = new Logger(VerifyIdentifierUseCase.name);

  constructor(
    private readonly identifiers: OrganizationIdentifiersRepository,
    private readonly verifications: OrganizationVerificationsRepository,
  ) {}

  /**
   * Consigne le résultat d'un contrôle sur un identifiant.
   *
   * @param ctx          Contexte tenant (`organizationId` + `userId` requis)
   * @param identifierId UUID de l'identifiant à vérifier (path param)
   * @param dto          Résultat + source + référence externe (validés par Zod)
   * @returns Le DTO de l'identifiant mis à jour
   *
   * @throws InternalServerErrorException (500) si `organizationId` ou
   *         `userId` absent (bug de câblage)
   * @throws NotFoundException (404) si l'identifiant est introuvable ou
   *         inactif (`active = TRUE` requis côté repo)
   * @throws BadRequestException (400) si `result='verified'` sans `source`
   */
  async execute(
    ctx: RequestContext,
    identifierId: string,
    dto: VerifyIdentifierDto,
  ): Promise<IdentifierResponse> {
    const orgId = this.requireOrgId(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'VerifyIdentifierUseCase : userId manquant (SessionGuard ?)',
      );
    }

    // ── 1. Fail-fast : verified exige une source ──────────────────────
    if (dto.result === 'verified' && !dto.source) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Source requise pour vérification',
        status: 400,
        detail:
          'Le champ `source` est obligatoire quand `result = verified` ' +
          '(CHECK DB organization_identifiers_verified_trace).',
        code: 'identifiers.source_required_for_verified',
      });
    }

    // ── 2. Résolution de l'identifiant (404 si inactif/absent) ────────
    const existing = await this.identifiers.findById(ctx, identifierId);
    if (!existing) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Identifiant introuvable',
        status: 404,
        detail:
          'Aucun identifiant actif ne correspond à cet ID. Vérifiez qu’il ' +
          'n’a pas été désactivé.',
        code: 'identifiers.not_found',
      });
    }

    // ── 3. UPDATE organization_identifiers ────────────────────────────
    const updated = await this.identifiers.setVerified(
      ctx,
      identifierId,
      dto.result,
      dto.source ?? null,
    );
    if (!updated) {
      // Race : l'identifiant a été désactivé entre findById et setVerified.
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Identifiant introuvable',
        status: 404,
        detail: 'L’identifiant a été modifié entre-temps.',
        code: 'identifiers.not_found',
      });
    }

    // ── 4. INSERT organization_verifications (audit trail) ────────────
    //    `source` non-null requis en base → défaut `manual_review`
    //    puisque le caller est authentifié.
    const effectiveSource: VerificationSource = dto.source ?? 'manual_review';
    const checkType = inferCheckType(existing.schemeCode);

    try {
      await this.verifications.create(
        ctx,
        orgId,
        // `checkedBy` : userId pour manual_review, null pour integration
        // (la colonne DB `organization_verifications.checked_by` est nullable).
        effectiveSource === 'manual_review' ? ctx.userId : null,
        {
          checkType,
          result: dto.result,
          source: effectiveSource,
          externalReference: dto.externalReference ?? null,
        },
      );
    } catch (err) {
      // Best-effort : l'audit ne doit pas bloquer la réponse si l'INSERT
      // échoue (rare — table append-only sans contrainte critique).
      this.logger.warn(
        `Audit verification échoué (id=${identifierId}, org=${orgId}): ${(err as Error).message}`,
      );
    }

    this.logger.log(
      `Identifiant vérifié (id=${identifierId}, result=${dto.result}, ` +
        `source=${effectiveSource}, checkType=${checkType}, org=${orgId})`,
    );

    return this.toResponse(updated);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'VerifyIdentifierUseCase : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Mappe `OrganizationIdentifiersRow` → `IdentifierResponse`.
   *
   * ⚠️ Duplication volontaire du mapping porté par
   *    `OrganizationIdentifiersService.toResponse` (privé). Le use-case
   *    reste autonome.
   */
  private toResponse(row: OrganizationIdentifiersRow): IdentifierResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      schemeCode: row.schemeCode,
      value: row.value,
      verificationResult: row.verificationResult,
      verificationSource: row.verificationSource,
      verifiedAt: row.verifiedAt?.toISOString() ?? null,
      isPrimary: row.isPrimary,
      active: row.active,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

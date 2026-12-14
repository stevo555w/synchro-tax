/**
 * Cas d'usage de validation indépendante d'un plan comptable plateforme.
 *
 * La validation est une transition irréversible du référentiel : elle exige
 * un plan en brouillon, une source officielle documentée par une référence
 * et un lien HTTPS, ainsi qu'un validateur différent du créateur. Le
 * repository applique atomiquement la transition; la relecture en cas
 * d'échec permet de distinguer la disparition du plan d'une course ou d'un
 * état désormais incompatible.
 *
 * L'audit est secondaire à la validation. Son échec est journalisé sans
 * transformer en erreur une publication déjà effectuée.
 *
 * Dépendances :
 *   - `AccountPlansRepository` pour la lecture, transition et audit;
 *   - `RequestContext` pour l'identité du validateur et la corrélation;
 *   - `Logger` Nest pour signaler l'échec d'audit best-effort.
 *
 * Ressources DB indirectes : `account_plans`, `audit_events`.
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
import {
  AccountPlansRepository,
  type AccountPlansRow,
} from '../account-plans/account-plans.repository';

/**
 * Identifie le plan de référence candidat à la validation.
 */
export interface PublishAccountPlanInput {
  /** UUID du plan comptable en brouillon. */
  id: string;
}

/**
 * Applique la transition indépendante brouillon → validé d'un plan comptable.
 */
@Injectable()
export class PublishAccountPlanUseCase {
  private readonly logger = new Logger(PublishAccountPlanUseCase.name);

  /**
   * @param repo Repository transactionnel des plans et de leur piste d'audit.
   */
  constructor(private readonly repo: AccountPlansRepository) {}

  /**
   * Valide un plan après vérification de son état, de sa source et du validateur.
   *
   * @param ctx Contexte de l'opérateur qui demande la transition.
   * @param input Identifiant du plan candidat.
   * @returns Ligne du plan validé renvoyée par la transition SQL.
   * @throws InternalServerErrorException si l'identité du validateur manque.
   * @throws NotFoundException si le plan n'existe plus.
   * @throws ConflictException si le plan n'est pas brouillon, si son créateur
   * tente de le valider ou si une transition concurrente a gagné.
   * @throws BadRequestException si la référence ou l'URL de source officielle
   * est manquante ou invalide.
   */
  async execute(
    ctx: RequestContext,
    input: PublishAccountPlanInput,
  ): Promise<AccountPlansRow> {
    const userId = ctx.userId;
    if (!userId) {
      throw new InternalServerErrorException(
        'PublishAccountPlanUseCase : userId manquant malgré le guard plateforme.',
      );
    }

    const current = await this.repo.findById(ctx, input.id);
    if (!current) throw this.notFound();
    this.assertPublishable(current, userId);

    const published = await this.repo.validate(ctx, input.id, userId);
    if (!published) {
      const latest = await this.repo.findById(ctx, input.id);
      if (!latest) throw this.notFound();
      this.assertPublishable(latest, userId);
      throw this.conflict();
    }

    try {
      await this.repo.auditValidation(
        ctx,
        published.id,
        userId,
        ctx.correlationId,
      );
    } catch (error) {
      this.logger.warn(
        `Audit ledger.account_plan_validated ignoré : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
    }
    return published;
  }

  /**
   * Vérifie les conditions fonctionnelles préalables à la publication.
   *
   * @param row État courant du plan.
   * @param userId UUID de l'opérateur qui effectue la validation.
   * @throws ConflictException si le plan n'est pas brouillon ou si l'opérateur
   * l'a créé.
   * @throws BadRequestException si les éléments de source ne sont pas fournis.
   */
  private assertPublishable(row: AccountPlansRow, userId: string): void {
    if (row.status !== 'draft') throw this.conflict();
    if (row.createdBy === userId) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Validation indépendante requise',
        status: 409,
        detail:
          'La personne qui a créé le plan comptable ne peut pas le valider.',
        code: 'account_plans.creator_cannot_validate',
      });
    }
    if (!row.sourceReference?.trim()) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/validation-failed',
        title: 'Source officielle requise',
        status: 400,
        detail:
          'Ajoutez la référence de la source officielle avant de valider le plan.',
        code: 'account_plans.source_reference_required',
      });
    }
    if (!row.sourceUrl?.startsWith('https://')) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/validation-failed',
        title: 'Lien officiel requis',
        status: 400,
        detail:
          'Ajoutez un lien HTTPS vers la source officielle avant de valider le plan.',
        code: 'account_plans.source_url_required',
      });
    }
  }

  /**
   * Construit le 404 uniforme d'un plan absent.
   *
   * @returns Exception HTTP avec le code de ressource stable.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Plan comptable introuvable',
      status: 404,
      detail: 'Aucun plan comptable ne correspond à cet identifiant.',
      code: 'account_plans.not_found',
    });
  }

  /**
   * Construit le conflit uniforme d'une transition de plan impossible.
   *
   * @returns Exception HTTP 409 de transition invalide.
   */
  private conflict(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Transition impossible',
      status: 409,
      detail: 'Seul un brouillon peut être validé.',
      code: 'account_plans.invalid_transition',
    });
  }
}

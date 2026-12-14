/**
 * Documentation du module applicatif de configuration des journaux.
 *
 * Ce fichier contient le service qui applique les règles d'administration
 * organisationnelle des journaux : précondition de plan comptable validé,
 * portée tenant, mapping des lignes SQL, conflits d'immuabilité et protection
 * contre la suppression d'un journal utilisé. Les écritures SQL et leur
 * isolation appartiennent au repository; la journalisation des événements
 * secondaires est exécutée par le runner tenant.
 *
 * L'audit est best-effort après réussite de la mutation primaire : un défaut
 * d'insertion est signalé au logger, mais n'est pas présenté au client comme
 * si la création, la modification ou la suppression avait échoué. En
 * revanche, les erreurs de la mutation et des préconditions sont propagées.
 * Le service ne définit ni validation de corps/query (DTO Zod), ni permission
 * HTTP (guards et métadonnées des contrôleurs), ni transaction SQL métier.
 *
 * Dépend de :
 *   - `JournalsRepository` pour les lectures, mutations et préconditions tenant-scoped;
 *   - `TenantContextRunner` pour l'insertion secondaire des audits;
 *   - `RequestContext` pour le tenant, l'utilisateur, les appartenances et la corrélation;
 *   - les contrats de `journals.dto.ts` pour les entrées/sorties HTTP.
 *
 * Ressources consultées/modifiées indirectement : `journals`,
 * `organizations`, `account_plans`, `journal_entries`, `audit_events`.
 * Les opérations de mutation doivent être appelées via les contrôleurs qui
 * appliquent les permissions, le schéma strict et l'idempotence HTTP.
 */
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateJournalDto,
  JournalResponse,
  ListJournalsQuery,
  ListJournalsResponse,
  UpdateJournalDto,
} from './journals.dto';
import { JournalsRepository, type JournalsRow } from './journals.repository';

/**
 * Orchestre le cycle de vie des journaux de l'organisation courante.
 *
 * Toutes les mutations exigent un plan validé. Le type d'un journal devient
 * immuable dès qu'il possède des écritures; la suppression n'est possible
 * que tant qu'il n'en contient aucune.
 */
@Injectable()
export class JournalsService {
  /** Logger dédié, utilisé uniquement pour signaler les échecs d'audit secondaires. */
  private readonly logger = new Logger(JournalsService.name);

  /**
   * Construit le service avec ses frontières de persistance et d'audit.
   *
   * @param repo Repository tenant-scoped des journaux.
   * @param runner Runner de contexte utilisé uniquement pour l'audit secondaire.
   */
  constructor(
    private readonly repo: JournalsRepository,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Retourne une page de journaux mappée vers le contrat HTTP.
   *
   * @param ctx Contexte authentifié, source de l'organisation.
   * @param query Filtres et curseur validés.
   * @returns Page de journaux et curseur suivant éventuel.
   * @throws InternalServerErrorException si le contexte n'a pas d'organisation.
   */
  async list(
    ctx: RequestContext,
    query: ListJournalsQuery,
  ): Promise<ListJournalsResponse> {
    const orgId = this.organizationId(ctx);
    const page = await this.repo.list(ctx, orgId, query);
    return {
      items: page.rows.map((row) => this.toResponse(row)),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Consulte un journal au sein de l'organisation courante.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du journal.
   * @returns Projection HTTP du journal.
   * @throws InternalServerErrorException si le contexte n'a pas d'organisation.
   * @throws NotFoundException si le journal n'existe pas dans ce tenant.
   */
  async findById(ctx: RequestContext, id: string): Promise<JournalResponse> {
    const row = await this.repo.findById(ctx, this.organizationId(ctx), id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Crée un journal après précondition de plan, puis tente son audit.
   *
   * @param ctx Contexte de l'organisation et de l'utilisateur créateur.
   * @param input Code, libellé et type validés par le DTO.
   * @returns Journal nouvellement créé.
   * @throws ConflictException si aucun plan validé n'est affecté.
   * @throws InternalServerErrorException si l'INSERT ne renvoie aucune ligne.
   *
   * L'échec de l'audit secondaire est journalisé sans annuler ni masquer le
   * succès de la création.
   */
  async create(
    ctx: RequestContext,
    input: CreateJournalDto,
  ): Promise<JournalResponse> {
    const organizationId = this.organizationId(ctx);
    await this.requirePlan(ctx, organizationId);
    const row = await this.repo.create(ctx, organizationId, input);
    if (!row)
      throw new InternalServerErrorException('journal insert returned no row');
    await this.audit(ctx, 'ledger.journal_created', row.id, {
      code: row.code,
      kind: row.kind,
    });
    return this.toResponse(row);
  }

  /**
   * Applique une mise à jour partielle et distingue les motifs de refus.
   *
   * Une valeur nulle du repository suivie d'un détail existant signifie que
   * le changement de type a été refusé parce que des écritures existent;
   * l'absence de détail produit un 404 non révélateur inter-tenant.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param id UUID du journal à modifier.
   * @param input Champs effectivement présents dans la mise à jour.
   * @returns Journal modifié.
   * @throws ConflictException si le plan manque ou si le type est immuable.
   * @throws NotFoundException si le journal est absent/hors tenant.
   *
   * L'audit contient seulement la liste des noms de champs modifiés; les
   * valeurs éventuellement sensibles ne sont pas copiées dans ses métadonnées.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateJournalDto,
  ): Promise<JournalResponse> {
    const organizationId = this.organizationId(ctx);
    await this.requirePlan(ctx, organizationId);
    const row = await this.repo.update(ctx, id, organizationId, input);
    if (row) {
      await this.audit(ctx, 'ledger.journal_updated', row.id, {
        changedFields: Object.keys(input),
      });
      return this.toResponse(row);
    }
    const current = await this.repo.findById(ctx, organizationId, id);
    if (!current) throw this.notFound();
    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Modification du journal impossible',
      status: 409,
      detail:
        'Le type du journal ne peut pas changer lorsqu’il possède déjà des écritures.',
      code: 'journals.kind_immutable',
    });
  }

  /**
   * Supprime un journal inutilisé après vérification de plan.
   *
   * L'échec du dépôt est résolu en 404 si le journal est absent ou en 409 s'il
   * existe encore des écritures. L'événement d'audit est tenté après le succès.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param id UUID du journal candidat.
   * @returns Promesse résolue sans valeur après suppression.
   * @throws ConflictException si le plan manque ou si le journal est utilisé.
   * @throws NotFoundException si le journal est absent/hors tenant.
   *
   * Comme pour les autres mutations, un échec d'audit après la suppression
   * ne fait pas échouer la réponse métier.
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const organizationId = this.organizationId(ctx);
    await this.requirePlan(ctx, organizationId);
    if (!(await this.repo.deleteIfUnused(ctx, id, organizationId))) {
      await this.deleteError(ctx, id, organizationId);
    }
    await this.audit(ctx, 'ledger.journal_deleted', id, {});
  }

  /**
   * Exige que l'organisation dispose d'un plan comptable validé.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId UUID organisationnel déjà extrait du contexte.
   * @returns Promesse résolue si le plan est validé et affecté.
   * @throws ConflictException si l'organisation doit d'abord sélectionner
   * un plan.
   */
  private async requirePlan(
    ctx: RequestContext,
    organizationId: string,
  ): Promise<void> {
    if (await this.repo.hasValidatedPlan(ctx, organizationId)) return;
    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Plan comptable requis',
      status: 409,
      detail:
        'Sélectionnez un plan comptable validé avant de configurer les journaux.',
      code: 'account_plans.organization_plan_required',
    });
  }

  /**
   * Insère un événement d'audit avec le runner de tenant, en mode best-effort.
   *
   * L'exception de l'audit est journalisée, jamais renvoyée comme si la
   * mutation principale avait échoué : le contrat de ce service traite
   * explicitement cette écriture comme secondaire.
   *
   * @param ctx Contexte d'identité, de tenant et de corrélation.
   * @param action Code d'action d'audit.
   * @param id UUID du journal ciblé.
   * @param metadata Données fonctionnelles non sensibles de l'action.
   * @returns Promesse résolue après l'insertion ou le signalement du défaut.
   */
  private async audit(
    ctx: RequestContext,
    action: string,
    id: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.runner.run(
        { userId: ctx.userId, organizationIds: ctx.organizationIds },
        async (q) => {
          await q.query(
            `INSERT INTO audit_events
               (actor_type, actor_user_id, organization_id, action,
                object_type, object_id, outcome, correlation_id, metadata)
             VALUES ('user', $1, $2, $3, 'journal', $4, 'success', $5, $6::jsonb)`,
            [
              ctx.userId,
              ctx.organizationId,
              action,
              id,
              ctx.correlationId,
              JSON.stringify(metadata),
            ],
          );
        },
      );
    } catch (error) {
      this.logger.warn(
        `Audit ${action} ignoré : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
    }
  }

  /**
   * Traduit un refus de suppression en 404 ou en conflit « journal utilisé ».
   *
   * @param ctx Contexte tenant.
   * @param id UUID du journal candidat.
   * @param organizationId Organisation propriétaire.
   * @returns Toujours une exception HTTP après la vérification.
   * @throws NotFoundException si le journal est absent/hors tenant.
   * @throws ConflictException si des écritures le référencent.
   */
  private async deleteError(
    ctx: RequestContext,
    id: string,
    organizationId: string,
  ): Promise<never> {
    const current = await this.repo.findById(ctx, organizationId, id);
    if (!current) throw this.notFound();
    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Journal utilisé',
      status: 409,
      detail:
        'Un journal qui contient des écritures ne peut pas être supprimé.',
      code: 'journals.in_use',
    });
  }

  /**
   * Extrait le tenant courant sans fallback ni valeur implicite.
   *
   * @param ctx Contexte fourni par les guards Nest.
   * @returns UUID de l'organisation active.
   * @throws InternalServerErrorException si le guard a omis l'organisation.
   */
  private organizationId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'JournalsService : organizationId manquant malgré le guard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Convertit une projection repository en réponse publique.
   *
   * @param row Ligne SQL normalisée.
   * @returns DTO de lecture du journal.
   */
  private toResponse(row: JournalsRow): JournalResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      code: row.code,
      label: row.label,
      kind: row.kind,
      isActive: row.isActive,
    };
  }

  /**
   * Construit une erreur uniforme pour un journal absent du tenant courant.
   *
   * @returns Erreur HTTP 404 sans révéler l'existence dans un autre tenant.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Journal introuvable',
      status: 404,
      detail:
        'Aucun journal ne correspond à cet identifiant dans l’organisation.',
      code: 'journals.not_found',
    });
  }
}

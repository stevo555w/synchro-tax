/**
 * Déclencheur planifié du générateur des obligations fiscales.
 *
 * Une fois par jour à 02:15 UTC, le worker charge les organisations ouvertes
 * par le pool système réservé aux traitements internes, puis invoque le
 * use-case sous un contexte RLS limité à chaque organisation. Il prépare
 * l'année civile courante et la suivante afin que les échéances à venir
 * existent avant leur période de déclaration.
 *
 * Le worker ne calcule ni échéance ni applicabilité; ces règles appartiennent
 * à `GenerateObligationsUseCase`. Les écritures sont idempotentes grâce à la
 * contrainte unique des obligations, y compris si plusieurs instances
 * planifiées se chevauchent.
 *
 * Dépend de `TenantContextRunner`, `GenerateObligationsUseCase` et
 * `@nestjs/schedule`.
 *
 * Ressources DB touchées : `organizations` (lookup système de la file),
 * puis ressources du use-case sous RLS.
 */
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { TenantContextRunner } from '../database/tenant-context.js';
import { GenerateObligationsUseCase } from '../features/tax/use-cases/generate-obligations.use-case.js';

/** Organisation ouverte à traiter par le worker. */
interface OrganizationIdRow {
  id: string;
}

/** Bilan agrégé du traitement planifié. */
interface ObligationGenerationSummary {
  organizations: number;
  inserted: number;
  alreadyExisted: number;
  failed: number;
}

/** Worker quotidien idempotent de génération des obligations fiscales. */
@Injectable()
export class ObligationGeneratorCron {
  private readonly logger = new Logger(ObligationGeneratorCron.name);

  /**
   * @param runner Runner partagé, notamment pour le lookup interne des
   * organisations à traiter.
   * @param useCase Workflow de génération isolé par tenant.
   */
  constructor(
    private readonly runner: TenantContextRunner,
    private readonly useCase: GenerateObligationsUseCase,
  ) {}

  /** Déclenche le traitement quotidien à 02:15 UTC. */
  @Cron('15 2 * * *', {
    name: 'tax-obligation-generator',
    timeZone: 'UTC',
  })
  async run(): Promise<void> {
    const startedAt = Date.now();
    try {
      const summary = await this.process();
      this.logger.log(
        `Génération d’obligations terminée en ${Date.now() - startedAt}ms: ` +
          `organizations=${summary.organizations}, inserted=${summary.inserted}, ` +
          `alreadyExisted=${summary.alreadyExisted}, failed=${summary.failed}`,
      );
    } catch (error) {
      this.logger.error(
        `Génération d’obligations indisponible après ${Date.now() - startedAt}ms ` +
          `(cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
      );
    }
  }

  /**
   * Traite les organisations ouvertes pour les deux années de planification.
   *
   * Les erreurs sont isolées par organisation/année : une règle mal
   * configurée ne bloque pas la génération des autres tenants, mais augmente
   * le compteur `failed` et est journalisée sans donnée fiscale.
   *
   * @returns Le bilan du lot.
   */
  async process(): Promise<ObligationGenerationSummary> {
    const organizations = await this.runner.runAsSystem(async (query) => {
      const result = await query.query<OrganizationIdRow>(
        `SELECT id
           FROM organizations
          WHERE closed_at IS NULL
          ORDER BY id`,
      );
      return result.rows;
    });

    const currentYear = new Date().getUTCFullYear();
    const years = [currentYear, currentYear + 1];
    const summary: ObligationGenerationSummary = {
      organizations: organizations.length,
      inserted: 0,
      alreadyExisted: 0,
      failed: 0,
    };

    for (const organization of organizations) {
      const ctx = { userId: null, organizationIds: [organization.id] };
      for (const year of years) {
        try {
          const result = await this.useCase.execute(ctx, {
            organizationId: organization.id,
            year,
          });
          summary.inserted += result.inserted;
          summary.alreadyExisted += result.alreadyExisted;
        } catch (error) {
          summary.failed += 1;
          this.logger.warn(
            `Génération d’obligations ignorée pour une organisation (year=${year}, ` +
              `cause=${error instanceof Error ? error.name : 'UnknownError'}).`,
          );
        }
      }
    }
    return summary;
  }
}

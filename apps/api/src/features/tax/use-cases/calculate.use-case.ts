/**
 * Use-case de calcul d'une obligation fiscale.
 *
 * Ce workflow traverse des modules et frontières distincts : il résout
 * l'obligation et sa règle versionnée depuis la base, vérifie les écritures
 * comptables justificatives, demande une évaluation signée à tax-engine, puis
 * enregistre dans une transaction unique l'instantané immuable et ses
 * références comptables. Le workflow reste volontairement hors d'une
 * transaction pendant l'appel réseau : seule la persistance finale ouvre
 * une transaction, ce qui évite de retenir une connexion SQL pendant
 * l'évaluation distante. Aucune formule, période, devise, règle ou identité
 * d'acteur n'est acceptée du client.
 *
 * NestJS demeure propriétaire de la persistance et des indicateurs de
 * caractère officiel; tax-engine ne retourne qu'une proposition déterministe.
 *
 * Dépend de :
 * - `TaxCalculationsRepository` pour résoudre l'obligation/règle canonique,
 *   vérifier le calcul remplacé et insérer calcul + preuves atomiquement ;
 * - `AccountingEntriesRepository`, exporté par `AccountingModule`, pour
 *   relire sous RLS les écritures justificatives ;
 * - `TaxEngineClient` pour l'appel HTTP signé, borné et validé par schéma.
 *
 * Ressources DB touchées : `organization_obligations`, `tax_rules`,
 * `tax_rule_sets`, `organizations`, `accounting_entries`,
 * `tax_calculations`, `tax_calculation_entries`.
 * Service externe : `apps/services/tax-engine`, `POST /v1/calculate`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { AccountingEntriesRepository } from '../../accounting/entries/accounting-entries.repository';
import { TaxEngineClient } from '../tax-engine.client';
import {
  TaxCalculationsRepository,
  type CalculationEntrySource,
  type TaxCalculationRow,
} from '../calculations/tax-calculations.repository';
import type { CalculateTaxDto } from '../calculations/tax-calculations.dto';

/**
 * Entrée publique validée par `CalculateTaxSchema` dans le contrôleur.
 * Elle ne transporte que les données que l'utilisateur est autorisé à
 * choisir : obligation, variables de la formule, pièces justificatives et
 * calcul éventuellement remplacé.
 */
export type CalculateInput = CalculateTaxDto;

/**
 * Résultat de persistance retourné au contrôleur pour le mapping HTTP.
 * Les indicateurs officiels et démonstratifs proviennent de la base, jamais
 * de la réponse du moteur ni du corps de requête.
 */
export type CalculateResult = TaxCalculationRow;

/**
 * Orchestration de calcul, validation des sources et persistance append-only.
 *
 * L'autorisation `tax.calculate` relève des gardes HTTP. Ce workflow garantit
 * les invariants de domaine en complément : toutes les références sont dans
 * le tenant de la session, seules les écritures validées de la période sont
 * admissibles et le nouvel instantané ne remplace jamais physiquement un
 * calcul précédent.
 */
@Injectable()
export class CalculateUseCase {
  /**
   * @param calculations Dépôt des obligations, règles et instantanés fiscaux.
   * @param accountingEntries Dépôt partagé du module Accounting pour valider
   * les pièces justificatives.
   * @param taxEngine Client signé vers l'évaluateur déterministe.
   */
  constructor(
    private readonly calculations: TaxCalculationsRepository,
    private readonly accountingEntries: AccountingEntriesRepository,
    private readonly taxEngine: TaxEngineClient,
  ) {}

  /**
   * Exécute et conserve une photographie de calcul fiscal.
   *
   * @param ctx Contexte authentifié; le tenant et l'utilisateur proviennent
   * des gardes de session, d'organisation et de permission.
   * @param input Obligation, entrées numériques, pièces comptables et
   * éventuel calcul remplacé.
   * @param idempotencyKey Clé `Idempotency-Key` de la requête HTTP. La même
   * valeur est transmise au moteur pour que les reprises réseau soient
   * idempotentes; le client ne doit pas la réutiliser avec un autre corps.
   * @returns Le calcul immuable créé, avec les drapeaux officiels calculés en
   * base.
   * @throws BadRequestException si l'identité, le tenant ou la clé
   * d'idempotence manque ou est invalide.
   * @throws NotFoundException si l'obligation, un calcul remplacé ou une
   * écriture source est absente/hors tenant.
   * @throws UnprocessableEntityException si une pièce n'est pas validée ou
   * ne couvre pas la période de l'obligation.
   * @throws Les erreurs explicites de transport/contrat de `TaxEngineClient`.
   */
  async execute(
    ctx: RequestContext,
    input: CalculateInput,
    idempotencyKey: string,
  ): Promise<CalculateResult> {
    const organizationId = ctx.organizationId;
    if (!organizationId || !ctx.userId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/tax-calculation-context-required',
        title: 'Contexte de calcul incomplet',
        status: 400,
        detail:
          'Une organisation active et un utilisateur authentifié sont requis.',
        code: 'tax_calculations.context_required',
      });
    }
    if (idempotencyKey.trim().length < 8 || idempotencyKey.length > 120) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/idempotency-key-required',
        title: 'Clé d’idempotence requise',
        status: 400,
        detail:
          'Une clé Idempotency-Key de 8 à 120 caractères est requise pour le calcul.',
        code: 'idempotency.key_required',
      });
    }

    const source = await this.calculations.findCalculationSource(
      ctx,
      organizationId,
      input.obligationId,
    );
    if (!source) throw this.notFound('tax_obligations.not_found');

    if (
      input.supersedesId &&
      !(await this.calculations.supersedesSameObligation(
        ctx,
        organizationId,
        source.obligationId,
        input.supersedesId,
      ))
    ) {
      throw this.notFound('tax_calculations.superseded_not_found');
    }

    const entries = await this.loadAccountingEntries(
      ctx,
      organizationId,
      source.periodStart,
      source.periodEnd,
      input.accountingEntryIds,
    );
    const result = await this.taxEngine.calculate(
      {
        ruleVersion: source.ruleVersion,
        formula: source.formula,
        inputs: input.inputs,
      },
      ctx.correlationId,
      idempotencyKey,
    );

    return this.calculations.createSnapshot(
      ctx,
      organizationId,
      source,
      input,
      ctx.userId,
      result,
      entries,
    );
  }

  /**
   * Résout les identifiants en parallèle par le repository Accounting,
   * puis vérifie tenant, statut, dates ISO et contrainte de montant avant
   * toute évaluation distante. Les `amountBase` sont repris tels quels :
   * la précision numérique n'est pas convertie en `number` JavaScript.
   *
   * @param ctx Contexte tenant transmis par les gardes.
   * @param organizationId UUID du tenant déjà établi dans ce contexte.
   * @param periodStart Premier jour inclus de la période de l'obligation.
   * @param periodEnd Dernier jour inclus de la période de l'obligation.
   * @param accountingEntryIds UUID uniques validés dans le DTO.
   * @returns Les références et montants de base à insérer avec le calcul.
   * @throws NotFoundException si une écriture est absente ou hors tenant.
   * @throws UnprocessableEntityException si une écriture n'est pas validée,
   * hors période ou n'a pas un montant strictement positif représentable.
   */
  private async loadAccountingEntries(
    ctx: RequestContext,
    organizationId: string,
    periodStart: string,
    periodEnd: string,
    accountingEntryIds: string[],
  ): Promise<CalculationEntrySource[]> {
    const rows = await Promise.all(
      accountingEntryIds.map((id) => this.accountingEntries.findById(ctx, id)),
    );
    const entries: CalculationEntrySource[] = [];

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!row || row.organizationId !== organizationId) {
        throw this.notFound('accounting_entries.not_found');
      }
      if (row.status !== 'validated') {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/tax-calculation-entry-not-validated',
          title: 'Écriture justificative non validée',
          status: 422,
          detail:
            'Seules les écritures comptables validées peuvent être utilisées.',
          code: 'tax_calculations.entry_not_validated',
        });
      }
      if (row.entryDate < periodStart || row.entryDate > periodEnd) {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/tax-calculation-entry-period-invalid',
          title: 'Écriture hors période',
          status: 422,
          detail:
            'Chaque écriture justificative doit appartenir à la période de l’obligation.',
          code: 'tax_calculations.entry_outside_period',
        });
      }
      if (
        !/^\d{1,16}(?:\.\d{1,2})?$/.test(row.amountBase) ||
        !/[1-9]/.test(row.amountBase)
      ) {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/tax-calculation-entry-amount-invalid',
          title: 'Montant justificatif invalide',
          status: 422,
          detail:
            'Une source doit avoir un montant de base strictement positif.',
          code: 'tax_calculations.entry_amount_invalid',
        });
      }
      entries.push({
        accountingEntryId: row.id,
        amountUsed: row.amountBase,
      });
    }
    return entries;
  }

  /** 404 uniforme pour les références tenant absentes ou invisibles. */
  private notFound(code: string): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-calculation-reference-not-found',
      title: 'Référence de calcul introuvable',
      status: 404,
      detail:
        'Une obligation, un calcul remplacé ou une écriture source est absente de cette organisation.',
      code,
    });
  }
}

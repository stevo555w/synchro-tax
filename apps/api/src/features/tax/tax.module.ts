/**
 * Module NestJS de la feature Tax.
 *
 * Il regroupe les référentiels plateforme (types d'obligations, régimes,
 * jeux de règles, règles et scénarios), les consultations tenant des
 * référentiels et obligations, ainsi que les calculs fiscaux append-only.
 * La publication et le calcul sont des workflows multi-étapes qui utilisent
 * `tax-engine`; la génération d'obligations est exposée au cron dédié.
 *
 * Dépend de `DatabaseModule` et `CommonModule` pour les accès SQL et
 * préoccupations HTTP partagées, et d'`AccountingModule` pour vérifier les
 * écritures comptables retenues comme justificatifs.
 *
 * Ressources DB concernées : `tax_obligation_types`, `tax_regimes`,
 * `organization_regime_assignments`, `tax_rule_sets`, `tax_rules`,
 * `tax_rule_test_cases`, `organization_obligations`, `tax_calculations`,
 * `tax_calculation_entries`, avec leurs références organisationnelles.
 *
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`,
 * `0013_cemac_multicountry`, `0047_tax_obligation_type_catalog`,
 * `0048_tax_regime_catalog_and_assignments`.
 */
import { Module } from '@nestjs/common';

import { CommonModule } from '../../common/common.module';
import { DatabaseModule } from '../../database/database.module';
import { AccountingModule } from '../accounting/accounting.module';
import { TaxCalculationEntriesController } from './calculation-entries/calculation-entries.controller';
import { TaxCalculationEntriesRepository } from './calculation-entries/calculation-entries.repository';
import { TaxCalculationEntriesService } from './calculation-entries/tax-calculation-entries.service';
import { TaxCalculationsController } from './calculations/tax-calculations.controller';
import { TaxCalculationsRepository } from './calculations/tax-calculations.repository';
import { TaxCalculationsService } from './calculations/tax-calculations.service';
import { ObligationsController } from './obligations/obligations.controller';
import { OrganizationObligationsRepository } from './obligations/obligations.repository';
import { OrganizationObligationsService } from './obligations/obligations.service';
import { PlatformOrganizationObligationsController } from './obligations/platform.controller';
import { ObligationTypesController } from './obligation-types/obligation-types.controller';
import { TaxObligationTypesRepository } from './obligation-types/obligation-types.repository';
import { TaxObligationTypesService } from './obligation-types/obligation-types.service';
import { PlatformObligationTypesController } from './obligation-types/platform.controller';
import { RegimeAssignmentsController } from './regime-assignments/regime-assignments.controller';
import { OrganizationRegimeAssignmentsRepository } from './regime-assignments/regime-assignments.repository';
import { OrganizationRegimeAssignmentsService } from './regime-assignments/regime-assignments.service';
import { RegimesController } from './regimes/regimes.controller';
import { TaxRegimesRepository } from './regimes/regimes.repository';
import { TaxRegimesService } from './regimes/regimes.service';
import { PlatformRegimesController } from './regimes/platform.controller';
import { PlatformRulesController } from './rules/platform.controller';
import { RulesRepository } from './rules/rules.repository';
import { RulesService } from './rules/rules.service';
import { PlatformRuleSetsController } from './rule-sets/platform.controller';
import { RuleSetsRepository } from './rule-sets/rule-sets.repository';
import { RuleSetsService } from './rule-sets/rule-sets.service';
import { PlatformRuleTestCasesController } from './rule-test-cases/platform.controller';
import { RuleTestCasesRepository } from './rule-test-cases/rule-test-cases.repository';
import { RuleTestCasesService } from './rule-test-cases/rule-test-cases.service';
import { TaxEngineClient } from './tax-engine.client';
import { CalculateUseCase } from './use-cases/calculate.use-case';
import { GenerateObligationsUseCase } from './use-cases/generate-obligations.use-case';
import { PublishRuleSetUseCase } from './use-cases/publish-rule-set.use-case';
import { RunRuleTestCaseUseCase } from './use-cases/run-rule-test-case.use-case';
import { PreviewRuleTestCaseUseCase } from './use-cases/preview-rule-test-case.use-case';
import { PlatformTaxScopeController } from './tax-scope/tax-scope.controller';
import { PlatformTaxScopeRepository } from './tax-scope/tax-scope.repository';
import { SetPlatformTaxScopeUseCase } from './tax-scope/set-tax-scope.use-case';

/**
 * Enregistre l'ensemble des routes Tax et de leurs dépendances. Le seul
 * provider exporté est le générateur, utilisé par `ObligationGeneratorCron`;
 * les autres dépôts, services et use-cases restent internes au domaine.
 */
@Module({
  imports: [DatabaseModule, CommonModule, AccountingModule],
  providers: [
    TaxObligationTypesRepository,
    TaxObligationTypesService,
    TaxRegimesRepository,
    TaxRegimesService,
    OrganizationRegimeAssignmentsRepository,
    OrganizationRegimeAssignmentsService,
    RuleSetsRepository,
    RuleSetsService,
    RulesRepository,
    RulesService,
    RuleTestCasesRepository,
    RuleTestCasesService,
    OrganizationObligationsRepository,
    OrganizationObligationsService,
    TaxCalculationsRepository,
    TaxCalculationsService,
    TaxCalculationEntriesRepository,
    TaxCalculationEntriesService,
    TaxEngineClient,
    PublishRuleSetUseCase,
    RunRuleTestCaseUseCase,
    PreviewRuleTestCaseUseCase,
    GenerateObligationsUseCase,
    CalculateUseCase,
    PlatformTaxScopeRepository,
    SetPlatformTaxScopeUseCase,
  ],
  controllers: [
    PlatformObligationTypesController,
    ObligationTypesController,
    PlatformRegimesController,
    RegimesController,
    RegimeAssignmentsController,
    PlatformRuleSetsController,
    PlatformRulesController,
    PlatformRuleTestCasesController,
    ObligationsController,
    PlatformOrganizationObligationsController,
    PlatformTaxScopeController,
    TaxCalculationsController,
    TaxCalculationEntriesController,
  ],
  exports: [GenerateObligationsUseCase],
})
export class TaxModule {}

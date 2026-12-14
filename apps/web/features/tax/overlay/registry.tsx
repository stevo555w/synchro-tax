/**
 * Registre central des overlays Tax de la plateforme.
 *
 * Le layout fiscal fournit ce registre à `ResourceOverlay`; les pages de
 * chaque ressource conservent leurs listes/tableaux, tandis que leurs fiches
 * et formulaires sont assemblés ici pour partager le même cycle de vie
 * d’overlay. Les appels API restent l’autorité pour les contrôles d’accès.
 *
 * Les ressources Tax sont ajoutées à cette map lorsqu’elles exposent une
 * fiche ou un formulaire piloté par le routeur d’overlay.
 */
import type { ResourceRegistry } from '@/components/layout/resource-overlay';

import { TaxObligationTypesDetails } from '../obligation-types/details';
import { TaxObligationTypesForm } from '../obligation-types/form';
import { TaxRegimeDetails } from '../regimes/details';
import { TaxRegimeForm } from '../regimes/form';
import { TaxRuleSetDetails } from '../rule-sets/details';
import { TaxRuleSetForm } from '../rule-sets/form';
import { TaxRuleTestCaseDetails } from '../rule-test-cases/details';
import { TaxRuleTestCaseForm } from '../rule-test-cases/form';
import { TaxRuleDetails } from '../rules/details';
import { TaxRuleForm } from '../rules/form';

/** Ressources Tax plateforme dont les détails et formulaires sont routés en overlay. */
export const taxRegistry: ResourceRegistry = {
  'obligation-types': {
    labelKey: 'admin.tax.obligationTypes.singular',
    Details: TaxObligationTypesDetails,
    Form: TaxObligationTypesForm,
  },
  regimes: {
    labelKey: 'admin.tax.regimes.singular',
    Details: TaxRegimeDetails,
    Form: TaxRegimeForm,
  },
  'rule-sets': {
    labelKey: 'admin.tax.ruleSets.singular',
    Details: TaxRuleSetDetails,
    Form: TaxRuleSetForm,
  },
  rules: {
    labelKey: 'admin.tax.rules.singular',
    Details: TaxRuleDetails,
    Form: TaxRuleForm,
  },
  'rule-test-cases': {
    labelKey: 'admin.tax.ruleTestCases.singular',
    Details: TaxRuleTestCaseDetails,
    Form: TaxRuleTestCaseForm,
  },
};

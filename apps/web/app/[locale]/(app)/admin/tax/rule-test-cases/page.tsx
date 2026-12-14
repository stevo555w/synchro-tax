/**
 * Page d’administration des scénarios de validation des règles Tax.
 *
 * L’accès à l’espace plateforme est protégé par le layout Tax; le catalogue
 * client consomme les hooks typés qui centralisent les appels API et erreurs.
 *
 * @returns Catalogue de scénarios de test.
 */
import { TaxRuleTestCasesList } from '@/features/tax/rule-test-cases/list';

export default function TaxRuleTestCasesPage() {
  return <TaxRuleTestCasesList />;
}

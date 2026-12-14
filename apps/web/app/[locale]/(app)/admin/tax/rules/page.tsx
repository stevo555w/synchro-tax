/**
 * Route de consultation des règles fiscales de la plateforme.
 *
 * L’accès est protégé par le layout Tax; la liste client utilise les hooks
 * OpenAPI et conserve les interactions d’overlay dans l’URL.
 */
import { TaxRulesList } from '@/features/tax/rules/list';

/** Rend le catalogue des règles, ses filtres et ses deux présentations. */
export default function TaxRulesPage() {
  return <TaxRulesList />;
}

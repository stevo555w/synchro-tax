/**
 * Page d’entrée de l’administration du catalogue global des types
 * d’obligations.
 *
 * L’orchestration de la recherche, des deux modes de présentation et des
 * actions de gestion appartient au composant dédié de la feature.
 */
import { TaxObligationTypesList } from '@/features/tax/obligation-types/list';

/**
 * Affiche le catalogue plateforme et ses actions d’administration.
 *
 * @returns La vue catalogue en portée plateforme.
 */
export default function TaxObligationTypesPage() {
  return <TaxObligationTypesList scope="platform" />;
}

/**
 * Détail en lecture seule d’un régime accessible à l’organisation.
 *
 * @param props Paramètres asynchrones du tenant et de la ressource.
 * @returns Fiche Tax qui laisse l’API masquer les régimes non applicables.
 */
import { OrganizationTaxRegimeDetails } from '@/features/tax/regimes/organization-details';

export default async function OrganizationTaxRegimeDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; id: string }>;
}) {
  const { organizationId, id } = await params;
  return <OrganizationTaxRegimeDetails organizationId={organizationId} id={id} />;
}

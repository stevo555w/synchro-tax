/**
 * Fiche en lecture seule d’une affectation de régime.
 *
 * @param props Paramètres asynchrones fournis par le segment organisationnel.
 * @returns Détail tenant-scoped chargé depuis la session active.
 */
import { TaxRegimeAssignmentDetails } from '@/features/tax/regime-assignments/details';

export default async function OrganizationRegimeAssignmentDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; id: string }>;
}) {
  const { organizationId, id } = await params;
  return <TaxRegimeAssignmentDetails organizationId={organizationId} id={id} />;
}

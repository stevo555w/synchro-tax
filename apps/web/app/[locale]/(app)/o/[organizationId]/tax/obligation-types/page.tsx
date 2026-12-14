/**
 * Page de consultation des types d’obligations proposés à l’organisation.
 *
 * Le layout fiscal vérifie `tax.read`. L’identifiant de route est transmis
 * au composant client uniquement pour isoler son cache; l’API déduit
 * l’organisation active depuis la session et retourne les types actifs
 * globaux et ceux de son pays.
 *
 * @param props Paramètres asynchrones du segment organisationnel.
 * @returns Catalogue organisationnel en lecture seule.
 */
import { TaxObligationTypesList } from '@/features/tax/obligation-types/list';

export default async function OrganizationTaxObligationTypesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  return <TaxObligationTypesList scope="organization" organizationId={organizationId} />;
}

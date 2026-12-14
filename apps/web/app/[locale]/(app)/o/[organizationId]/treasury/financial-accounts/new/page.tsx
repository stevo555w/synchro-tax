import { TreasuryUnavailablePage } from '@/features/treasury/read-views';

export default async function NewFinancialAccountPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return (
    <TreasuryUnavailablePage
      title="Création de compte indisponible"
      description="Les comptes financiers sont consultables, mais l’API n’expose pas leur création ou modification."
      notice="Aucun compte ni solde n’a été créé. Les soldes d’ouverture affichés sur les comptes existants sont les valeurs enregistrées par le backend."
      backHref={`/o/${organizationId}/treasury/financial-accounts`}
      backLabel="Retour aux comptes"
    />
  );
}

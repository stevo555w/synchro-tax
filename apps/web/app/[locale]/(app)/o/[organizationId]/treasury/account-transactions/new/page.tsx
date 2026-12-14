import { TreasuryUnavailablePage } from '@/features/treasury/read-views';

export default async function NewAccountTransactionPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return (
    <TreasuryUnavailablePage
      title="Ajout de mouvement indisponible"
      description="Les mouvements sont consultables, mais ne peuvent pas être saisis manuellement depuis cette page."
      notice="Le rapprochement match-transactions n’est pas implémenté. Les mouvements qui proviendraient d’un relevé ne peuvent pas non plus être générés tant que import-statement et apply-import ne sont pas disponibles."
      backHref={`/o/${organizationId}/treasury/account-transactions`}
      backLabel="Retour aux mouvements"
    />
  );
}

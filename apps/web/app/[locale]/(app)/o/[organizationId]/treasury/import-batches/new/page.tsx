import { TreasuryUnavailablePage } from '@/features/treasury/read-views';

export default async function NewImportBatchPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return (
    <TreasuryUnavailablePage
      title="Import indisponible"
      description="L’import de relevé ne peut pas encore être démarré depuis l’espace utilisateur."
      notice="Le cas d’usage backend import-statement n’est pas implémenté et aucune route de création de lot n’est exposée. Aucun fichier ni mouvement ne sera importé ici."
      backHref={`/o/${organizationId}/treasury/import-batches`}
      backLabel="Retour aux lots d’import"
    />
  );
}

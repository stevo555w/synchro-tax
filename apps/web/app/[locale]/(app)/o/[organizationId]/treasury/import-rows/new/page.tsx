import { TreasuryUnavailablePage } from '@/features/treasury/read-views';

export default async function NewImportRowPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return (
    <TreasuryUnavailablePage
      title="Création de ligne indisponible"
      description="Les lignes sont générées à partir d’un import de relevé."
      notice="Les lignes ne peuvent pas être créées séparément. Le cas d’usage d’import import-statement n’est pas implémenté."
      backHref={`/o/${organizationId}/treasury/import-rows`}
      backLabel="Retour aux lignes d’import"
    />
  );
}

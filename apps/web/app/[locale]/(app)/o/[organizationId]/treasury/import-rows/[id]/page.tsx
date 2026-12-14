import type { ImportRow } from '@/features/treasury/import-rows/api';
import { TreasuryRecordDetails } from '@/features/treasury/read-views';
import { isNotFound } from '@/lib/api/errors';
import { serverHttp } from '@/lib/api/server';
import { requireSession } from '@/lib/auth/session';
import type { Locale } from '@/i18n/routing';
import { notFound } from 'next/navigation';

export default async function ImportRowDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  const session = await requireSession(locale);
  if (session.currentOrganizationId !== organizationId || !/^[1-9]\d*$/.test(id)) notFound();
  let row: ImportRow;
  try {
    row = await serverHttp.get<ImportRow>(
      `/v1/organizations/${organizationId}/treasury/import-rows/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }

  return (
    <TreasuryRecordDetails
      title={`Ligne ${row.row_number}`}
      description={`Lot ${row.batch_id} · ${row.status}`}
      backHref={`/o/${organizationId}/treasury/import-rows`}
      notice="Cette ligne reflète les données enregistrées. Le cas d’usage d’import et d’application du lot n’est pas disponible côté backend."
      fields={[
        {
          label: 'Lot d’import',
          value: row.batch_id,
          href: `/o/${organizationId}/treasury/import-batches/${row.batch_id}`,
        },
        { label: 'Code d’erreur', value: row.error_code ?? '—' },
        { label: 'Détail de l’erreur', value: row.error_detail ?? '—' },
        { label: 'Type de ressource créée', value: row.target_type ?? '—' },
        { label: 'Identifiant de la ressource créée', value: row.target_id ?? '—' },
        { label: 'Empreinte de dédoublonnage', value: row.fingerprint ?? '—' },
        { label: 'Données reçues', value: JSON.stringify(row.raw) },
      ]}
    />
  );
}

import type { ImportRow } from '@/features/treasury/import-rows/api';
import { TreasuryRecordList } from '@/features/treasury/read-views';
import { serverHttp } from '@/lib/api/server';
import { requireSession } from '@/lib/auth/session';
import type { Locale } from '@/i18n/routing';
import { notFound } from 'next/navigation';

export default async function ImportRowsPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  const session = await requireSession(locale);
  if (session.currentOrganizationId !== organizationId) notFound();
  const rows = await serverHttp.get<ImportRow[]>(
    `/v1/organizations/${organizationId}/treasury/import-rows`,
    { locale: locale as Locale, query: { limit: 200 } },
  );

  return (
    <TreasuryRecordList
      title="Lignes d’import"
      description="Lignes reçues et résultat de traitement."
      notice="Les lignes d’import sont consultables, mais le backend ne permet pas encore d’exécuter l’import ni d’appliquer le lot (cas d’usage import-statement et apply-import non implémentés)."
      records={rows.map((row) => ({
        id: row.id,
        title: `Lot ${row.batch_id} · ligne ${row.row_number}`,
        description: row.error_detail ?? row.error_code ?? JSON.stringify(row.raw),
        status: row.status,
        href: `/o/${organizationId}/treasury/import-rows/${row.id}`,
      }))}
    />
  );
}

import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { getDeclarationEvent } from '@/features/declarations/declaration-cases/api';
import type { DeclarationEvent } from '@/features/declarations/types';
import { isNotFound } from '@/lib/api/errors';

export default async function DeclarationEventDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; id: string }>;
}) {
  const { organizationId, id } = await params;
  let event: DeclarationEvent;
  try {
    event = await getDeclarationEvent(organizationId, id);
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  return (
    <PageContainer as="main" size="narrow">
      <PageHeader
        title="Événement de déclaration"
        description={`Événement ${event.id} · ${new Date(event.occurred_at).toLocaleString()}`}
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/declarations/declaration-cases/${event.declaration_case_id}`}
          >
            Ouvrir le dossier
          </Link>
        }
      />
      <section className="bg-card grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <Field label="Type d’événement" value={event.event_type} />
        <Field
          label="Transition"
          value={
            event.to_status
              ? `${event.from_status ?? 'Création'} → ${event.to_status}`
              : 'Sans transition de statut'
          }
        />
        <Field
          label="Acteur"
          value={event.actor_user_id ?? event.actor_system ?? 'Non renseigné'}
        />
        <Field label="Référence externe" value={event.external_reference ?? 'Aucune'} />
        <div className="sm:col-span-2">
          <Field label="Note" value={event.note ?? 'Aucune note'} />
        </div>
      </section>
    </PageContainer>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 break-all text-sm font-medium">{value}</p>
    </div>
  );
}

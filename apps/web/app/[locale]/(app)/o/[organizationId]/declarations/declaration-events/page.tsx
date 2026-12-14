import { Link } from '@/i18n/navigation';
import { listOrganizationDeclarationEvents } from '@/features/declarations/declaration-cases/api';

export default async function DeclarationEventsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const events = await listOrganizationDeclarationEvents(organizationId);
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-8">
      <header>
        <Link className="text-sm underline" href={`/o/${organizationId}/declarations`}>
          ← Déclarations
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">Historique des déclarations</h1>
      </header>
      {events.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-5 text-sm">
          Aucun événement enregistré.
        </p>
      ) : (
        <ol className="space-y-3 border-l pl-5">
          {events.map((event) => (
            <li className="relative rounded-lg border p-4" key={event.id}>
              <span className="bg-primary absolute -left-[1.65rem] top-5 size-2 rounded-full" />
              <Link
                className="font-medium underline-offset-4 hover:underline"
                href={`/o/${organizationId}/declarations/declaration-events/${event.id}`}
              >
                {event.to_status
                  ? `${event.from_status ?? 'Créé'} → ${event.to_status}`
                  : event.event_type}
              </Link>
              <p className="text-muted-foreground text-sm">
                {new Date(event.occurred_at).toLocaleString()}
                {event.note ? ` · ${event.note}` : ''}
              </p>
              <Link
                className="mt-2 inline-block text-xs underline"
                href={`/o/${organizationId}/declarations/declaration-cases/${event.declaration_case_id}`}
              >
                Voir le dossier associé
              </Link>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}

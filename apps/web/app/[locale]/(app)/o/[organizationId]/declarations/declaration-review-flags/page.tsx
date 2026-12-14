import { Link } from '@/i18n/navigation';
import { listOrganizationDeclarationReviewFlags } from '@/features/declarations/declaration-cases/api';

export default async function DeclarationReviewFlagsPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ openOnly?: string }>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  const openOnly = query.openOnly !== 'false';
  const flags = await listOrganizationDeclarationReviewFlags(organizationId, openOnly);
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-8">
      <header>
        <Link className="text-sm underline" href={`/o/${organizationId}/declarations`}>
          ← Déclarations
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">Alertes de revue</h1>
        <p className="text-muted-foreground text-sm">
          Alertes générées quand une écriture comptable liée à une déclaration est corrigée ou
          annulée.
        </p>
      </header>
      <form
        action={`/o/${organizationId}/declarations/declaration-review-flags`}
        className="flex items-center gap-2"
      >
        <label className="text-sm" htmlFor="openOnly">
          Filtre
        </label>
        <select
          className="bg-background rounded-md border px-3 py-2 text-sm"
          defaultValue={openOnly ? 'true' : 'false'}
          id="openOnly"
          name="openOnly"
        >
          <option value="true">Alertes ouvertes</option>
          <option value="false">Toutes les alertes</option>
        </select>
        <button className="rounded-md border px-3 py-2 text-sm" type="submit">
          Appliquer
        </button>
      </form>
      {flags.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-5 text-sm">
          Aucune alerte pour ce filtre.
        </p>
      ) : (
        <div className="space-y-3">
          {flags.map((flag) => (
            <article className="rounded-lg border p-4" key={flag.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link
                    className="font-medium underline"
                    href={`/o/${organizationId}/declarations/declaration-review-flags/${flag.id}`}
                  >
                    {flag.reason === 'entry_corrected' ? 'Écriture corrigée' : 'Écriture annulée'}
                  </Link>
                  <p className="text-muted-foreground text-sm">
                    Écriture {flag.accounting_entry_id} · détectée le{' '}
                    {new Date(flag.detected_at).toLocaleString()}
                  </p>
                </div>
                <span className="rounded-full border px-3 py-1 text-xs">
                  {flag.resolved_at ? 'Résolue' : 'Ouverte'}
                </span>
              </div>
              <Link
                className="mt-3 inline-block text-sm underline"
                href={`/o/${organizationId}/declarations/declaration-cases/${flag.declaration_case_id}`}
              >
                Ouvrir le dossier concerné
              </Link>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

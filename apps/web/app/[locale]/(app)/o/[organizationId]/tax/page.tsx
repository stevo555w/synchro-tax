/**
 * Page d’accueil de l’espace fiscal de l’organisation.
 *
 * En mode démonstration, le tableau fiscal existant reste inchangé. Pour les
 * organisations réelles, les liens ouvrent les catalogues et l’historique
 * servis par les endpoints de session. Le serveur déduit le tenant actif;
 * l’identifiant de route sert seulement à la navigation et au cache client.
 *
 * @param props Paramètres asynchrones contenant l’identifiant de route.
 * @returns Vue de démonstration ou accueil fiscal avec accès aux types.
 */
import { Link } from '@/i18n/navigation';
import { DemoTaxOverview } from '@/components/tax/demo-tax-overview';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';
import { orgPaths } from '@/lib/constants/routes';

export default async function TaxPage({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoTaxOverview organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 md:px-6">
      <section className="border-border bg-card text-card-foreground rounded-2xl border p-6 shadow-sm md:p-8">
        <p className="text-primary text-sm font-medium">ESPACE FISCAL</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Situation fiscale</h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
          Consultez les régimes proposés à votre organisation et l’historique des périodes que vous
          avez déclarées. Les régimes disponibles sont déterminés par le pays enregistré.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href={orgPaths(organizationId).taxRegimes}
            className="bg-primary text-primary-foreground inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium hover:opacity-90"
          >
            Consulter les régimes applicables
          </Link>
          <Link
            href={orgPaths(organizationId).taxRegimeAssignments}
            className="border-border bg-background hover:bg-muted inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium"
          >
            Historique des affectations
          </Link>
          <Link
            href={orgPaths(organizationId).taxObligationTypes}
            className="border-border bg-background hover:bg-muted inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium"
          >
            Types d’obligations applicables
          </Link>
        </div>
      </section>
    </main>
  );
}

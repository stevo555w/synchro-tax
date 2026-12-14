import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

export default function NewAppListingPage() {
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="App Platform"
        title="Nouvelle application"
        description="Création de fiche indisponible."
      />
      <section className="rounded-xl border border-dashed p-6">
        <p className="text-muted-foreground text-sm">
          Aucune route backend de création de fiche application n’est exposée. La création doit
          passer par le parcours partenaire avant une revue par l’administration.
        </p>
        <Link
          className="text-primary mt-4 inline-block text-sm underline"
          href={adminPaths.appPlatform}
        >
          Retour au catalogue
        </Link>
      </section>
    </PageContainer>
  );
}

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

export default function NewAppVersionPage() {
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="App Platform"
        title="Nouvelle version"
        description="Création et publication réservées au parcours éditeur actuellement disponible."
      />
      <section className="rounded-xl border border-dashed p-6">
        <p className="text-muted-foreground text-sm">
          Aucune route admin de création ou de modification de version n’est exposée. Les versions
          existantes restent consultables.
        </p>
        <Link
          className="text-primary mt-4 inline-block text-sm underline"
          href={adminPaths.appPlatformVersions}
        >
          Retour aux versions
        </Link>
      </section>
    </PageContainer>
  );
}

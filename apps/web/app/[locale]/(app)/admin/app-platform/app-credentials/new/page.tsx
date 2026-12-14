import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

export default function NewAppCredentialPage() {
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="App Platform"
        title="Nouvel identifiant OAuth"
        description="Création d’identifiant indisponible."
      />
      <section className="rounded-xl border border-dashed p-6">
        <p className="text-muted-foreground text-sm">
          Aucune route admin ne crée, ne fait tourner ou ne révoque les identifiants. Les secrets ne
          peuvent pas être relus depuis la base.
        </p>
        <Link
          className="text-primary mt-4 inline-block text-sm underline"
          href={adminPaths.appPlatformCredentials}
        >
          Retour aux identifiants
        </Link>
      </section>
    </PageContainer>
  );
}

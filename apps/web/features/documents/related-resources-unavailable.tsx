import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export function RelatedDocumentResourceUnavailable({ title }: { title: string }) {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title={title}
        description="Cette ressource n’a pas encore de route API organisationnelle active."
      />
      <section className="text-muted-foreground rounded-xl border border-dashed p-5 text-sm">
        Les contrôleurs de rattachement et d’horodatage existent dans le dépôt, mais seuls les
        endpoints Documents sont enregistrés dans DocumentsModule. Cette page n’affiche donc aucune
        donnée de démonstration et ne propose pas d’action simulée.
      </section>
    </PageContainer>
  );
}

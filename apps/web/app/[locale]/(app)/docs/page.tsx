import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function DocsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const isEnglish = locale === 'en';

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={isEnglish ? 'Documentation' : 'Documentation'}
        title={isEnglish ? 'Docs' : 'Documentation'}
        description={
          isEnglish
            ? 'In-app documentation is not available yet.'
            : 'La documentation intégrée n’est pas encore disponible.'
        }
      />
      <p
        role="status"
        className="text-muted-foreground mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
      >
        {isEnglish
          ? 'No documentation content or sample API data is shown here yet.'
          : 'Aucun contenu documentaire ni donnée API d’exemple n’est affiché ici pour le moment.'}
      </p>
    </PageContainer>
  );
}

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function NewDeclarationReviewFlagPage() {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title="Créer une alerte de revue"
        description="Les alertes sont générées automatiquement par le backend lorsqu’une écriture liée à une déclaration est corrigée ou annulée. Il n’existe pas de route pour en créer manuellement."
      />
    </PageContainer>
  );
}

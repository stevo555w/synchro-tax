import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

/**
 * Page placeholder — Suggestions de types de produits.
 *
 * Référentiel GLOBAL partagé entre toutes les organisations.
 *
 * TODO :
 *   1. Implémenter la table (features/marketplace/suggestions/table/*).
 *   2. Brancher les hooks CRUD (features/marketplace/hooks/*).
 *   3. Ajouter les actions de ligne + mutations (create/update/delete).
 */
export default function Page() {
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Marketplace"
        title="Suggestions de types de produits"
        description="Référentiel global, partagé entre toutes les organisations."
      />
      <p className="text-muted-foreground text-sm">
        TODO : implémenter la table + les queries + les actions.
      </p>
    </PageContainer>
  );
}

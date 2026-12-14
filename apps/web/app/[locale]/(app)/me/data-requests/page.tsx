import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function DataRequestsPage() {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        eyebrow="Compte · Confidentialité"
        title="Demandes de données indisponibles"
        description="Le contrôleur backend de ces demandes n’a pas encore de contexte utilisateur exploitable. Aucun historique fictif n’est affiché."
      />
      <p
        role="status"
        className="text-muted-foreground mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
      >
        Consultez les consentements et les préférences de notification depuis votre espace personnel
        en attendant l’activation de cette API.
      </p>
    </PageContainer>
  );
}

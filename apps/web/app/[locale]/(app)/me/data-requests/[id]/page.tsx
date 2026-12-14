import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function DataRequestDetailPage() {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        eyebrow="Compte · Confidentialité"
        title="Détail de demande indisponible"
        description="La route de lecture backend ne fournit pas encore un contexte utilisateur fiable pour ce dossier."
      />
      <p
        role="status"
        className="text-muted-foreground mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
      >
        Aucun détail fictif n’est affiché.
      </p>
    </PageContainer>
  );
}

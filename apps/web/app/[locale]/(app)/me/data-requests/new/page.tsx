import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function NewDataRequestPage() {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        eyebrow="Compte · Confidentialité"
        title="Nouvelle demande indisponible"
        description="Le backend n’expose pas de route utilisateur pour créer une demande d’accès, de rectification ou d’effacement des données."
      />
      <p
        role="status"
        className="text-muted-foreground mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
      >
        Le formulaire est désactivé jusqu’à la disponibilité d’un endpoint sécurisé.
      </p>
    </PageContainer>
  );
}

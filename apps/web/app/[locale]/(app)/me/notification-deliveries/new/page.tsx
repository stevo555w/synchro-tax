import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function NewNotificationDeliveryPage() {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        eyebrow="Compte · Notifications"
        title="Création indisponible"
        description="Les livraisons sont générées par les événements du système. L’API n’expose pas de route permettant à un utilisateur de créer ou de relancer un envoi."
      />
      <p
        role="status"
        className="text-muted-foreground mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
      >
        Aucun envoi ne sera simulé depuis cette page.
      </p>
    </PageContainer>
  );
}

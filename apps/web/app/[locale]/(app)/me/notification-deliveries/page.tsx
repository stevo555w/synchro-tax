import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function NotificationDeliveriesPage() {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        eyebrow="Compte · Notifications"
        title="Historique des envois indisponible"
        description="L’API ne fournit pas encore une liste personnelle fiable des livraisons de notifications. Aucun historique de démonstration n’est affiché."
      />
      <p
        role="status"
        className="text-muted-foreground mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
      >
        Les préférences et les notifications reçues restent accessibles depuis les pages
        correspondantes du compte.
      </p>
    </PageContainer>
  );
}

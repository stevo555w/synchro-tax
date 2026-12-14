/**
 * Rôle : Page détail de `import_batches`. Affiche la ligne, son historique (audit_timeline) et les actions autorisées selon les permissions.
 *
 * Dépend de :
 *   - apps/web/features/treasury/import-batches/api.ts
 *   - apps/web/components/common/audit-timeline.tsx
 *
 * Ressources DB touchées : import_batches
 *
 * À implémenter :
 *   - export default async function ImportBatchesDetailPage({ params })
 *
 * À respecter :
 *   - Vérifier côté serveur que l'utilisateur a bien accès à cette ressource.
 *   - Afficher Not Found si la ressource n'existe pas OU n'est pas accessible (ne jamais révéler l'existence).
 *
 * Migrations d'origine : 0017_treasury_ledger
 */
import { notFound } from 'next/navigation';

import { DemoImportBatchDetail } from '@/components/treasury/demo-treasury';
import { demoImportBatches } from '@/features/treasury/demo-data';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId?: string; id: string }>;
}) {
  const { id, organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    if (!demoImportBatches.some((batch) => batch.id === id)) notFound();
    return <DemoImportBatchDetail batchId={id} organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Détail du lot d’import</h1>
      <p className="text-muted-foreground text-sm">
        Le lot réel sera chargé depuis le service de trésorerie.
      </p>
    </main>
  );
}

/**
 * Rôle : Page détail de `accounting_entries`. Affiche la ligne, son historique (audit_timeline) et les actions autorisées selon les permissions.
 *
 * Dépend de :
 *   - apps/web/features/accounting/accounting-entries/api.ts
 *   - apps/web/components/common/audit-timeline.tsx
 *
 * Ressources DB touchées : accounting_entries
 *
 * À implémenter :
 *   - export default async function AccountingEntriesDetailPage({ params })
 *
 * À respecter :
 *   - Vérifier côté serveur que l'utilisateur a bien accès à cette ressource.
 *   - Afficher Not Found si la ressource n'existe pas OU n'est pas accessible (ne jamais révéler l'existence).
 *
 * Migrations d'origine : 0004_accounting
 */
import { notFound } from 'next/navigation';

import { DemoAccountingEntryDetail } from '@/components/accounting/demo-entries';
import { demoAccountingEntries } from '@/features/accounting/accounting-entries/demo-data';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId?: string; id: string }>;
}) {
  const { id, organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    const entry = demoAccountingEntries.find((item) => item.id === id);
    if (!entry) notFound();
    return <DemoAccountingEntryDetail entry={entry} organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Détail de l’écriture comptable</h1>
      <p className="text-muted-foreground text-sm">
        L’écriture réelle sera chargée depuis le service comptable.
      </p>
    </main>
  );
}

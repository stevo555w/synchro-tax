/**
 * Rôle : Page détail de `organization_obligations`. Affiche la ligne, son historique (audit_timeline) et les actions autorisées selon les permissions.
 *
 * Dépend de :
 *   - apps/web/features/tax/api/index.ts
 *   - apps/web/components/common/audit-timeline.tsx
 *
 * Ressources DB touchées : organization_obligations
 *
 * À implémenter :
 *   - export default async function OrganizationObligationsDetailPage({ params })
 *
 * À respecter :
 *   - Vérifier côté serveur que l'utilisateur a bien accès à cette ressource.
 *   - Afficher Not Found si la ressource n'existe pas OU n'est pas accessible (ne jamais révéler l'existence).
 *
 * Migrations d'origine : 0007_tax_declarations
 */
import { notFound } from 'next/navigation';

import { DemoObligationDetail } from '@/components/tax/demo-obligations';
import { demoObligations } from '@/features/tax/obligation-types/table/organization-obligations/demo-data';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId?: string; id: string }>;
}) {
  const { id, organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    const obligation = demoObligations.find((item) => item.id === id);
    if (!obligation) notFound();
    return <DemoObligationDetail obligation={obligation} organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Détail de l’obligation fiscale</h1>
      <p className="text-muted-foreground text-sm">
        La fiche réelle sera chargée depuis le service fiscal.
      </p>
    </main>
  );
}

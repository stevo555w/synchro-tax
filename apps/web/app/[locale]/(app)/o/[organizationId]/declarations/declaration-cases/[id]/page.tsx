/**
 * Rôle : Page détail de `declaration_cases`. Affiche la ligne, son historique (audit_timeline) et les actions autorisées selon les permissions.
 *
 * Dépend de :
 *   - apps/web/features/declarations/declaration-cases/api.ts
 *   - apps/web/components/common/audit-timeline.tsx
 *
 * Ressources DB touchées : declaration_cases
 *
 * À implémenter :
 *   - export default async function DeclarationCasesDetailPage({ params })
 *
 * À respecter :
 *   - Vérifier côté serveur que l'utilisateur a bien accès à cette ressource.
 *   - Afficher Not Found si la ressource n'existe pas OU n'est pas accessible (ne jamais révéler l'existence).
 *
 * Migrations d'origine : 0007_tax_declarations
 */
import { notFound } from 'next/navigation';

import { DemoDeclarationDetail } from '@/components/declarations/demo-declarations';
import { demoDeclarations } from '@/features/declarations/demo-data';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId?: string; id: string }>;
}) {
  const { id, organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    const declaration = demoDeclarations.find((item) => item.id === id);
    if (!declaration) notFound();
    return <DemoDeclarationDetail declaration={declaration} organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Détail du dossier de déclaration</h1>
      <p className="text-muted-foreground text-sm">
        Le dossier réel sera chargé depuis le service fiscal.
      </p>
    </main>
  );
}

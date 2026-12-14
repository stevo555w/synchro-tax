/**
 * Rôle : Page liste de `financial_accounts`. Affiche ResourceTable avec colonnes traduites, filtres, pagination curseur, états chargement/vide/erreur/accès refusé. Bouton 'Créer' si permission accordée.
 *
 * Dépend de :
 *   - apps/web/features/treasury/financial-accounts/columns.tsx
 *   - apps/web/features/treasury/financial-accounts/api.ts
 *
 * Ressources DB touchées : financial_accounts
 *
 * À implémenter :
 *   - export default async function FinancialAccountsListPage({ params, searchParams })
 *
 * À respecter :
 *   - Server Component — passe par features/{fk}/{k}/api.ts.
 *   - Toute vérification d'autorisation réelle est côté serveur.
 *   - PermissionGate côté client = UX uniquement, pas sécurité.
 *
 * Migrations d'origine : 0017_treasury_ledger
 */
import { DemoFinancialAccountsPage } from '@/components/treasury/demo-treasury';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ limit?: string; cursor?: string }>;
}) {
  await searchParams;
  const { organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoFinancialAccountsPage organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">Comptes financiers</h1>
      <p className="text-muted-foreground text-sm">
        Les comptes réels seront chargés depuis le service de trésorerie.
      </p>
    </main>
  );
}

/**
 * Rôle : Page liste de `account_transactions`. Affiche ResourceTable avec colonnes traduites, filtres, pagination curseur, états chargement/vide/erreur/accès refusé. Bouton 'Créer' si permission accordée.
 *
 * Dépend de :
 *   - apps/web/features/treasury/account-transactions/columns.tsx
 *   - apps/web/features/treasury/account-transactions/api.ts
 *
 * Ressources DB touchées : account_transactions
 *
 * À implémenter :
 *   - export default async function AccountTransactionsListPage({ params, searchParams })
 *
 * À respecter :
 *   - Server Component — passe par features/{fk}/{k}/api.ts.
 *   - Toute vérification d'autorisation réelle est côté serveur.
 *   - PermissionGate côté client = UX uniquement, pas sécurité.
 *
 * Migrations d'origine : 0017_treasury_ledger
 */
import { DemoTransactionsPage } from '@/components/treasury/demo-treasury';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{
    search?: string | string[];
    account?: string | string[];
    match_status?: string | string[];
    source?: string | string[];
  }>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return (
      <DemoTransactionsPage
        organizationId={organizationId}
        search={firstValue(query.search)}
        accountId={firstValue(query.account) || 'all'}
        matchStatus={firstValue(query.match_status) || 'all'}
        source={firstValue(query.source) || 'all'}
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">Mouvements de comptes</h1>
      <p className="text-muted-foreground text-sm">
        Les mouvements réels seront chargés depuis le service de trésorerie.
      </p>
    </main>
  );
}

function firstValue(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

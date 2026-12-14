/**
 * Rôle : Page liste de `accounting_entries`. Affiche ResourceTable avec colonnes traduites, filtres, pagination curseur, états chargement/vide/erreur/accès refusé. Bouton 'Créer' si permission accordée.
 *
 * Dépend de :
 *   - apps/web/features/accounting/accounting-entries/columns.tsx
 *   - apps/web/features/accounting/accounting-entries/api.ts
 *
 * Ressources DB touchées : accounting_entries
 *
 * À implémenter :
 *   - export default async function AccountingEntriesListPage({ params, searchParams })
 *
 * À respecter :
 *   - Server Component — passe par features/{fk}/{k}/api.ts.
 *   - Toute vérification d'autorisation réelle est côté serveur.
 *   - PermissionGate côté client = UX uniquement, pas sécurité.
 *
 * Migrations d'origine : 0004_accounting
 */
import { DemoAccountingEntriesPage } from '@/components/accounting/demo-entries';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{
    search?: string | string[];
    kind?: string | string[];
    document?: string | string[];
    status?: string | string[];
  }>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return (
      <DemoAccountingEntriesPage
        organizationId={organizationId}
        search={firstValue(query.search)}
        kind={firstValue(query.kind) || 'all'}
        document={firstValue(query.document) || 'all'}
        status={firstValue(query.status) || 'all'}
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">Recettes et dépenses</h1>
      <p className="text-muted-foreground text-sm">
        Les écritures réelles seront chargées depuis le service comptable.
      </p>
    </main>
  );
}

function firstValue(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

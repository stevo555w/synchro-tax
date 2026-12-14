/**
 * Rôle : Page liste de `declaration_cases`. Affiche ResourceTable avec colonnes traduites, filtres, pagination curseur, états chargement/vide/erreur/accès refusé. Bouton 'Créer' si permission accordée.
 *
 * Dépend de :
 *   - apps/web/features/declarations/declaration-cases/columns.tsx
 *   - apps/web/features/declarations/declaration-cases/api.ts
 *
 * Ressources DB touchées : declaration_cases
 *
 * À implémenter :
 *   - export default async function DeclarationCasesListPage({ params, searchParams })
 *
 * À respecter :
 *   - Server Component — passe par features/{fk}/{k}/api.ts.
 *   - Toute vérification d'autorisation réelle est côté serveur.
 *   - PermissionGate côté client = UX uniquement, pas sécurité.
 *
 * Migrations d'origine : 0007_tax_declarations
 */
import { DemoDeclarationsPage } from '@/components/declarations/demo-declarations';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{
    search?: string | string[];
    status?: string | string[];
    type?: string | string[];
  }>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return (
      <DemoDeclarationsPage
        organizationId={organizationId}
        search={firstValue(query.search)}
        status={firstValue(query.status) || 'all'}
        type={firstValue(query.type) || 'all'}
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">Déclarations</h1>
      <p className="text-muted-foreground text-sm">
        Les dossiers réels seront chargés depuis le service fiscal.
      </p>
    </main>
  );
}

function firstValue(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

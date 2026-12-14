/**
 * Rôle : Page liste de `organization_obligations`. Affiche ResourceTable avec colonnes traduites, filtres, pagination curseur, états chargement/vide/erreur/accès refusé. Bouton 'Créer' si permission accordée.
 *
 * Dépend de :
 *   - apps/web/features/tax/organization-obligations/columns.tsx
 *   - apps/web/features/tax/api/index.ts
 *
 * Ressources DB touchées : organization_obligations
 *
 * À implémenter :
 *   - export default async function OrganizationObligationsListPage({ params, searchParams })
 *
 * À respecter :
 *   - Server Component — passe par features/{fk}/{k}/api.ts.
 *   - Toute vérification d'autorisation réelle est côté serveur.
 *   - PermissionGate côté client = UX uniquement, pas sécurité.
 *
 * Migrations d'origine : 0007_tax_declarations
 */
import { DemoObligationsPage } from '@/components/tax/demo-obligations';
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
      <DemoObligationsPage
        organizationId={organizationId}
        search={firstValue(query.search)}
        status={firstValue(query.status)}
        type={firstValue(query.type)}
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">Obligations fiscales</h1>
      <p className="text-muted-foreground text-sm">
        La liste réelle sera chargée depuis le service fiscal.
      </p>
    </main>
  );
}

function firstValue(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

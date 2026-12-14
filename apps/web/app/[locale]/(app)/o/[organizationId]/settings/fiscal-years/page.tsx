/**
 * Rôle : Page liste de `fiscal_years`. Affiche ResourceTable avec colonnes traduites, filtres, pagination curseur, états chargement/vide/erreur/accès refusé. Bouton 'Créer' si permission accordée.
 *
 * Dépend de :
 *   - apps/web/features/organizations/fiscal-years/columns.tsx
 *   - apps/web/features/organizations/fiscal-years/api.ts
 *
 * Ressources DB touchées : fiscal_years
 *
 * À implémenter :
 *   - export default async function FiscalYearsListPage({ params, searchParams })
 *
 * À respecter :
 *   - Server Component — passe par features/{fk}/{k}/api.ts.
 *   - Toute vérification d'autorisation réelle est côté serveur.
 *   - PermissionGate côté client = UX uniquement, pas sécurité.
 *
 * Migrations d'origine : 0013_cemac_multicountry
 */
/** Page liste — squelette à compléter avec DataTable + filtres + pagination. */
export default async function ListPage({
  searchParams,
}: {
  searchParams: Promise<{ limit?: string; cursor?: string }>;
}) {
  await searchParams;
  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">fiscal-years</h1>
      <p className="text-muted-foreground text-sm">Liste à implémenter.</p>
    </main>
  );
}

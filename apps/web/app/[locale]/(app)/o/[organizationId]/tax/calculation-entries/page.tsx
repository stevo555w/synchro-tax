/**
 * Rôle : Page liste de `tax_calculation_entries`. Affiche ResourceTable avec colonnes traduites, filtres, pagination curseur, états chargement/vide/erreur/accès refusé. Bouton 'Créer' si permission accordée.
 *
 * Dépend de :
 *   - apps/web/features/tax/tax-calculation-entries/columns.tsx
 *   - apps/web/features/tax/api/index.ts
 *
 * Ressources DB touchées : tax_calculation_entries
 *
 * À implémenter :
 *   - export default async function TaxCalculationEntriesListPage({ params, searchParams })
 *
 * À respecter :
 *   - Server Component — passe par features/{fk}/{k}/api.ts.
 *   - Toute vérification d'autorisation réelle est côté serveur.
 *   - PermissionGate côté client = UX uniquement, pas sécurité.
 *
 * Migrations d'origine : 0007_tax_declarations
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
      <h1 className="text-2xl font-semibold">tax-calculation-entries</h1>
      <p className="text-muted-foreground text-sm">Liste à implémenter.</p>
    </main>
  );
}

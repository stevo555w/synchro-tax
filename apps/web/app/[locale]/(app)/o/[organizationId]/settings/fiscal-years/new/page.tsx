/**
 * Rôle : Page de création de `fiscal_years`. Monte le formulaire.
 *
 * Dépend de :
 *   - apps/web/features/organizations/fiscal-years/fiscal-years-form.tsx
 *
 * Ressources DB touchées : fiscal_years
 *
 * À implémenter :
 *   - export default function FiscalYearsNewPage()
 *
 * À respecter :
 *   - Le formulaire valide côté client pour l'UX, mais le serveur reste l'autorité finale.
 *
 * Migrations d'origine : 0013_cemac_multicountry
 */
/** Page création — squelette à compléter avec le formulaire réel. */
export default function NewPage() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold">Nouveau — new</h1>
      <p className="text-muted-foreground text-sm">Formulaire à implémenter.</p>
    </main>
  );
}

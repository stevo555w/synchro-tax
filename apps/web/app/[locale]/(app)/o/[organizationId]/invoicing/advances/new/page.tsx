/**
 * Rôle : Page de création de `customer_advances`. Monte le formulaire.
 *
 * Dépend de :
 *   - apps/web/features/invoicing/customer-advances/customer-advances-form.tsx
 *
 * Ressources DB touchées : customer_advances
 *
 * À implémenter :
 *   - export default function CustomerAdvancesNewPage()
 *
 * À respecter :
 *   - Le formulaire valide côté client pour l'UX, mais le serveur reste l'autorité finale.
 *
 * Migrations d'origine : 0018_commerce_payroll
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

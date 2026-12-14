/**
 * Rôle : Page de création de `invoice_deliveries`. Monte le formulaire.
 *
 * Dépend de :
 *   - apps/web/features/invoicing/invoice-deliveries/invoice-deliveries-form.tsx
 *
 * Ressources DB touchées : invoice_deliveries
 *
 * À implémenter :
 *   - export default function InvoiceDeliveriesNewPage()
 *
 * À respecter :
 *   - Le formulaire valide côté client pour l'UX, mais le serveur reste l'autorité finale.
 *
 * Migrations d'origine : 0019_channels_security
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

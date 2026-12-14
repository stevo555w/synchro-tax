/**
 * Rôle : Page de création de `organization_identifiers`. Monte le formulaire.
 *
 * Dépend de :
 *   - apps/web/features/organizations/identifiers/identifiers-form.tsx
 *
 * Ressources DB touchées : organization_identifiers
 *
 * À implémenter :
 *   - export default function OrganizationIdentifiersNewPage()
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

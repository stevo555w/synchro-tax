/**
 * Rôle : Page de création de `api_scopes`. Monte le formulaire.
 *
 * Dépend de :
 *   - apps/web/features/app-platform/api-scopes/api-scopes-form.tsx
 *
 * Ressources DB touchées : api_scopes
 *
 * À implémenter :
 *   - export default function ApiScopesNewPage()
 *
 * À respecter :
 *   - Le formulaire valide côté client pour l'UX, mais le serveur reste l'autorité finale.
 *
 * Migrations d'origine : 0020_app_platform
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

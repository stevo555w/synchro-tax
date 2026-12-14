/**
 * Rôle : Page détail de `api_rate_limit_policies`. Affiche la ligne, son historique (audit_timeline) et les actions autorisées selon les permissions.
 *
 * Dépend de :
 *   - apps/web/features/app-platform/api-rate-limit-policies/api.ts
 *   - apps/web/components/common/audit-timeline.tsx
 *
 * Ressources DB touchées : api_rate_limit_policies
 *
 * À implémenter :
 *   - export default async function ApiRateLimitPoliciesDetailPage({ params })
 *
 * À respecter :
 *   - Vérifier côté serveur que l'utilisateur a bien accès à cette ressource.
 *   - Afficher Not Found si la ressource n'existe pas OU n'est pas accessible (ne jamais révéler l'existence).
 *
 * Migrations d'origine : 0020_app_platform
 */
/**
 * Page détail — squelette.
 * À compléter avec les sections réelles + audit timeline.
 */
export default async function DetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId?: string; id: string }>;
}) {
  const { id } = await params;
  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Détail</h1>
      <p className="text-muted-foreground text-sm">ID : {id} — À implémenter.</p>
    </main>
  );
}

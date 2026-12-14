/**
 * Rôle : Affiche les consentements du compte authentifié. Cette route
 * est distincte de `/admin/consents`, qui concerne la gestion
 * transversale des consentements par les administrateurs.
 *
 * Dépend de :
 *   - `features/auth/consents/` (API et colonnes)
 *
 * Ressources DB touchées : `user_consents` (données de l'utilisateur courant)
 */
export default function MyUserConsentsPage() {
  return (
    <main className="mx-auto max-w-5xl p-8">
      <h1 className="text-2xl font-semibold">Mes consentements</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        La consultation de l’historique de vos consentements sera disponible ici.
      </p>
    </main>
  );
}

/**
 * Rôle : Accueil du portail client/fournisseur.
 *
 * Affiche un résumé des informations du compte (nom, contact) et des liens
 * vers les sous-pages (factures, paiements). Les données sont chargées
 * côté API via les policies RLS `business_parties_self_read` et
 * `invoices_party_self_read` (0024).
 *
 * Migration d'origine : 0024
 */

import Link from 'next/link';
import { getPublicOrganization } from '@/features/organizations/api/server-marketplace';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export default async function PortalHomePage({ params }: Props) {
  const { slug } = await params;
  const org = await getPublicOrganization(slug);
  // Le layout a déjà vérifié ; double check défensif.
  if (!org) return null;

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Bienvenue</h1>
      <p className="text-muted-foreground">
        Vous êtes connecté à l&apos;espace client de {org.displayName}.
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <Link href={`/portal/${slug}/invoices`} className="hover:bg-muted rounded-lg border p-4">
          <div className="font-semibold">Mes factures</div>
          <div className="text-muted-foreground text-sm">
            Consultez et téléchargez vos factures.
          </div>
        </Link>
        <Link href={`/portal/${slug}/payments`} className="hover:bg-muted rounded-lg border p-4">
          <div className="font-semibold">Mes paiements</div>
          <div className="text-muted-foreground text-sm">Historique des règlements.</div>
        </Link>
      </div>
    </div>
  );
}

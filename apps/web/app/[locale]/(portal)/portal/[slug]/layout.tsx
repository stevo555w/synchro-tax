/**
 * Rôle : Layout du portail client/fournisseur d'une organisation.
 *
 * Ce layout charge l'organisation publiée pour l'habillage (logo, thème).
 * Si elle n'est plus disponible, l'utilisateur revient au sélecteur
 * d'organisations avec un message explicite au lieu d'une page 404.
 *
 * ⚠️ Aucun contrôle de permission ici — le backend protège les données
 *    via RLS. Un client ne voit QUE ses propres factures (policy
 *    `invoices_party_self_read`, 0024).
 *
 * Migration d'origine : 0024
 */

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import Image from 'next/image';
import { getPublicOrganization } from '@/features/organizations/api/server-marketplace';
import { dashboardPaths } from '@/lib/constants/routes';
import { OrganizationThemeScope } from '@/components/layout/organization-theme-scope';

/** Propriétés du layout du portail organisationnel. */
interface Props {
  /** Pages de portail à habiller avec l'identité de l'organisation. */
  children: React.ReactNode;
  /** Locale et slug public de l'organisation. */
  params: Promise<{ locale: string; slug: string }>;
}

/**
 * Charge l'organisation du portail et vérifie la présence de la session.
 *
 * @param props Enfants et paramètres localisés de la route.
 * @returns Le portail habillé ou redirige l'utilisateur si l'accès est absent.
 */
export default async function PortalLayout({ children, params }: Props) {
  const { locale, slug } = await params;
  const org = await getPublicOrganization(slug);
  if (!org) {
    redirect(`/${locale}${dashboardPaths.home}?portalError=unavailable`);
  }

  // Vérifie la présence du cookie de session (garde optimiste — le vrai
  // contrôle est fait côté API).
  const cookieHeader = (await headers()).get('cookie') ?? '';
  if (!cookieHeader.includes('guc_session=')) {
    redirect(`/${locale}/login/${slug}?next=/portal/${slug}`);
  }

  return (
    <OrganizationThemeScope theme={org.theme} className="bg-background min-h-screen">
      <header className="bg-background border-b px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          {org.logoUrl && (
            <Image
              src={org.logoUrl}
              alt=""
              width={32}
              height={32}
              sizes="32px"
              className="size-8 object-contain"
              unoptimized
            />
          )}
          <span className="font-semibold">{org.displayName} — Espace client</span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </OrganizationThemeScope>
  );
}

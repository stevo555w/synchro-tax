/**
 * Rôle : Page publique d'une organisation publiée. Affiche cover, logo,
 * description, CTA « Rejoindre » (qui dirige vers login/register avec
 * `?next=/invitations/...` ou vers la création d'un compte client).
 *
 * 404 natif Next.js si le slug n'existe pas.
 *
 * Migration d'origine : 0024
 */

import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { getPublicOrganization } from '@/features/organizations/api/server-marketplace';
import { PageContainer } from '@/components/layout/page-container';
import { OrganizationNotFound } from '@/components/common/organization-not-found';
import { PublicSiteHeader } from '@/components/layout/public-site-header';
import { AppFooter } from '@/components/layout/app-footer';
import { Button } from '@workspace/ui/components/button';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export default async function OrganizationMarketplacePage({ params }: Props) {
  const { slug } = await params;
  const org = await getPublicOrganization(slug);
  if (!org) notFound();

  if (!org) {
    return (
      <PageContainer size="default">
        <OrganizationNotFound
          slug={slug}
          backHref="/marketplace"
          backLabel="Retour au marketplace"
          action={
            <Button render={<Link href="/support" />} variant="outline">
              Contacter le support
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col transition-colors">
      <PublicSiteHeader currentPath="/marketplace" />

      <main className="flex-1 py-10">
        <div className="container mx-auto max-w-4xl px-4">
          {org.coverUrl && (
            <div
              className="border-border shadow-xs mb-8 h-56 w-full rounded-2xl border bg-cover bg-center"
              style={{ backgroundImage: `url(${org.coverUrl})` }}
            />
          )}

          <div className="flex items-start gap-6">
            {org.logoUrl && (
              <img
                src={org.logoUrl}
                alt={org.displayName}
                className="border-border bg-card shadow-xs h-20 w-20 rounded-2xl border object-contain p-1"
              />
            )}
            <div>
              <h1 className="text-foreground text-3xl font-bold">{org.displayName}</h1>
              {org.websiteUrl && (
                <a
                  href={org.websiteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary text-sm font-medium underline"
                >
                  {org.websiteUrl}
                </a>
              )}
            </div>
          </div>

          {org.longDescription && (
            <div
              className="prose dark:prose-invert text-muted-foreground mt-8 max-w-none"
              dangerouslySetInnerHTML={{ __html: org.longDescription }}
            />
          )}

          <div className="mt-10 flex gap-3">
            <Link
              href={{ pathname: '/register', query: { org: slug } }}
              className="bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all"
            >
              Créer un compte client
            </Link>
            <Link
              href={{ pathname: '/login', query: { org: slug } }}
              className="border-border bg-card text-foreground shadow-2xs hover:bg-muted rounded-xl border px-5 py-2.5 text-sm font-semibold transition-all"
            >
              Se connecter
            </Link>
          </div>
        </div>
      </main>

      <AppFooter variant="compact" />
    </div>
  );
}

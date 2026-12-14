import {
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  Settings01Icon,
  Store01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { getTranslations } from 'next-intl/server';

import { Button } from '@workspace/ui/components/button';
import { MarketplaceActivationButton } from '@/components/marketplace/marketplace-activation-button';
import { Link } from '@/i18n/navigation';
import { requireOrganization } from '@/lib/auth/session';
import { orgPaths } from '@/lib/constants/routes';

export default async function MarketplacePage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  const { organization } = await requireOrganization(organizationId, locale);
  const t = await getTranslations('organizations.marketplaceActivation');
  const isPublished = organization.details?.isMarketplacePublic ?? false;
  const slug = organization.slug;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <section className="bg-card flex flex-col gap-5 rounded-2xl border p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div className="flex items-start gap-4">
          <span className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-xl">
            <HugeiconsIcon icon={Store01Icon} className="size-6" aria-hidden />
          </span>
          <div>
            <p className="text-primary text-xs font-semibold uppercase tracking-[0.15em]">
              {t('eyebrow')}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('homeTitle')}</h1>
            <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-relaxed">
              {t(isPublished ? 'homePublishedDescription' : 'homeUnpublishedDescription')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <span className="bg-muted inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium">
            <HugeiconsIcon
              icon={isPublished ? CheckmarkCircle02Icon : Store01Icon}
              className="size-4"
              aria-hidden
            />
            {t(isPublished ? 'published' : 'notPublished')}
          </span>
          {isPublished ? (
            <Button
              variant="outline"
              className="h-9 rounded-lg"
              render={<Link href={orgPaths(organizationId).marketplace.publicationSettings} />}
            >
              <HugeiconsIcon icon={Settings01Icon} className="me-2 size-4" aria-hidden />
              {t('settingsLink')}
            </Button>
          ) : (
            <MarketplaceActivationButton organizationId={organizationId} className="h-9 rounded-lg">
              {t('openActivation')}
            </MarketplaceActivationButton>
          )}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {(['catalog', 'discoverability', 'contact'] as const).map((feature) => (
          <article key={feature} className="bg-card rounded-xl border p-5">
            <h2 className="font-semibold">{t(`features.${feature}.title`)}</h2>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {t(`features.${feature}.description`)}
            </p>
          </article>
        ))}
      </section>

      {!isPublished && (
        <section className="bg-muted/40 flex flex-col gap-4 rounded-xl border border-dashed p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold">{t('homeSetupTitle')}</h2>
            <p className="text-muted-foreground mt-1 text-sm">{t('homeSetupDescription')}</p>
          </div>
          <MarketplaceActivationButton
            organizationId={organizationId}
            className="shrink-0 rounded-lg"
          >
            {t('openActivation')}
            <HugeiconsIcon icon={ArrowRight01Icon} className="ms-2 size-4" aria-hidden />
          </MarketplaceActivationButton>
        </section>
      )}

      {isPublished && slug && (
        <p className="text-muted-foreground text-sm">{t('publicAddress', { slug })}</p>
      )}
    </main>
  );
}

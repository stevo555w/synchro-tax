'use client';

import Image from 'next/image';
import { Store01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { WELCOME_SLIDES } from '@/features/me/organizations/organization-welcome-carousel';

/**
 * Illustrative Marketplace overview for organization onboarding.
 *
 * @example Inside the organization branding step
 *   ```tsx
 *   <OrganizationMarketplaceIntro />
 *   ```
 */
export function OrganizationMarketplaceIntro() {
  const t = useTranslations('organizations.onboarding.marketplaceIntro');
  const illustration = WELCOME_SLIDES[0]!.image;

  return (
    <section
      aria-labelledby="marketplace-intro-title"
      className="bg-muted/30 border-border overflow-hidden rounded-xl border"
    >
      <div className="grid md:grid-cols-[minmax(0,1.1fr)_minmax(15rem,0.9fr)]">
        <div className="space-y-4 p-5 sm:p-6">
          <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-xl">
            <HugeiconsIcon icon={Store01Icon} className="size-5" aria-hidden />
          </div>
          <div className="space-y-2">
            <h2 id="marketplace-intro-title" className="text-lg font-semibold tracking-tight">
              {t('title')}
            </h2>
            <p className="text-muted-foreground text-sm leading-6">{t('description')}</p>
          </div>
          <ul className="space-y-2 text-sm">
            {(['catalog', 'customerAccess', 'visibility'] as const).map((benefit) => (
              <li key={benefit} className="flex items-start gap-2">
                <span aria-hidden className="bg-primary mt-2 size-1.5 shrink-0 rounded-full" />
                <span>{t(`benefits.${benefit}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-muted relative min-h-48 overflow-hidden sm:min-h-56">
          <Image
            src={illustration}
            alt=""
            fill
            unoptimized
            sizes="(max-width: 768px) 100vw, 40vw"
            className="object-cover"
          />
          <div className="bg-linear-to-t absolute inset-0 from-slate-950/55 to-transparent" />
          <p className="absolute inset-x-4 bottom-4 text-sm font-medium text-white sm:inset-x-5 sm:bottom-5">
            {t('imageCaption')}
          </p>
        </div>
      </div>
    </section>
  );
}

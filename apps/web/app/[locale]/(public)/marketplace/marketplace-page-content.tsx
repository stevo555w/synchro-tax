'use client';

import { useLocale } from 'next-intl';

import { AppFooter } from '@/components/layout/app-footer';
import { PublicSiteHeader } from '@/components/layout/public-site-header';
import { ApprovedAppsSection } from '@/features/app-platform/public-marketplace/approved-apps-section';

const pageCopy = {
  fr: {
    eyebrow: 'Catalogue officiel',
    title: 'Applications SaaS approuvées par GUC',
    description:
      'Découvrez les applications partenaires examinées et publiées par les administrateurs GUC.',
  },
  en: {
    eyebrow: 'Official catalog',
    title: 'SaaS applications approved by GUC',
    description: 'Browse partner applications reviewed and published by GUC administrators.',
  },
  es: {
    eyebrow: 'Catálogo oficial',
    title: 'Aplicaciones SaaS aprobadas por GUC',
    description:
      'Explora las aplicaciones de socios revisadas y publicadas por los administradores de GUC.',
  },
  pt: {
    eyebrow: 'Catálogo oficial',
    title: 'Aplicativos SaaS aprovados pela GUC',
    description:
      'Veja os aplicativos de parceiros analisados e publicados pelos administradores da GUC.',
  },
  ar: {
    eyebrow: 'الكتالوج الرسمي',
    title: 'تطبيقات SaaS المعتمدة من GUC',
    description: 'تصفح تطبيقات الشركاء التي راجعها مسؤولو GUC ونشروها.',
  },
};

export default function MarketplacePageContent() {
  const locale = useLocale();
  const copy = pageCopy[locale as keyof typeof pageCopy] ?? pageCopy.en;

  return (
    <div className="bg-background min-h-screen">
      <PublicSiteHeader />
      <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <header className="mb-10 max-w-3xl">
          <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">
            {copy.eyebrow}
          </p>
          <h1 className="text-foreground mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            {copy.title}
          </h1>
          <p className="text-muted-foreground mt-4 text-base leading-7">{copy.description}</p>
        </header>
        <ApprovedAppsSection />
      </main>
      <AppFooter />
    </div>
  );
}

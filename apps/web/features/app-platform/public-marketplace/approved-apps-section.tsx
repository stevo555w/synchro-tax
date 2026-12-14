'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { ArrowUpRight, BadgeCheck, Boxes, RefreshCw } from 'lucide-react';

import { Link } from '@/i18n/navigation';
import { publicMarketplaceApi, type PublicAppListing } from './api';

const messages = {
  fr: {
    title: 'Applications SaaS approuvées',
    description: 'Les applications ci-dessous ont été publiées après approbation par GUC.',
    empty: 'Aucune application SaaS n’a encore été approuvée et publiée par les administrateurs.',
    error: 'Le catalogue approuvé est momentanément indisponible.',
    retry: 'Réessayer',
    approved: 'Approuvée par GUC',
    version: 'Version',
    all: 'Voir la marketplace',
    loading: 'Chargement des applications approuvées…',
    developer: 'Éditeur',
  },
  en: {
    title: 'Approved SaaS applications',
    description: 'These applications were published after approval by GUC.',
    empty: 'No SaaS applications have been approved and published by administrators yet.',
    error: 'The approved catalog is temporarily unavailable.',
    retry: 'Try again',
    approved: 'Approved by GUC',
    version: 'Version',
    all: 'View marketplace',
    loading: 'Loading approved applications…',
    developer: 'Publisher',
  },
  es: {
    title: 'Aplicaciones SaaS aprobadas',
    description: 'Estas aplicaciones se publicaron después de la aprobación de GUC.',
    empty: 'Todavía no hay aplicaciones SaaS aprobadas y publicadas por los administradores.',
    error: 'El catálogo aprobado no está disponible temporalmente.',
    retry: 'Reintentar',
    approved: 'Aprobada por GUC',
    version: 'Versión',
    all: 'Ver marketplace',
    loading: 'Cargando aplicaciones aprobadas…',
    developer: 'Editor',
  },
  pt: {
    title: 'Aplicativos SaaS aprovados',
    description: 'Estes aplicativos foram publicados após aprovação da GUC.',
    empty: 'Ainda não há aplicativos SaaS aprovados e publicados pelos administradores.',
    error: 'O catálogo aprovado está temporariamente indisponível.',
    retry: 'Tentar novamente',
    approved: 'Aprovado pela GUC',
    version: 'Versão',
    all: 'Ver marketplace',
    loading: 'Carregando aplicativos aprovados…',
    developer: 'Editor',
  },
  ar: {
    title: 'تطبيقات SaaS المعتمدة',
    description: 'نُشرت هذه التطبيقات بعد موافقة GUC.',
    empty: 'لم يعتمد المسؤولون أي تطبيق SaaS وينشروه بعد.',
    error: 'الكتالوج المعتمد غير متاح مؤقتًا.',
    retry: 'إعادة المحاولة',
    approved: 'معتمد من GUC',
    version: 'الإصدار',
    all: 'عرض السوق',
    loading: 'جارٍ تحميل التطبيقات المعتمدة…',
    developer: 'الناشر',
  },
};

type ApprovedAppsSectionProps = {
  limit?: number;
  compact?: boolean;
  showViewAll?: boolean;
};

function AppCard({
  app,
  compact,
  copy,
}: {
  app: PublicAppListing;
  compact: boolean;
  copy: (typeof messages)['en'];
}) {
  return (
    <article className="border-border bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border shadow-sm">
      {app.cover_url ? (
        // The image is publisher supplied and may be hosted outside the GUC domain.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={app.cover_url} alt="" className="h-32 w-full object-cover" loading="lazy" />
      ) : null}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start gap-3">
          {app.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={app.logo_url}
              alt=""
              className="size-11 rounded-xl border object-cover"
              loading="lazy"
            />
          ) : (
            <span className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
              <Boxes className="size-5" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-foreground truncate font-semibold">{app.name}</h3>
            <p className="text-muted-foreground mt-0.5 truncate text-xs">{app.developer_name}</p>
          </div>
          <BadgeCheck className="text-primary size-5 shrink-0" aria-label={copy.approved} />
        </div>
        {!compact && (
          <p className="text-muted-foreground mt-4 line-clamp-3 text-sm leading-6">
            {app.summary || app.description || `${copy.developer}: ${app.developer_name}`}
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="text-muted-foreground text-xs">
            {copy.version} {app.version}
          </span>
          {app.homepage_url && (
            <a
              href={app.homepage_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline"
            >
              {copy.developer} <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export function ApprovedAppsSection({
  limit = 12,
  compact = false,
  showViewAll = false,
}: ApprovedAppsSectionProps) {
  const locale = useLocale();
  const copy = messages[locale as keyof typeof messages] ?? messages.en;
  const query = useQuery({
    queryKey: ['public-marketplace', 'approved-apps', limit],
    queryFn: () => publicMarketplaceApi.list(limit),
    staleTime: 60_000,
  });

  return (
    <section aria-labelledby="approved-apps-heading" className="w-full">
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="approved-apps-heading"
            className="text-foreground text-xl font-semibold tracking-tight"
          >
            {copy.title}
          </h2>
          {!compact && <p className="text-muted-foreground mt-1 text-sm">{copy.description}</p>}
        </div>
        {showViewAll && (
          <Link href="/marketplace" className="text-primary text-sm font-medium hover:underline">
            {copy.all} <span aria-hidden="true">→</span>
          </Link>
        )}
      </header>

      {query.isPending ? (
        <p
          className="text-muted-foreground rounded-xl border border-dashed p-6 text-sm"
          aria-live="polite"
        >
          {copy.loading}
        </p>
      ) : query.isError ? (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        >
          <p className="text-sm">{copy.error}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="text-primary inline-flex items-center gap-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" aria-hidden="true" /> {copy.retry}
          </button>
        </div>
      ) : query.data.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-6 text-sm">
          {copy.empty}
        </p>
      ) : (
        <div
          className={`grid gap-4 ${compact ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-3'}`}
        >
          {query.data.map((app) => (
            <AppCard key={app.id} app={app} compact={compact} copy={copy} />
          ))}
        </div>
      )}
    </section>
  );
}

'use client';

/**
 * @module admin/users/[id]/oauth-identities/page
 * @description Vue administrative en lecture seule des identités OAuth liées.
 * Aucun jeton ni secret d'authentification n'est transmis par l'API ou rendu.
 */

import { use } from 'react';
import { notFound } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { UserMultiple02Icon } from '@hugeicons/core-free-icons';

import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { MetadataItem } from '@/components/common/metadata-item';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { OAuthProviderIcon } from '@/components/auth/provider-icons';
import { usePlatformUser, useUserOAuthIdentities } from '@/features/auth/hooks/platform/use-users';
import { UserPicker } from '@/features/auth/users/user-picker';
import type { Locale } from '@/i18n/routing';

interface PageProps {
  /** Paramètres dynamiques asynchrones fournis par Next.js. */
  params: Promise<{ id: string }>;
}

/**
 * Valide l'identifiant utilisateur avant toute requête administrative.
 *
 * @param id Segment utilisateur de la route.
 * @returns `true` si l'identifiant respecte le format UUID canonique.
 */
function isUserId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

/**
 * Rend la page scoppée des identités OAuth d'un compte.
 *
 * @param props Paramètres asynchrones de la route.
 * @returns La vue des identités ou une 404 si l'identifiant est invalide.
 */
export default function UserOAuthIdentitiesPage({ params }: PageProps) {
  const { id } = use(params);
  if (!isUserId(id)) notFound();

  return <OAuthIdentitiesView userId={id} />;
}

/**
 * Charge les identités OAuth et présente uniquement leurs métadonnées.
 *
 * @param props Identifiant propriétaire de la liste.
 * @returns États de chargement, erreur, liste ou état vide.
 */
function OAuthIdentitiesView({ userId }: { userId: string }) {
  const t = useTranslations('auth.userAdministration.oauthIdentities');
  const tLoading = useTranslations('auth.userAdministration.loading.oauthIdentities');
  const tMetadata = useTranslations('auth.userAdministration.metadata');
  const locale = useLocale() as Locale;

  const user = usePlatformUser(userId);
  const identities = useUserOAuthIdentities(userId);

  if (user.isError || identities.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={user.error ?? identities.error}
          onRetry={() => {
            void user.refetch();
            void identities.refetch();
          }}
          isPending={user.isFetching || identities.isFetching}
          variant="inline"
        />
      </PageContainer>
    );
  }

  if (user.isPending || identities.isPending) {
    return (
      <PageContainer as="main" size="wide">
        <LoadingState
          variant="centered"
          label={tLoading('title')}
          description={tLoading('description')}
        />
      </PageContainer>
    );
  }

  const rows = identities.data?.items ?? [];
  const providerLabels = {
    google: t('providers.google'),
    facebook: t('providers.facebook'),
    apple: t('providers.apple'),
  };

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={UserMultiple02Icon}
        title={t.rich('title', {
          name: user.data.fullName,
          userName: (chunks) => <PageHeaderValue>{chunks}</PageHeaderValue>,
        })}
        description={t('description')}
        badges={[{ label: t('count', { count: rows.length }) }]}
        actions={<UserPicker userId={userId} mode="oauth-identities" compact />}
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={UserMultiple02Icon}
          title={t('empty.title')}
          description={t('empty.description')}
          className="min-h-56 w-full max-w-none rounded-xl border border-dashed"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((identity) => (
            <article
              key={identity.provider}
              className="bg-card flex min-w-0 flex-col gap-5 rounded-xl border p-5 shadow-sm"
            >
              <header className="flex min-w-0 items-start gap-3">
                <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                  <OAuthProviderIcon provider={identity.provider} size={24} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-semibold">
                    {identity.displayName || providerLabels[identity.provider]}
                  </h2>
                  <p className="text-muted-foreground mt-1 break-all text-sm">
                    {identity.email || t('values.noEmail')}
                  </p>
                </div>
                <Badge variant="outline">{providerLabels[identity.provider]}</Badge>
              </header>

              <DetailFieldSet title={t('sections.identity')}>
                <dl className="grid gap-y-3 text-sm">
                  <MetadataItem label={tMetadata('provider')}>
                    {providerLabels[identity.provider]}
                  </MetadataItem>
                  <MetadataItem label={tMetadata('displayName')}>
                    {identity.displayName || t('values.noDisplayName')}
                  </MetadataItem>
                  <MetadataItem label={tMetadata('email')}>
                    {identity.email || t('values.noEmail')}
                  </MetadataItem>
                </dl>
              </DetailFieldSet>

              <DetailFieldSet title={t('sections.activity')}>
                <dl className="grid gap-y-3 text-sm">
                  <MetadataItem label={tMetadata('linkedAt')}>
                    <DateDisplay value={identity.linkedAt} variant="datetime" locale={locale} />
                  </MetadataItem>
                  <MetadataItem label={tMetadata('lastUsedAt')}>
                    {identity.lastUsedAt ? (
                      <DateDisplay value={identity.lastUsedAt} variant="datetime" locale={locale} />
                    ) : (
                      t('values.neverUsed')
                    )}
                  </MetadataItem>
                </dl>
              </DetailFieldSet>
            </article>
          ))}
        </div>
      )}
    </PageContainer>
  );
}

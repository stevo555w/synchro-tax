'use client';

/**
 * @module admin/users/[id]/mfa-factors/page
 * @description Vue administrative en lecture seule des facteurs MFA d'un compte.
 * Aucun secret, identifiant d'authentification ou code de récupération n'est rendu.
 */

import { use, useState } from 'react';
import { notFound } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { CheckmarkCircle02Icon, Clock01Icon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { MetadataItem } from '@/components/common/metadata-item';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { MfaFactorKindIcon } from '@/components/auth/provider-icons';
import { usePlatformUser, useUserMfaFactors } from '@/features/auth/hooks/platform/use-users';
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
 * Rend la page scoppée des facteurs MFA d'un compte.
 *
 * @param props Paramètres asynchrones de la route.
 * @returns La vue des facteurs MFA ou une 404 si l'identifiant est invalide.
 */
export default function UserMfaFactorsPage({ params }: PageProps) {
  const { id } = use(params);
  if (!isUserId(id)) notFound();

  return <MfaFactorsView userId={id} />;
}

/**
 * Charge les facteurs et présente leurs métadonnées sans donnée secrète.
 *
 * @param props Identifiant propriétaire de la liste.
 * @returns États de chargement, erreur, liste ou état vide.
 */
function MfaFactorsView({ userId }: { userId: string }) {
  const t = useTranslations('auth.userAdministration.mfaFactors');
  const tLoading = useTranslations('auth.userAdministration.loading.mfaFactors');
  const tActions = useTranslations('auth.userAdministration.actions');
  const tMetadata = useTranslations('auth.userAdministration.metadata');
  const tStatus = useTranslations('auth.userAdministration.status');
  const locale = useLocale() as Locale;
  const [includeRevoked, setIncludeRevoked] = useState(false);

  const user = usePlatformUser(userId);
  const factors = useUserMfaFactors(userId, { includeRevoked });

  if (user.isError || factors.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={user.error ?? factors.error}
          onRetry={() => {
            void user.refetch();
            void factors.refetch();
          }}
          isPending={user.isFetching || factors.isFetching}
          variant="inline"
        />
      </PageContainer>
    );
  }

  if (user.isPending || factors.isPending) {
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

  const rows = factors.data ?? [];
  const kindLabels = {
    totp: t('kinds.totp'),
    sms: t('kinds.sms'),
    email: t('kinds.email'),
    webauthn: t('kinds.webauthn'),
  };

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={Shield01Icon}
        title={t.rich('title', {
          name: user.data.fullName,
          userName: (chunks) => <PageHeaderValue>{chunks}</PageHeaderValue>,
        })}
        description={t('description')}
        badges={[{ label: t('count', { count: rows.length }) }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UserPicker userId={userId} mode="mfa-factors" compact />
            <Button
              type="button"
              variant={includeRevoked ? 'secondary' : 'outline'}
              size="sm"
              aria-label={includeRevoked ? tActions('hideHistory') : tActions('showHistory')}
              title={includeRevoked ? tActions('hideHistory') : tActions('showHistory')}
              className="h-11 min-w-40 shrink-0 gap-2 px-4 sm:h-10 sm:min-w-0"
              onClick={() => setIncludeRevoked((value) => !value)}
            >
              <HugeiconsIcon icon={Clock01Icon} className="size-4 shrink-0" aria-hidden />
              <span>{includeRevoked ? tActions('hideHistory') : tActions('showHistory')}</span>
            </Button>
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={Shield01Icon}
          title={t('empty.title')}
          description={t('empty.description')}
          className="min-h-56 w-full max-w-none rounded-xl border border-dashed"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((factor) => {
            const state = factor.revokedAt ? 'revoked' : factor.confirmedAt ? 'active' : 'pending';

            return (
              <article
                key={factor.id}
                className="bg-card flex min-w-0 flex-col gap-5 rounded-xl border p-5 shadow-sm"
              >
                <header className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                      <MfaFactorKindIcon kind={factor.kind} size={24} />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold">
                        {factor.label || t('values.unlabeled')}
                      </h2>
                      <p className="text-muted-foreground mt-1 text-sm">
                        {kindLabels[factor.kind]}
                      </p>
                    </div>
                  </div>
                  <Badge variant={state === 'active' ? 'secondary' : 'outline'} className="gap-1.5">
                    <HugeiconsIcon
                      icon={state === 'active' ? CheckmarkCircle02Icon : Shield01Icon}
                      className="size-3"
                      aria-hidden
                    />
                    {tStatus(state)}
                  </Badge>
                </header>

                <DetailFieldSet title={t('sections.factor')}>
                  <dl className="grid gap-y-3 text-sm">
                    <MetadataItem label={tMetadata('id')}>
                      <code className="font-mono text-xs">{factor.id}</code>
                    </MetadataItem>
                    <MetadataItem label={tMetadata('kind')}>{kindLabels[factor.kind]}</MetadataItem>
                    <MetadataItem label={tMetadata('label')}>
                      {factor.label || t('values.unlabeled')}
                    </MetadataItem>
                  </dl>
                </DetailFieldSet>

                <DetailFieldSet title={t('sections.activity')}>
                  <dl className="grid gap-y-3 text-sm">
                    <MetadataItem label={tMetadata('createdAt')}>
                      <DateDisplay value={factor.createdAt} variant="datetime" locale={locale} />
                    </MetadataItem>
                    <MetadataItem label={tMetadata('confirmedAt')}>
                      {factor.confirmedAt ? (
                        <DateDisplay
                          value={factor.confirmedAt}
                          variant="datetime"
                          locale={locale}
                        />
                      ) : (
                        tStatus('pending')
                      )}
                    </MetadataItem>
                    <MetadataItem label={tMetadata('lastUsedAt')}>
                      {factor.lastUsedAt ? (
                        <DateDisplay value={factor.lastUsedAt} variant="datetime" locale={locale} />
                      ) : (
                        t('values.neverUsed')
                      )}
                    </MetadataItem>
                    {factor.revokedAt && (
                      <MetadataItem label={tMetadata('revokedAt')}>
                        <DateDisplay value={factor.revokedAt} variant="datetime" locale={locale} />
                      </MetadataItem>
                    )}
                  </dl>
                </DetailFieldSet>
              </article>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}

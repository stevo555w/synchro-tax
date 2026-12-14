'use client';

/**
 * Rôle : consulter un enregistrement de taux de change immuable.
 *
 * Fonctionnement :
 *   - charge le taux par son identifiant UUID;
 *   - résout le code et le nom des deux devises, puis affiche taux, date,
 *     source et traçabilité;
 *   - ne propose aucune édition ni suppression : les taux sont append-only.
 *
 * Chargement et erreurs : une attente explicite et une erreur récupérable
 * sont rendues dans l’overlay, sans navigation vers une page distincte.
 *
 * Dépend de :
 *   - `next-intl` et les hooks `useExchangeRateById` / `useCurrency`;
 *   - `LoadingState` et `ErrorState`;
 *   - `ResourceDetailsProps` du layout d’overlay.
 *
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useLocale, useTranslations } from 'next-intl';
import type { UseQueryResult } from '@tanstack/react-query';

import { Badge } from '@workspace/ui/components/badge';
import type { CurrencyResponse } from '@workspace/contracts';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { DateDisplay } from '@/components/common/date-display';
import { Spinner } from '@/components/common/loading';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink, UserReferenceCell } from '@/components/tables/factory';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { useCurrency, useExchangeRateById } from '@/features/reference/hooks';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

/**
 * Détail en lecture seule d’un taux.
 *
 * @param props UUID du taux et callback de fermeture de l’overlay.
 * @returns Chargement, erreur ou fiche détaillée en grille responsive.
 */
export function ExchangeRatesDetails({ id }: ResourceDetailsProps) {
  const t = useTranslations('admin.reference.exchangeRates');
  const locale = useLocale() as Locale;
  const query = useExchangeRateById(id);
  const baseCurrencyQuery = useCurrency(query.data?.baseCurrency ?? '', {
    enabled: Boolean(query.data?.baseCurrency),
  });
  const quoteCurrencyQuery = useCurrency(query.data?.quoteCurrency ?? '', {
    enabled: Boolean(query.data?.quoteCurrency),
  });

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const rate = query.data;
  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      <header className="rounded-xs flex flex-col items-start gap-1 p-4">
        <h2 className="text-lg font-semibold">
          <ReferenceLink
            href={overlayPath(adminPaths.referenceCurrencies, {
              mode: 'view',
              id: rate.baseCurrency,
            })}
          >
            {rate.baseCurrency}
            {baseCurrencyQuery.data && (
              <span className="text-muted-foreground font-normal">
                {' — '}
                {baseCurrencyQuery.data.name}
              </span>
            )}
          </ReferenceLink>
          {' ⇒ '}
          <ReferenceLink
            href={overlayPath(adminPaths.referenceCurrencies, {
              mode: 'view',
              id: rate.quoteCurrency,
            })}
          >
            {rate.quoteCurrency}
            {quoteCurrencyQuery.data && (
              <span className="text-muted-foreground font-normal">
                {' — '}
                {quoteCurrencyQuery.data.name}
              </span>
            )}
          </ReferenceLink>
        </h2>
      </header>

      <DetailFieldSet title={t('detail.pairSection')}>
        <dl className="space-y-4">
          <DetailField label={t('table.baseCurrency')}>
            <div className="flex flex-col items-start gap-1">
              <ReferenceLink
                href={overlayPath(adminPaths.referenceCurrencies, {
                  mode: 'view',
                  id: rate.baseCurrency,
                })}
              >
                <code className="font-mono text-sm">{rate.baseCurrency}</code>
              </ReferenceLink>
              <ExchangeRateCurrencyName query={baseCurrencyQuery} />
            </div>
          </DetailField>
          <DetailField label={t('table.quoteCurrency')}>
            <div className="flex flex-col items-start gap-1">
              <ReferenceLink
                href={overlayPath(adminPaths.referenceCurrencies, {
                  mode: 'view',
                  id: rate.quoteCurrency,
                })}
              >
                <code className="font-mono text-sm">{rate.quoteCurrency}</code>
              </ReferenceLink>
              <ExchangeRateCurrencyName query={quoteCurrencyQuery} />
            </div>
          </DetailField>
          <DetailField label={t('table.rate')} mono>
            {rate.rate}
          </DetailField>
          <DetailField label={t('table.rateDate')}>
            <DateDisplay value={rate.rateDate} locale={locale} />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sourceSection')}>
        <dl className="space-y-4">
          <DetailField label={t('table.source')}>
            <Badge
              variant={
                rate.source === 'fixed_parity'
                  ? 'default'
                  : rate.source === 'manual'
                    ? 'secondary'
                    : 'outline'
              }
            >
              {t(`sources.${rate.source}`)}
            </Badge>
          </DetailField>
          <DetailField label={t('table.sourceReference')} breakAll>
            {rate.sourceReference || '—'}
          </DetailField>
          <DetailField label={t('table.fixed')}>
            <Badge variant={rate.isFixed ? 'secondary' : 'outline'}>
              {rate.isFixed ? t('values.fixed') : t('values.variable')}
            </Badge>
          </DetailField>
          <DetailField label={t('table.recordedBy')}>
            <UserReferenceCell
              userId={rate.recordedBy}
              automatedLabel={t('values.automated')}
              unavailableLabel={t('values.notProvided')}
            />
          </DetailField>
          <DetailField label={t('table.recordedAt')}>
            <DateDisplay value={rate.recordedAt} variant="datetime" locale={locale} />
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}

/**
 * Affiche le nom résolu d'une devise et expose explicitement les erreurs
 * de lecture avec une action de réessai.
 */
function ExchangeRateCurrencyName({ query }: { query: UseQueryResult<CurrencyResponse> }) {
  const t = useTranslations('admin.reference.exchangeRates');

  if (query.isPending) {
    return (
      <span className="text-muted-foreground inline-flex items-center gap-2 text-xs" role="status">
        <Spinner size="sm" ariaLabel={t('detail.currencyNameLoading')} />
        {t('detail.currencyNameLoading')}
      </span>
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('detail.currencyNameUnavailable')}
        title={t('detail.currencyNameUnavailable')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
        variant="compact"
      />
    );
  }

  return <span className="text-muted-foreground text-sm">{query.data.name}</span>;
}

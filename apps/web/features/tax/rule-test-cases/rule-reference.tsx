'use client';

/**
 * Résout une règle liée à un scénario et affiche également son jeu parent.
 *
 * @module features/tax/rule-test-cases/rule-reference
 */
import { File02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { CountryResponse, RuleResponse, RuleSetResponse } from '@workspace/contracts';

import { ErrorState } from '@/components/common/error-state';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { Skeleton } from '@/components/common/skeleton';
import { ReferenceLink } from '@/components/tables/factory';
import { useTaxObligationType, useTaxRule } from '@/features/tax/hooks';
import { resourceOverlayPath } from '@/lib/constants/routes';

import { TaxRuleSetReference } from '../rules/rule-set-reference';

/** Props de la référence de règle et de jeu parent. */
export interface TaxRuleTestCaseRuleReferenceProps {
  /** UUID de la règle associée au scénario. */
  id: string;
  /** DTO préchargé par la page, si disponible. */
  record?: RuleResponse;
  /** Jeu de règles préchargé par la page, si disponible. */
  ruleSetRecord?: RuleSetResponse;
  /** Pays préchargés pour les libellés de juridiction. */
  countries?: CountryResponse[];
  /** Présentation condensée pour les cartes et cellules. */
  compact?: boolean;
}

/**
 * Présente les références étrangère de règle et de jeu sans exposer leurs
 * identifiants comme libellés principaux.
 *
 * @param props Identifiant, données préchargées et densité de présentation.
 * @returns Références liées, squelette de résolution ou erreur récupérable.
 */
export function TaxRuleTestCaseRuleReference({
  id,
  record,
  ruleSetRecord,
  countries = [],
  compact = false,
}: TaxRuleTestCaseRuleReferenceProps) {
  const t = useTranslations('admin.tax.ruleTestCases');
  const query = useTaxRule(id, { enabled: !record });
  const rule = record ?? query.data;
  const obligationTypeQuery = useTaxObligationType(rule?.obligationTypeId ?? '', {
    enabled: Boolean(rule?.obligationTypeId),
  });
  const obligationType = obligationTypeQuery.data;

  if (!rule && query.isPending) {
    return (
      <span className="flex min-w-36 flex-col gap-1.5" aria-label={t('values.resolvingRule')}>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-24" />
      </span>
    );
  }

  if (!rule) {
    return (
      <ErrorState
        error={query.error ?? t('values.ruleUnavailable')}
        title={t('values.ruleUnavailable')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
        variant="compact"
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <ReferenceLink
        href={resourceOverlayPath('tax.rules', { mode: 'view', id: rule.id })}
        className="pointer-events-auto relative flex min-w-0 items-center gap-1.5 font-medium"
      >
        <TaxAuthorityLogo
          src={obligationType?.logoUrl}
          fallbackSrcs={[obligationType?.authority?.logoUrl]}
          alt={obligationType?.label ?? rule.obligationLabel}
          className={compact ? 'h-7 max-w-24' : 'h-8 max-w-28'}
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={File02Icon} className="size-4" aria-hidden />}
        />
        <span className="min-w-0 truncate">{rule.obligationLabel}</span>
      </ReferenceLink>
      <code className="text-muted-foreground truncate font-mono text-xs">
        {rule.obligationCode}
      </code>
      <div className={compact ? 'border-border/50 mt-2 border-t pt-2' : 'mt-2'}>
        <TaxRuleSetReference
          id={rule.ruleSetId}
          record={ruleSetRecord}
          countries={countries}
          compact={compact}
        />
      </div>
    </div>
  );
}

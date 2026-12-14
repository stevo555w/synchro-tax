'use client';

/**
 * Carte de synthèse d’un scénario de test de règle fiscale.
 *
 * @module features/tax/rule-test-cases/card
 */
import {
  Calendar03Icon,
  File02Icon,
  PencilEdit01Icon,
  Settings02Icon,
  TestTubeIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  CountryResponse,
  RuleResponse,
  RuleSetResponse,
  RuleTestCaseResponse,
} from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import type { CustomRowAction } from '@/components/tables/types';
import { MoneyAmount } from '@/components/common/money-amount';
import { useTaxObligationType, useTaxRule, useTaxRuleSet } from '@/features/tax/hooks';

import { getExpectedTaxAmount, getSupportedTaxCurrency } from './presentation';
import { TaxRuleTestCaseRuleReference } from './rule-reference';
import { TaxJsonKeyLabel } from '../tax-json-value-preview';
import type { TaxRuleTestCaseTableActions } from './table/types';

/** Props de la carte et de ses références préchargées. */
export interface TaxRuleTestCaseCardProps {
  /** Scénario OpenAPI à présenter. */
  record: RuleTestCaseResponse;
  /** Règle préchargée, si elle figure dans le catalogue courant. */
  rule?: RuleResponse;
  /** Jeu parent préchargé, si disponible. */
  ruleSet?: RuleSetResponse;
  /** Catalogue de pays pour formater la devise du scénario. */
  countries?: CountryResponse[];
  /** Actions d’administration de la carte. */
  actions: TaxRuleTestCaseTableActions;
}

/**
 * Affiche nom, références, entrées et résultat attendu sous forme de carte.
 * Le test est accessible à tout statut; modification et suppression sont
 * réservées aux scénarios d’un jeu parent en brouillon.
 *
 * @param props Scénario, références résolues et callbacks d’action.
 * @returns Carte de consultation avec test et commandes conditionnées au statut.
 */
export function TaxRuleTestCaseCard({
  record,
  rule,
  ruleSet,
  countries = [],
  actions,
}: TaxRuleTestCaseCardProps) {
  const t = useTranslations('admin.tax.ruleTestCases');
  const locale = useLocale();
  const ruleQuery = useTaxRule(record.ruleId, { enabled: !rule });
  const resolvedRule = rule ?? ruleQuery.data;
  const obligationTypeQuery = useTaxObligationType(resolvedRule?.obligationTypeId ?? '', {
    enabled: Boolean(resolvedRule?.obligationTypeId),
  });
  const obligationType = obligationTypeQuery.data;
  const ruleSetQuery = useTaxRuleSet(record.ruleSetId, { enabled: !ruleSet });
  const resolvedRuleSet = ruleSet ?? ruleSetQuery.data;
  const canManage = resolvedRuleSet?.status === 'draft';
  const amount = getExpectedTaxAmount(record.expected);
  const country = resolvedRuleSet
    ? countries.find((candidate) => candidate.code === resolvedRuleSet.countryCode)
    : undefined;
  const currency =
    getSupportedTaxCurrency(
      typeof resolvedRule?.formula.currency === 'string'
        ? resolvedRule.formula.currency
        : undefined,
    ) ?? getSupportedTaxCurrency(country?.defaultCurrency);
  const customActions: CustomRowAction<RuleTestCaseResponse>[] = [
    {
      label: t('actions.test'),
      icon: <HugeiconsIcon icon={TestTubeIcon} className="size-4" aria-hidden />,
      onClick: () => actions.onTest(record.id),
    },
    ...(canManage
      ? [
          {
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            disabled: actions.isPending,
            onClick: () => actions.onEdit(record.id),
          },
        ]
      : []),
  ];

  return (
    <article className="bg-card/30 border-border/60 hover:border-primary/35 hover:bg-card/60 relative flex min-w-0 flex-col overflow-hidden rounded-sm border shadow-sm transition-colors hover:shadow-md">
      <button
        type="button"
        aria-label={`${t('actions.view')}: ${record.name}`}
        onClick={() => actions.onView(record.id)}
        className="focus-visible:outline-primary absolute inset-0 z-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
      />
      <header className="pointer-events-none relative z-10 flex min-w-0 items-start gap-3 p-3 pb-2">
        <TaxAuthorityLogo
          src={obligationType?.logoUrl}
          fallbackSrcs={[obligationType?.authority?.logoUrl]}
          alt={obligationType?.label ?? resolvedRule?.obligationLabel ?? record.name}
          className="h-10 max-w-36"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={File02Icon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{record.name}</h2>
          {resolvedRule && (
            <p className="text-muted-foreground mt-1 truncate text-sm">
              {resolvedRule.obligationLabel}
            </p>
          )}
        </div>
        <div className="pointer-events-auto relative">
          <DataTableRowActions
            row={record}
            actions={{
              customActions,
              onDelete: canManage ? () => actions.onDelete(record) : undefined,
            }}
          />
        </div>
      </header>

      <div className="border-border/60 pointer-events-none relative z-10 mx-3 flex flex-wrap gap-1.5 border-y py-2.5">
        <Badge variant={canManage ? 'secondary' : 'outline'} className="gap-1.5">
          <HugeiconsIcon
            icon={canManage ? PencilEdit01Icon : File02Icon}
            className="size-3.5"
            aria-hidden
          />
          {t(canManage ? 'values.draft' : 'values.readOnly')}
        </Badge>
        <Badge variant="outline" className="gap-1.5">
          <HugeiconsIcon icon={Settings02Icon} className="size-3.5" aria-hidden />
          {t('values.inputCount', { count: Object.keys(record.inputs).length })}
        </Badge>
      </div>

      <div className="divide-border/60 pointer-events-none relative z-10 flex-1 divide-y px-3">
        <section className="min-w-0 py-3">
          <h3 className="text-muted-foreground mb-1.5 text-[11px] font-semibold uppercase tracking-wide">
            {t('table.rule')}
          </h3>
          <div className="border-border/50 ms-2 min-w-0 border-s ps-3">
            <TaxRuleTestCaseRuleReference
              id={record.ruleId}
              record={resolvedRule}
              ruleSetRecord={resolvedRuleSet}
              countries={countries}
              compact
            />
          </div>
        </section>
        <section className="min-w-0 py-3">
          <h3 className="text-muted-foreground mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <HugeiconsIcon icon={Settings02Icon} className="size-3.5" aria-hidden />
            {t('table.inputs')}
          </h3>
          <div className="border-border/50 ms-2 flex min-w-0 flex-wrap gap-1.5 border-s ps-3">
            {Object.keys(record.inputs).length ? (
              <>
                {Object.keys(record.inputs)
                  .slice(0, 4)
                  .map((key) => (
                    <Badge key={key} variant="outline" className="max-w-full truncate">
                      <TaxJsonKeyLabel name={key} />
                    </Badge>
                  ))}
                {Object.keys(record.inputs).length > 4 && (
                  <Badge variant="secondary">
                    {t('values.moreInputs', { count: Object.keys(record.inputs).length - 4 })}
                  </Badge>
                )}
              </>
            ) : (
              <span className="text-muted-foreground text-sm">{t('values.emptyInputs')}</span>
            )}
          </div>
        </section>
        <section className="min-w-0 py-3">
          <h3 className="text-muted-foreground mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <HugeiconsIcon icon={Settings02Icon} className="size-3.5" aria-hidden />
            {t('table.expectedAmount')}
          </h3>
          <div className="bg-primary/10 ms-2 flex min-w-0 items-center justify-between gap-3 rounded-sm px-3 py-2.5">
            {amount ? (
              currency ? (
                <MoneyAmount
                  amount={amount}
                  currency={currency}
                  locale={locale}
                  variant="data"
                  className="font-semibold text-blue-950 dark:text-blue-100"
                />
              ) : (
                <data
                  value={amount}
                  className="font-mono text-sm font-semibold tabular-nums text-blue-950 dark:text-blue-100"
                >
                  {amount}
                </data>
              )
            ) : (
              <span className="text-muted-foreground text-sm">{t('values.amountUnavailable')}</span>
            )}
          </div>
        </section>
      </div>

      <footer className="border-border/50 pointer-events-none relative z-10 flex min-w-0 items-center justify-between gap-3 border-t px-3 py-2.5">
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          <HugeiconsIcon icon={Calendar03Icon} className="size-3.5 shrink-0" aria-hidden />
          <DateDisplay value={record.createdAt} locale={locale} variant="short" />
        </span>
      </footer>
    </article>
  );
}

TaxRuleTestCaseCard.displayName = 'TaxRuleTestCaseCard';

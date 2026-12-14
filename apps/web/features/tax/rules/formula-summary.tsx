'use client';

/**
 * Résumé localisé des formules fiscales pour les cartes et tableaux.
 *
 * @module features/tax/rules/formula-summary
 */
import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';

import { MoneyAmount } from '@/components/common/money-amount';
import { TaxJsonKeyLabel } from '@/features/tax/tax-json-value-preview';
import type { Locale } from '@/i18n/routing';
import { SUPPORTED_CURRENCIES } from '@/lib/constants/config';

import { getTaxRuleFormulaSummary } from './presentation';

const FORMULA_BASE_TRANSLATIONS = {
  amount: 'keys.amount',
  amount_ht: 'keys.amount_ht',
  annual_income: 'keys.annual_income',
  annual_result: 'keys.annual_result',
  gross_salary: 'keys.gross_salary',
  income: 'keys.income',
  monthly_income: 'keys.monthly_income',
  monthly_turnover: 'keys.monthly_turnover',
  sale: 'keys.sale',
  taxable_base: 'keys.taxable_base',
  taxable_income: 'keys.taxable_income',
  taxable_profit: 'keys.taxable_profit',
} as const;

const KNOWN_FORMULA_KEYS = new Set([
  'type',
  'base',
  'total_rate',
  'rate',
  'rate_percent',
  'fixed',
  'employee_rate',
  'employer_rate',
  'ceiling_monthly',
  'ceiling_annual',
  'period',
  'currency',
  'brackets',
  'note',
  'demonstration',
]);

/** Props du résumé compact d’une formule de règle fiscale. */
export interface TaxRuleFormulaSummaryProps {
  /** Formule déclarative à condenser sans supprimer ses paramètres. */
  formula: Record<string, unknown>;
  /** Classes additionnelles du conteneur. */
  className?: string;
}

/**
 * Présente le type, la base et le taux sous forme de phrase, puis tous les
 * paramètres qui complètent la formule (plafonds, tranches, devise et période).
 *
 * @param props Formule JSON et classes de présentation.
 * @returns Une formule métier complète et lisible dans les cartes et cellules.
 */
export function TaxRuleFormulaSummary({ formula, className }: TaxRuleFormulaSummaryProps) {
  const locale = useLocale();
  const t = useTranslations('admin.tax.rules.json');
  const rulesT = useTranslations('admin.tax.rules');
  const formulaType = typeof formula.type === 'string' ? formula.type : '';
  const baseKey =
    typeof formula.base === 'string'
      ? formula.base
      : formulaType === 'percentage'
        ? 'gross_salary'
        : formulaType === 'progressive'
          ? 'taxable_income'
          : '';
  const base = resolveBase(baseKey, t);
  const currencyCode = formula.currency;
  const currency = resolveCurrency(currencyCode, t);
  const period = resolvePeriod(formula.period, t);
  const rateField =
    formula.total_rate !== undefined
      ? 'total_rate'
      : formula.rate_percent !== undefined
        ? 'rate_percent'
        : 'rate';
  const rate = formatRate(formula[rateField], locale, rateField === 'rate_percent');
  const brackets = Array.isArray(formula.brackets) ? formula.brackets : [];
  const isProgressive = formulaType === 'progressive' || Array.isArray(formula.brackets);
  const summary =
    isProgressive && base
      ? t('summary.progressive', {
          type: t('values.types.progressive'),
          base,
        })
      : rate && formulaType
        ? base
          ? t('summary.rateOnBase', {
              type: resolveFormulaType(formulaType, t),
              rate,
              base,
            })
          : t('summary.rateWithoutBase', {
              type: resolveFormulaType(formulaType, t),
              rate,
            })
        : getTaxRuleFormulaSummary(formula, locale) || rulesT('values.emptyFormula');

  const details: ReactNode[] = [];
  if (isProgressive) {
    details.push(
      <span key="bracket-count" className="text-muted-foreground text-xs">
        {t('summary.bracketCount', { count: brackets.length })}
      </span>,
    );
    brackets.forEach((value, index) => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        details.push(
          <span key={`bracket-${index}`} className="text-destructive text-xs">
            {JSON.stringify(value)}
          </span>,
        );
        return;
      }
      const bracket = value as Record<string, unknown>;
      const lower = formatBracketBound(bracket.from, currencyCode, locale);
      const upper =
        bracket.to === null || bracket.to === undefined
          ? t('values.noUpperBound')
          : formatBracketBound(bracket.to, currencyCode, locale);
      const bracketRate = formatRate(bracket.rate, locale);
      const hasFixed = bracket.fixed !== undefined && bracket.fixed !== null;
      details.push(
        <span
          key={`bracket-${index}`}
          className="border-border/70 bg-background inline-flex max-w-full flex-wrap items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs"
        >
          <span className="text-muted-foreground">
            {t('summary.bracketRange', { index: index + 1, lower, upper })}
          </span>
          {bracketRate && (
            <Badge variant="outline" className="h-5 rounded-sm px-1.5 py-0 text-[10px]">
              {t('keys.rate')} {bracketRate}
            </Badge>
          )}
          {hasFixed && (
            <Badge variant="outline" className="h-5 rounded-sm px-1.5 py-0 text-[10px]">
              {t('keys.fixed')}{' '}
              {renderAmount(bracket.fixed, currencyCode, locale, rulesT('values.notSpecified'))}
            </Badge>
          )}
          {Object.entries(bracket)
            .filter(([key]) => !['from', 'to', 'rate', 'fixed'].includes(key))
            .map(([key, value]) => (
              <span key={key} className="text-muted-foreground">
                <TaxJsonKeyLabel name={key} />: {formatUnknownValue(value)}
              </span>
            ))}
          {!bracketRate && !hasFixed && (
            <span className="text-destructive">{rulesT('values.notSpecified')}</span>
          )}
        </span>,
      );
    });
  }

  if (formulaType === 'percentage') {
    const employeeRate = formatRate(formula.employee_rate, locale);
    const employerRate = formatRate(formula.employer_rate, locale);
    if (employeeRate || employerRate) {
      details.push(
        <span key="contribution-parts" className="text-muted-foreground text-xs">
          {t('summary.contributionParts', {
            employee: employeeRate ?? '—',
            employer: employerRate ?? '—',
          })}
        </span>,
      );
    }
  }

  if (base && !isProgressive && !rate) {
    details.push(
      <span key="base" className="text-muted-foreground text-xs">
        {t('keys.base')}: {base}
      </span>,
    );
  }

  const periodAndCurrency = [
    period ? `${t('keys.period')}: ${period}` : null,
    currency ? `${t('keys.currency')}: ${currency}` : null,
  ].filter((value): value is string => value !== null);
  if (periodAndCurrency.length > 0) {
    details.push(
      <span key="period-currency" className="text-muted-foreground text-xs">
        {periodAndCurrency.join(' · ')}
      </span>,
    );
  }

  for (const [key, label] of [
    ['ceiling_monthly', t('summary.monthlyCeiling')],
    ['ceiling_annual', t('summary.annualCeiling')],
  ] as const) {
    if (key in formula) {
      details.push(
        <span key={key} className="text-muted-foreground text-xs">
          {label}: {renderCeiling(formula[key], currencyCode, locale, t)}
        </span>,
      );
    }
  }

  if (typeof formula.note === 'string' && formula.note.trim()) {
    details.push(
      <span key="note" className="text-xs text-amber-800 dark:text-amber-200">
        {t('summary.note', { note: formula.note })}
      </span>,
    );
  }
  if ('fixed' in formula) {
    details.push(
      <span key="fixed" className="text-muted-foreground text-xs">
        <TaxJsonKeyLabel name="fixed" />:{' '}
        {renderAmount(formula.fixed, currencyCode, locale, rulesT('values.notSpecified'))}
      </span>,
    );
  }
  if ('demonstration' in formula) {
    details.push(
      <span key="demonstration" className="text-xs text-amber-800 dark:text-amber-200">
        <TaxJsonKeyLabel name="demonstration" />:{' '}
        {formula.demonstration === true
          ? t('summary.demonstration')
          : formatUnknownValue(formula.demonstration)}
      </span>,
    );
  }

  for (const [key, value] of Object.entries(formula)) {
    if (KNOWN_FORMULA_KEYS.has(key)) continue;
    details.push(
      <span key={`extra-${key}`} className="text-muted-foreground text-xs">
        <TaxJsonKeyLabel name={key} />: {formatUnknownValue(value)}
      </span>,
    );
  }

  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <span className="wrap-break-word block whitespace-normal text-sm font-semibold tabular-nums">
        {summary}
      </span>
      {details.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{details}</div>
      )}
    </div>
  );
}

function renderCeiling(
  value: unknown,
  currencyCode: unknown,
  locale: Locale,
  t: ReturnType<typeof useTranslations<'admin.tax.rules.json'>>,
) {
  if (value === null) return t('values.noCeiling');
  const amount =
    typeof value === 'number' && Number.isFinite(value)
      ? String(value)
      : typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value)
        ? value
        : null;
  if (amount === null) return formatUnknownValue(value);
  return renderAmount(amount, currencyCode, locale, amount);
}

function renderAmount(
  value: unknown,
  currencyCode: unknown,
  locale: Locale,
  fallback: string,
): ReactNode {
  const amount =
    typeof value === 'number' && Number.isFinite(value)
      ? String(value)
      : typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value)
        ? value
        : null;
  if (amount === null) return fallback;
  const currency = SUPPORTED_CURRENCIES.find(({ code }) => code === currencyCode)?.code;
  return currency ? (
    <MoneyAmount amount={amount} currency={currency} locale={locale} size="sm" />
  ) : (
    <data value={amount} className="font-mono tabular-nums">
      {new Intl.NumberFormat(locale).format(Number(amount))}
      {typeof currencyCode === 'string' ? ` ${currencyCode}` : ''}
    </data>
  );
}

function formatBracketBound(value: unknown, currencyCode: unknown, locale: Locale): string {
  const amount =
    typeof value === 'number' && Number.isFinite(value)
      ? value
      : typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value)
        ? Number(value)
        : null;
  if (amount === null) return formatUnknownValue(value);
  const currency = SUPPORTED_CURRENCIES.find(({ code }) => code === currencyCode)?.code;
  return currency
    ? new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: 2,
      }).format(amount)
    : new Intl.NumberFormat(locale).format(amount);
}

function formatUnknownValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value) ?? String(value);
}

function resolveBase(
  value: string,
  t: ReturnType<typeof useTranslations<'admin.tax.rules.json'>>,
): string {
  if (!value) return '';
  const translationKey = FORMULA_BASE_TRANSLATIONS[value as keyof typeof FORMULA_BASE_TRANSLATIONS];
  return translationKey
    ? t(translationKey)
    : value.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
}

function resolveFormulaType(
  value: string,
  t: ReturnType<typeof useTranslations<'admin.tax.rules.json'>>,
): string {
  switch (value) {
    case 'percentage':
      return t('values.types.percentage');
    case 'rate':
      return t('values.types.rate');
    case 'rate_on_base':
      return t('values.types.rate_on_base');
    case 'progressive':
      return t('values.types.progressive');
    default:
      return value.replaceAll('_', ' ');
  }
}

function resolvePeriod(
  value: unknown,
  t: ReturnType<typeof useTranslations<'admin.tax.rules.json'>>,
): string {
  if (typeof value !== 'string') return '';
  switch (value) {
    case 'monthly':
      return t('values.periods.monthly');
    case 'quarterly':
      return t('values.periods.quarterly');
    case 'annual':
      return t('values.periods.annual');
    case 'one_off':
      return t('values.periods.one_off');
    default:
      return value;
  }
}

function resolveCurrency(
  value: unknown,
  t: ReturnType<typeof useTranslations<'admin.tax.rules.json'>>,
): string {
  if (typeof value !== 'string') return '';
  const name = (() => {
    switch (value) {
      case 'XAF':
        return t('values.currencies.XAF');
      case 'XOF':
        return t('values.currencies.XOF');
      case 'EUR':
        return t('values.currencies.EUR');
      case 'USD':
        return t('values.currencies.USD');
      default:
        return value;
    }
  })();
  return `${name} (${value})`;
}

function formatRate(value: unknown, locale: string, valueIsPercent = false): string | null {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(parsed)) return null;
  const fraction = valueIsPercent || Math.abs(parsed) > 1 ? parsed / 100 : parsed;
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 4,
  }).format(fraction);
}

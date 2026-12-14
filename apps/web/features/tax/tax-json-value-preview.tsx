'use client';

/**
 * Aperçu localisé des objets JSON fiscaux sans altérer leur représentation.
 *
 * @module features/tax/tax-json-value-preview
 */
import type { CountryResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { useLocale, useTranslations } from 'next-intl';

import {
  JsonValuePreview,
  type JsonPreviewValue,
  type JsonValuePreviewKeyResolver,
  type JsonValuePreviewScalarRenderer,
} from '@/components/common/json-value-preview';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { MoneyAmount } from '@/components/common/money-amount';
import type { Locale } from '@/i18n/routing';
import { SUPPORTED_CURRENCIES } from '@/lib/constants/config';
import { getLocalizedCountryName } from '@/lib/utils/country';

const KEY_TRANSLATIONS = {
  country_code: 'keys.country_code',
  transaction_type: 'keys.transaction_type',
  tax_type: 'keys.tax_type',
  regimeCodes: 'keys.regimeCodes',
  type: 'keys.type',
  base: 'keys.base',
  currency: 'keys.currency',
  period: 'keys.period',
  frequency: 'keys.frequency',
  brackets: 'keys.brackets',
  from: 'keys.from',
  to: 'keys.to',
  rate: 'keys.rate',
  rate_percent: 'keys.rate_percent',
  fixed: 'keys.fixed',
  total_rate: 'keys.total_rate',
  employee_rate: 'keys.employee_rate',
  employer_rate: 'keys.employer_rate',
  ceiling_monthly: 'keys.ceiling_monthly',
  ceiling_annual: 'keys.ceiling_annual',
  note: 'keys.note',
  demonstration: 'keys.demonstration',
  month: 'keys.month',
  day: 'keys.day',
  day_of_month: 'keys.day_of_month',
  month_offset: 'keys.month_offset',
  gross_salary: 'keys.gross_salary',
  taxable_income: 'keys.taxable_income',
  annual_income: 'keys.annual_income',
  monthly_income: 'keys.monthly_income',
  monthly_turnover: 'keys.monthly_turnover',
  taxable_profit: 'keys.taxable_profit',
  annual_result: 'keys.annual_result',
  sale: 'keys.sale',
  income: 'keys.income',
  amount: 'keys.amount',
  amount_ht: 'keys.amount_ht',
  taxable_base: 'keys.taxable_base',
  tax_amount: 'keys.tax_amount',
  effective_rate: 'keys.effective_rate',
  total_amount: 'keys.total_amount',
  total_ttc: 'keys.total_ttc',
  employee_amount: 'keys.employee_amount',
  employer_amount: 'keys.employer_amount',
  acompte: 'keys.acompte',
} as const;

const ENUM_TRANSLATIONS = {
  type: {
    progressive: 'values.types.progressive',
    percentage: 'values.types.percentage',
    rate: 'values.types.rate',
    rate_on_base: 'values.types.rate_on_base',
  },
  period: {
    monthly: 'values.periods.monthly',
    quarterly: 'values.periods.quarterly',
    annual: 'values.periods.annual',
    one_off: 'values.periods.one_off',
  },
  frequency: {
    monthly: 'values.periods.monthly',
    quarterly: 'values.periods.quarterly',
    annual: 'values.periods.annual',
    one_off: 'values.periods.one_off',
  },
  transaction_type: {
    salary: 'values.transactionTypes.salary',
    sale: 'values.transactionTypes.sale',
    income: 'values.transactionTypes.income',
    annual_result: 'values.transactionTypes.annual_result',
  },
  tax_type: {
    patente: 'values.taxTypes.patente',
  },
  base: {
    gross_salary: 'keys.gross_salary',
    taxable_income: 'keys.taxable_income',
    annual_income: 'keys.annual_income',
    monthly_income: 'keys.monthly_income',
    monthly_turnover: 'keys.monthly_turnover',
    taxable_profit: 'keys.taxable_profit',
    annual_result: 'keys.annual_result',
    sale: 'keys.sale',
    income: 'keys.income',
    amount: 'keys.amount',
    amount_ht: 'keys.amount_ht',
    taxable_base: 'keys.taxable_base',
  },
} as const;

const CURRENCY_TRANSLATIONS = {
  XAF: 'values.currencies.XAF',
  XOF: 'values.currencies.XOF',
  EUR: 'values.currencies.EUR',
  USD: 'values.currencies.USD',
} as const;

const PERCENTAGE_KEYS = new Set([
  'rate',
  'rate_percent',
  'total_rate',
  'employee_rate',
  'employer_rate',
  'effective_rate',
]);

const AMOUNT_KEYS = new Set([
  'fixed',
  'ceiling_monthly',
  'ceiling_annual',
  'gross_salary',
  'taxable_income',
  'annual_income',
  'monthly_income',
  'monthly_turnover',
  'taxable_profit',
  'annual_result',
  'sale',
  'income',
  'amount',
  'amount_ht',
  'taxable_base',
  'tax_amount',
  'total_amount',
  'total_ttc',
  'employee_amount',
  'employer_amount',
  'acompte',
]);

/** Props partagés par les aperçus fiscaux en lecture seule. */
export interface TaxJsonValuePreviewProps {
  /** Titre accessible et visible de l’objet JSON. */
  label: string;
  /** Objet JSON métier, copié sans transformation. */
  value: JsonPreviewValue;
  /** Devise de repli provenant de la règle ou du pays parent. */
  currencyCode?: string | null;
  /** Pays déjà chargés pour résoudre leurs codes dans la locale active. */
  countries?: CountryResponse[];
  /** Classes additionnelles du cadre d’aperçu. */
  className?: string;
  /** Masque l’action de copie lorsque l’aperçu sert uniquement de résumé. */
  showCopyButton?: boolean;
  /** Teinte sémantique des valeurs pour distinguer entrées et résultats. */
  valueTone?: 'actual' | 'expected' | 'formula' | 'input';
}

/** Props du libellé condensé d’une clé fiscale dans les cartes et tableaux. */
export interface TaxJsonKeyLabelProps {
  /** Clé JSON à traduire; sa valeur d’origine reste disponible au survol. */
  name: string;
  /** Classes additionnelles du libellé. */
  className?: string;
}

/**
 * Affiche une clé métier localisée dans les synthèses compactes.
 *
 * @param props Clé JSON et classes optionnelles.
 * @returns Libellé traduit ou clé inconnue humanisée.
 */
export function TaxJsonKeyLabel({ name, className }: TaxJsonKeyLabelProps) {
  const t = useTranslations('admin.tax.rules.json');
  const translationKey = KEY_TRANSLATIONS[name as keyof typeof KEY_TRANSLATIONS];
  const label = translationKey
    ? t(translationKey)
    : name.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2');

  return (
    <span className={className} title={name}>
      {label}
    </span>
  );
}

/**
 * Résout les libellés, pays, devises, taux et montants affichés dans les
 * règles et scénarios fiscaux, tout en gardant la copie JSON d’origine.
 *
 * @param props JSON à afficher et références disponibles pour le résoudre.
 * @returns Aperçu hiérarchique avec libellés et valeurs métier localisés.
 */
export function TaxJsonValuePreview({
  label,
  value,
  currencyCode,
  countries = [],
  className,
  showCopyButton,
  valueTone = 'formula',
}: TaxJsonValuePreviewProps) {
  const locale = useLocale();
  const t = useTranslations('admin.tax.rules.json');
  const countryByCode = new Map(countries.map((country) => [country.code, country]));
  const rootCurrencyCode =
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.currency === 'string'
      ? value.currency
      : currencyCode;
  const currency =
    SUPPORTED_CURRENCIES.find(({ code }) => code === rootCurrencyCode)?.code ??
    SUPPORTED_CURRENCIES.find(({ code }) => code === currencyCode)?.code;

  const resolveKeyLabel: JsonValuePreviewKeyResolver = (key) => {
    const translationKey = KEY_TRANSLATIONS[key as keyof typeof KEY_TRANSLATIONS];
    return translationKey
      ? t(translationKey)
      : key.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  };

  const renderScalarValue: JsonValuePreviewScalarRenderer = (scalar, key, path) => {
    if (scalar === null) {
      if (key === 'ceiling_monthly' || key === 'ceiling_annual') {
        return <span className="text-muted-foreground text-sm">{t('values.noCeiling')}</span>;
      }
      if (key === 'to' && path.includes('brackets')) {
        return <span className="text-muted-foreground text-sm">{t('values.noUpperBound')}</span>;
      }
      return null;
    }
    if (key === null) return null;

    if (typeof scalar === 'string') {
      if (key === 'currency') {
        const translationKey = CURRENCY_TRANSLATIONS[scalar as keyof typeof CURRENCY_TRANSLATIONS];
        return (
          <span className="text-sm">
            {translationKey ? t(translationKey) : scalar}{' '}
            <code className="text-muted-foreground font-mono text-xs">({scalar})</code>
          </span>
        );
      }
      if (key === 'country_code') {
        const country = countryByCode.get(scalar);
        const fallback = country
          ? locale.startsWith('fr')
            ? country.nameFr
            : country.nameEn
          : scalar;
        const countryName = getLocalizedCountryName(scalar, locale, fallback);
        return (
          <Badge
            variant="outline"
            className={`inline-flex h-7 gap-1.5 rounded-sm px-2 ${getValueToneClass(valueTone)}`}
          >
            <CountryLogo
              countryCode={scalar}
              logoUrl={country?.logoUrl}
              className="size-4 shrink-0"
            />
            <span>{countryName}</span>
            <code className="font-mono text-[10px]">({scalar})</code>
          </Badge>
        );
      }

      const enumGroup = ENUM_TRANSLATIONS[key as keyof typeof ENUM_TRANSLATIONS];
      if (enumGroup && scalar in enumGroup) {
        const enumTranslation = enumGroup[scalar as keyof typeof enumGroup];
        return <span className="text-sm">{t(enumTranslation)}</span>;
      }
      if (PERCENTAGE_KEYS.has(key) || AMOUNT_KEYS.has(key) || key === 'from' || key === 'to') {
        if (!/^-?\d+(?:\.\d+)?$/.test(scalar)) return <span className="text-sm">{scalar}</span>;
        return renderNumericValue(scalar, key, path, currency, locale, valueTone);
      }
      return null;
    }

    if (typeof scalar === 'number') {
      if (key === 'month' && Number.isInteger(scalar) && scalar >= 1 && scalar <= 12) {
        return (
          <span className="text-sm">
            {new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
              new Date(Date.UTC(2020, scalar - 1, 1)),
            )}
          </span>
        );
      }
      if (PERCENTAGE_KEYS.has(key) || AMOUNT_KEYS.has(key) || key === 'from' || key === 'to') {
        return renderNumericValue(String(scalar), key, path, currency, locale, valueTone);
      }
    }

    return null;
  };

  return (
    <JsonValuePreview
      label={label}
      value={value}
      className={className}
      showCopyButton={showCopyButton}
      resolveKeyLabel={resolveKeyLabel}
      renderScalarValue={renderScalarValue}
    />
  );
}

function renderNumericValue(
  amount: string,
  key: string,
  path: readonly string[],
  currency: (typeof SUPPORTED_CURRENCIES)[number]['code'] | undefined,
  locale: Locale,
  valueTone: NonNullable<TaxJsonValuePreviewProps['valueTone']>,
) {
  const numericValue = Number(amount);
  if (!Number.isFinite(numericValue)) {
    return (
      <Badge variant="outline" className={`rounded-sm font-mono ${getValueToneClass(valueTone)}`}>
        {amount}
      </Badge>
    );
  }

  if (PERCENTAGE_KEYS.has(key)) {
    const fraction =
      key === 'rate_percent'
        ? numericValue / 100
        : Math.abs(numericValue) > 1
          ? numericValue / 100
          : numericValue;
    return (
      <Badge
        variant="outline"
        className={`rounded-sm font-mono tabular-nums ${getValueToneClass(valueTone)}`}
      >
        {new Intl.NumberFormat(locale, {
          style: 'percent',
          maximumFractionDigits: 4,
        }).format(fraction)}
      </Badge>
    );
  }

  const isBracketAmount = path.includes('brackets') && (key === 'from' || key === 'to');
  if (AMOUNT_KEYS.has(key) || isBracketAmount) {
    return currency ? (
      <Badge
        variant="outline"
        className={`rounded-sm font-mono tabular-nums ${getValueToneClass(valueTone)}`}
      >
        <MoneyAmount amount={amount} currency={currency} locale={locale} size="sm" />
      </Badge>
    ) : (
      <Badge
        variant="outline"
        className={`rounded-sm font-mono tabular-nums ${getValueToneClass(valueTone)}`}
      >
        <data value={amount}>{amount}</data>
      </Badge>
    );
  }

  return null;
}

function getValueToneClass(tone: NonNullable<TaxJsonValuePreviewProps['valueTone']>) {
  if (tone === 'input') {
    return 'border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100';
  }
  if (tone === 'actual') {
    return 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100';
  }
  if (tone === 'expected') {
    return 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100';
  }
  return 'border-violet-300 bg-violet-50 text-violet-950 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-100';
}

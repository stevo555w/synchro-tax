'use client';

/**
 * Badges cohérents pour les échéances, l’applicabilité et l’état du jeu parent.
 *
 * @module features/tax/rules/rule-badges
 */
import { ArrowLeftRightIcon, Calendar03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse, RuleSetResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { CountryLogo } from '@/components/tables/factory/country-display';
import { getLocalizedCountryName } from '@/lib/utils/country';

import {
  getTaxRuleApplicabilityCountryCodes,
  getTaxRuleApplicabilityTags,
  getTaxRuleDueDateSchedule,
  TAX_RULE_SET_STATUS_CLASSES,
} from './presentation';
import type { TaxRuleApplicabilityTag } from './presentation';

/** Présente la périodicité et les informations de calendrier d’une règle. */
export function TaxRuleScheduleBadge({
  dueDateRule,
  frequency,
}: {
  dueDateRule: Record<string, unknown>;
  frequency?: string;
}) {
  const t = useTranslations('admin.tax.rules');
  const locale = useLocale();
  const parsedSchedule = getTaxRuleDueDateSchedule(dueDateRule);
  const schedule = parsedSchedule ?? {
    frequency: null,
    day: null,
    month: null,
    monthOffset: null,
    nextMonth: false,
  };
  const hasFrequency = ['monthly', 'quarterly', 'annual', 'one_off'].includes(frequency ?? '');

  if (!parsedSchedule && !hasFrequency) {
    return (
      <Badge
        variant="outline"
        className="text-muted-foreground gap-1.5 whitespace-nowrap rounded-sm"
      >
        <HugeiconsIcon icon={Calendar03Icon} className="size-3.5" aria-hidden />
        {t('values.unsupportedDueDate')}
      </Badge>
    );
  }

  const resolvedFrequency = schedule.frequency ?? frequency;
  const parts: string[] = [];
  if (
    resolvedFrequency === 'monthly' ||
    resolvedFrequency === 'quarterly' ||
    resolvedFrequency === 'annual' ||
    resolvedFrequency === 'one_off'
  ) {
    parts.push(t(`frequencies.${resolvedFrequency}`));
  }

  if (schedule.nextMonth && schedule.day !== null) {
    parts.push(t('dueDate.dayOfNextMonth', { day: schedule.day }));
  } else if (schedule.day !== null && schedule.month !== null) {
    const month = new Intl.DateTimeFormat(locale, { month: 'short' }).format(
      new Date(2020, schedule.month - 1, 1),
    );
    parts.push(t('dueDate.monthDay', { day: schedule.day, month }));
  } else if (schedule.day !== null) {
    parts.push(t('dueDate.dayOfMonth', { day: schedule.day }));
  }

  if (schedule.monthOffset !== null && schedule.monthOffset > 0) {
    parts.push(t('dueDate.monthOffset', { count: schedule.monthOffset }));
  }

  return (
    <Badge variant="outline" className="gap-1.5 whitespace-nowrap rounded-sm">
      <HugeiconsIcon icon={Calendar03Icon} className="size-3.5 shrink-0" aria-hidden />
      {parts.join(' · ') || t('values.unsupportedDueDate')}
    </Badge>
  );
}

/**
 * Présente chaque condition d'applicabilité: juridictions, régimes, nature
 * fiscale, opération et propriétés JSON étendues.
 */
export function TaxRuleApplicabilityBadges({
  applicability,
  countries = [],
}: {
  applicability: Record<string, unknown>;
  countries?: CountryResponse[];
}) {
  const t = useTranslations('admin.tax.rules');
  const locale = useLocale();
  const tags = getTaxRuleApplicabilityTags(applicability);
  const countryBadges = getTaxRuleApplicabilityCountryCodes(applicability).map((countryCode) => {
    const country = countries.find((candidate) => candidate.code === countryCode);
    const countryName = getLocalizedCountryName(
      countryCode,
      locale,
      (locale.startsWith('fr') ? country?.nameFr : country?.nameEn) ?? countryCode,
    );

    return (
      <Badge
        key={countryCode}
        variant="outline"
        className="min-w-0 max-w-full gap-1.5 whitespace-normal"
        title={`${t('applicability.country')}: ${countryName} (${countryCode})`}
      >
        <CountryLogo logoUrl={country?.logoUrl} className="size-4 shrink-0" />
        <span className="shrink-0">{t('applicability.country')}:</span>
        <span className="wrap-break-word min-w-0">{countryName}</span>
        <code className="text-muted-foreground shrink-0 font-mono text-[10px]">{countryCode}</code>
      </Badge>
    );
  });

  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {countryBadges}
      {tags.map((tag, index) => {
        const label = getApplicabilityLabel(t, tag, locale);
        return (
          <Badge
            key={tag.kind === 'custom' ? `custom-${tag.key}` : `${tag.kind}-${index}`}
            variant={
              tag.kind === 'regime' || tag.kind === 'custom' || tag.kind === 'transactionType'
                ? 'outline'
                : 'secondary'
            }
            className={`max-w-full whitespace-normal ${
              tag.kind === 'transactionType' ? 'gap-1.5 rounded-sm' : ''
            } ${
              tag.kind === 'regime' ? 'break-all font-mono' : ''
            } ${tag.kind === 'custom' ? 'break-all text-start' : ''}`}
            title={label}
          >
            {tag.kind === 'transactionType' && (
              <HugeiconsIcon icon={ArrowLeftRightIcon} className="size-3.5 shrink-0" aria-hidden />
            )}
            {label}
          </Badge>
        );
      })}
    </div>
  );
}

/** Présentation colorée partagée des statuts versionnés. */
export function TaxRuleSetStatusBadge({
  status,
  label,
}: {
  status: RuleSetResponse['status'];
  label: string;
}) {
  return (
    <Badge
      variant="outline"
      className={`gap-1.5 whitespace-nowrap ${TAX_RULE_SET_STATUS_CLASSES[status]}`}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />
      {label}
    </Badge>
  );
}

function getApplicabilityLabel(
  t: ReturnType<typeof useTranslations<'admin.tax.rules'>>,
  tag: TaxRuleApplicabilityTag,
  locale: string,
): string {
  if (tag.kind === 'allRegimes') return t('applicability.allRegimes');
  if (tag.kind === 'regime') return tag.value;
  if (tag.kind === 'custom') return `${tag.key}: ${tag.value}`;

  const knownLabels: Record<string, string> = {
    'taxType.patente': t('applicability.taxTypes.patente'),
    'transactionType.sale': t('applicability.transactionTypes.sale'),
    'transactionType.income': t('applicability.transactionTypes.income'),
    'transactionType.annual_result': t('applicability.transactionTypes.annual_result'),
    'transactionType.salary': t('applicability.transactionTypes.salary'),
  };
  const knownLabel = knownLabels[`${tag.kind}.${tag.value}`];
  if (knownLabel) return knownLabel;

  const words = tag.value.replaceAll(/[_-]+/g, ' ').trim().toLocaleLowerCase(locale);
  return words ? words.charAt(0).toLocaleUpperCase(locale) + words.slice(1) : tag.value;
}

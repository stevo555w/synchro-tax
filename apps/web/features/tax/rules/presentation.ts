/**
 * Mise en forme typée des expressions déclaratives reçues par le contrat Tax.
 *
 * @module features/tax/rules/presentation
 */
import type { RuleSetResponse } from '@workspace/contracts';

/** Périodicités prises en charge par le référentiel des obligations. */
export const TAX_RULE_FREQUENCIES = ['monthly', 'quarterly', 'annual', 'one_off'] as const;

/** Classes cohérentes pour les statuts de jeux de règles dans toutes les vues. */
export const TAX_RULE_SET_STATUS_CLASSES: Record<RuleSetResponse['status'], string> = {
  draft: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  in_validation: 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  validated: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  retired: 'border-muted-foreground/20 bg-muted text-muted-foreground',
};

/** Résumé normalisé d’une règle d’échéance déclarative. */
export interface TaxRuleDueDateSchedule {
  /** Fréquence reconnue, absente pour l’ancienne forme `day_of_next_month`. */
  frequency: (typeof TAX_RULE_FREQUENCIES)[number] | null;
  /** Jour du mois, si fourni et valide. */
  day: number | null;
  /** Mois annuel compris entre 1 et 12, si fourni. */
  month: number | null;
  /** Décalage de mois hérité de certains jeux de données. */
  monthOffset: number | null;
  /** Ancienne forme d’échéance utilisée par le moteur d’exécution. */
  nextMonth: boolean;
}

/** Critère métier d’applicabilité affichable dans les vues de catalogue. */
export type TaxRuleApplicabilityTag =
  | { kind: 'allRegimes' }
  | { kind: 'regime' | 'taxType' | 'transactionType'; value: string }
  | { kind: 'custom'; key: string; value: string };

/**
 * Renvoie les codes de régimes explicitement ciblés par une règle.
 *
 * @param applicability Objet OpenAPI d’applicabilité.
 * @returns Une liste vide pour une portée générale, les codes valides, ou
 *   `null` lorsque le contenu ne correspond pas à la forme documentée.
 */
export function getTaxRuleRegimeCodes(applicability: Record<string, unknown>): string[] | null {
  if (!('regimeCodes' in applicability)) return [];
  const codes = applicability.regimeCodes;
  return Array.isArray(codes) && codes.every((code): code is string => typeof code === 'string')
    ? codes
    : null;
}

/**
 * Extrait le code pays documenté dans l'applicabilité d'une règle.
 *
 * @param applicability Objet d'applicabilité renvoyé par l'API.
 * @returns Codes pays lisibles à résoudre dans le référentiel.
 */
export function getTaxRuleApplicabilityCountryCodes(
  applicability: Record<string, unknown>,
): string[] {
  const countryCode = applicability.country_code;
  return typeof countryCode === 'string' && countryCode.trim() ? [countryCode.trim()] : [];
}

/**
 * Lit le jour d’échéance défini par le type actuellement pris en charge.
 *
 * @param dueDateRule Objet OpenAPI d’échéance.
 * @returns Le jour du mois suivant, ou `null` si sa forme est inconnue.
 */
export function getTaxRuleDueDateDay(dueDateRule: Record<string, unknown>): number | null {
  return getTaxRuleDueDateSchedule(dueDateRule)?.day ?? null;
}

/**
 * Normalise les formes historiques et les échéances descriptives des jeux
 * importés, sans modifier la règle JSON conservée par l’API.
 *
 * @param dueDateRule Objet JSON d’échéance.
 * @returns Champs de périodicité reconnus ou `null` si aucune donnée utile.
 */
export function getTaxRuleDueDateSchedule(
  dueDateRule: Record<string, unknown>,
): TaxRuleDueDateSchedule | null {
  const rawFrequency = dueDateRule.frequency;
  const frequency =
    typeof rawFrequency === 'string'
      ? (TAX_RULE_FREQUENCIES.find((candidate) => candidate === rawFrequency) ?? null)
      : null;
  const rawDay =
    dueDateRule.type === 'day_of_next_month' ? dueDateRule.day : dueDateRule.day_of_month;
  const day =
    typeof rawDay === 'number' && Number.isInteger(rawDay) && rawDay >= 1 && rawDay <= 31
      ? rawDay
      : null;
  const rawMonth = dueDateRule.month;
  const month =
    typeof rawMonth === 'number' && Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12
      ? rawMonth
      : null;
  const rawMonthOffset = dueDateRule.month_offset;
  const monthOffset =
    typeof rawMonthOffset === 'number' &&
    Number.isInteger(rawMonthOffset) &&
    rawMonthOffset >= 0 &&
    rawMonthOffset <= 24
      ? rawMonthOffset
      : null;
  const nextMonth = dueDateRule.type === 'day_of_next_month';

  if (!frequency && day === null && month === null && monthOffset === null && !nextMonth) {
    return null;
  }

  return { frequency, day, month, monthOffset, nextMonth };
}

/**
 * Produit une formule courte et lisible pour les cartes et cellules.
 *
 * @param formula Objet JSON de calcul.
 * @param locale Locale active pour les nombres.
 * @returns Pourcentage formaté, note descriptive ou résumé des champs.
 */
export function getTaxRuleFormulaSummary(formula: Record<string, unknown>, locale: string): string {
  const rawRate = formula.rate_percent ?? formula.rate;
  const parsedRate =
    typeof rawRate === 'number'
      ? rawRate
      : typeof rawRate === 'string' && rawRate.trim() !== ''
        ? Number(rawRate)
        : Number.NaN;
  const formulaType = formula.type;

  if (
    Number.isFinite(parsedRate) &&
    (formulaType === 'percentage' ||
      formulaType === 'rate' ||
      formulaType === 'rate_on_base' ||
      formula.rate_percent !== undefined)
  ) {
    const fraction =
      formula.rate_percent !== undefined || Math.abs(parsedRate) > 1
        ? parsedRate / 100
        : parsedRate;
    return new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 4,
    }).format(fraction);
  }

  if (typeof formula.note === 'string' && formula.note.trim()) return formula.note;
  const keys = Object.keys(formula);
  return keys.length > 0 ? keys.join(', ') : '';
}

/**
 * Normalise chaque critère d'applicabilité, y compris les extensions JSON
 * inconnues, afin que les cartes et les cellules ne masquent aucun champ.
 *
 * @param applicability Objet JSON d’applicabilité.
 * @returns Régimes, juridictions, nature fiscale, opération et critères étendus.
 */
export function getTaxRuleApplicabilityTags(
  applicability: Record<string, unknown>,
): TaxRuleApplicabilityTag[] {
  const tags: TaxRuleApplicabilityTag[] = [];
  const representedFields = new Set<string>();
  const regimes = getTaxRuleRegimeCodes(applicability);

  if (regimes !== null) {
    representedFields.add('regimeCodes');
    if (regimes.length === 0) {
      tags.push({ kind: 'allRegimes' });
    } else {
      tags.push(...regimes.map((value) => ({ kind: 'regime' as const, value })));
    }
  }

  const countryCode = applicability.country_code;
  if (typeof countryCode === 'string' && countryCode.trim()) {
    representedFields.add('country_code');
  }

  if (typeof applicability.tax_type === 'string' && applicability.tax_type.trim()) {
    representedFields.add('tax_type');
    tags.push({ kind: 'taxType', value: applicability.tax_type });
  }
  if (typeof applicability.transaction_type === 'string' && applicability.transaction_type.trim()) {
    representedFields.add('transaction_type');
    tags.push({ kind: 'transactionType', value: applicability.transaction_type });
  }

  for (const [key, value] of Object.entries(applicability).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (!representedFields.has(key)) {
      tags.push({ kind: 'custom', key, value: formatApplicabilityValue(value) });
    }
  }

  return tags;
}

function formatApplicabilityValue(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value) ?? String(value);
}

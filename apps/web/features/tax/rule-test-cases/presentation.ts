/**
 * Présentation et validation des valeurs de scénario de test Tax.
 *
 * @module features/tax/rule-test-cases/presentation
 */
import type { CurrencyCode } from '@/lib/constants/config';
import { SUPPORTED_CURRENCIES } from '@/lib/constants/config';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Lit le premier montant de résultat reconnu sans rejeter les nombres JSON.
 *
 * @param expected Résultat attendu renvoyé par l’API.
 * @returns Montant décimal sous forme textuelle, ou `null` s’il est absent.
 */
export function getExpectedTaxAmount(expected: Record<string, unknown>): string | null {
  for (const key of [
    'tax_amount',
    'total_amount',
    'amount',
    'total_ttc',
    'employee_amount',
    'employer_amount',
    'acompte',
  ]) {
    const amount = expected[key];
    if (typeof amount === 'number' && Number.isFinite(amount)) return String(amount);
    if (typeof amount === 'string' && /^-?\d+(?:\.\d+)?$/.test(amount)) return amount;
  }
  return null;
}

/**
 * Déduit les champs numériques requis des formes de formule prises en charge.
 *
 * Les formules typées exposent leur base directement; les arbres arithmétiques
 * exposent leurs champs via des nœuds `{ op: "input", name }`.
 *
 * @param formula Formule canonique de la règle sélectionnée.
 * @returns Clés d'entrée uniques, dans leur ordre d'apparition.
 */
export function getTaxFormulaInputKeys(formula: Record<string, unknown>): string[] {
  const keys = new Set<string>();
  const type = formula.type;

  if (type === 'percentage' || type === 'progressive') {
    const defaultBase = type === 'percentage' ? 'gross_salary' : 'taxable_income';
    const base = formula.base ?? defaultBase;
    if (typeof base === 'string' && base !== 'country_code') keys.add(base);
  } else if (type === 'rate' || type === 'rate_on_base') {
    if (typeof formula.base === 'string' && formula.base !== 'country_code') {
      keys.add(formula.base);
    }
  }

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!isRecord(value)) return;

    const node = value;
    if (node.op === 'input' && typeof node.name === 'string' && node.name !== 'country_code') {
      keys.add(node.name);
    }
    Object.values(node).forEach(visit);
  };
  visit(formula);

  return [...keys];
}

/**
 * Renvoie un code de devise uniquement s’il est pris en charge par le
 * formateur monétaire partagé.
 *
 * @param currencyCode Code fourni par le référentiel pays.
 * @returns Code de devise typé, ou `undefined` s’il n’est pas pris en charge.
 */
export function getSupportedTaxCurrency(currencyCode?: string | null): CurrencyCode | undefined {
  return SUPPORTED_CURRENCIES.find(({ code }) => code === currencyCode)?.code;
}

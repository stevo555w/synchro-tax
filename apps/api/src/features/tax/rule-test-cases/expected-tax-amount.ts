/**
 * Rôle : normaliser le montant principal d'un résultat fiscal attendu.
 *
 * Dépend de : aucune dépendance externe.
 * Utilisé par les schémas de scénario, l'exécution isolée et la publication.
 */
import { round, SCALE } from '../../../common/money/money';

/** Ordre commun de sélection du montant principal dans l'interface et l'API. */
export const EXPECTED_TAX_AMOUNT_KEYS = [
  'tax_amount',
  'total_amount',
  'amount',
  'total_ttc',
  'employee_amount',
  'employer_amount',
  'acompte',
] as const;

/** Toutes les sorties calculées qu'un scénario peut vérifier explicitement. */
export const EXPECTED_TAX_RESULT_KEYS = [
  ...EXPECTED_TAX_AMOUNT_KEYS,
  'rate',
  'effective_rate',
] as const;

const DECIMAL_AMOUNT = /^-?\d+(?:\.\d+)?$/;
const MAX_AMOUNT_TEXT_LENGTH = 64;

/**
 * Extrait le premier montant reconnu sans perdre les nombres JSON finis.
 *
 * @param expected Objet d'attendus stocké pour un scénario.
 * @returns Montant décimal normalisé en chaîne, ou `null` si aucun n'est valide.
 */
export function getExpectedTaxAmount(
  expected: Record<string, unknown>,
): string | null {
  return getExpectedTaxAmountEntry(expected)?.amount ?? null;
}

/**
 * Identifie la clé et la valeur retenues comme montant principal.
 *
 * @param expected Objet d'attendus stocké pour un scénario.
 * @returns Clé et montant normalisé, ou `null` si aucun montant n'est valide.
 */
export function getExpectedTaxAmountEntry(
  expected: Record<string, unknown>,
): { key: (typeof EXPECTED_TAX_AMOUNT_KEYS)[number]; amount: string } | null {
  for (const key of EXPECTED_TAX_AMOUNT_KEYS) {
    const value = expected[key];
    if (
      typeof value === 'string' &&
      value.length <= MAX_AMOUNT_TEXT_LENGTH &&
      DECIMAL_AMOUNT.test(value)
    ) {
      return { key, amount: round(value, SCALE.MONEY) };
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      const decimal = expandExponent(value.toString());
      if (decimal.length <= MAX_AMOUNT_TEXT_LENGTH) {
        return { key, amount: round(decimal, SCALE.MONEY) };
      }
    }
  }
  return null;
}

function expandExponent(value: string): string {
  const match = value.match(/^(-?)(\d+)(?:\.(\d+))?e([+-]?\d+)$/i);
  if (!match) return value;

  const [, sign, integer, fraction = '', exponentText] = match;
  const digits = `${integer}${fraction}`;
  const decimalPosition = integer.length + Number(exponentText);
  if (decimalPosition <= 0) {
    return `${sign}0.${'0'.repeat(-decimalPosition)}${digits}`;
  }
  if (decimalPosition >= digits.length) {
    return `${sign}${digits}${'0'.repeat(decimalPosition - digits.length)}`;
  }
  return `${sign}${digits.slice(0, decimalPosition)}.${digits.slice(decimalPosition)}`;
}

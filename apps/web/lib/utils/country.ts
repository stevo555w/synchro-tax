/**
 * Rôle : utilitaires purs de présentation des codes pays ISO 3166-1 alpha-2.
 */

/**
 * Renvoie le nom d’un pays dans la locale active, avec le libellé API comme
 * solution de repli quand `Intl.DisplayNames` ne reconnaît pas le code.
 */
export function getLocalizedCountryName(
  countryCode: string,
  locale: string,
  fallback: string,
): string {
  const localizedName = new Intl.DisplayNames([locale], { type: 'region' }).of(countryCode);
  return localizedName && localizedName !== countryCode ? localizedName : fallback;
}

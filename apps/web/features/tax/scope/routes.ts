import { adminPaths } from '@/lib/constants/routes';

/**
 * Returns the route prefix for the global or country-specific tax workspace.
 *
 * @param countryCode Active country, or `null` for supranational scope.
 * @returns A locale-independent application path.
 */
export function getTaxScopeBasePath(countryCode: string | null): string {
  return countryCode ? adminPaths.taxCountry(countryCode) : adminPaths.tax;
}

/**
 * Preserves the current tax resource path while applying a new scope prefix.
 *
 * @param pathname Current locale-independent pathname.
 * @param countryCode Scope to apply, or `null` for all countries.
 * @returns Canonical pathname for the requested scope.
 */
export function getTaxScopePath(pathname: string, countryCode: string | null): string {
  if (pathname === adminPaths.home || /^\/admin\/[A-Za-z]{2}\/?$/.test(pathname)) {
    return countryCode ? adminPaths.countryHome(countryCode) : adminPaths.home;
  }

  const countryTaxPrefix = pathname.match(/^\/admin\/[A-Za-z]{2}\/tax(?=\/|$)/)?.[0];
  const remainder = countryTaxPrefix
    ? pathname.slice(countryTaxPrefix.length)
    : pathname.startsWith(`${adminPaths.tax}/`)
      ? pathname.slice(adminPaths.tax.length).replace(/^\/[A-Za-z]{2}(?=\/|$)/, '')
      : '';
  return `${getTaxScopeBasePath(countryCode)}${remainder}`;
}

/**
 * Checks whether a path belongs to the global, canonical country, or legacy
 * country-prefixed tax workspace.
 *
 * @param pathname Current locale-independent pathname.
 * @returns `true` for a tax workspace route.
 */
export function isTaxScopePathname(pathname: string): boolean {
  return (
    pathname === adminPaths.tax ||
    pathname.startsWith(`${adminPaths.tax}/`) ||
    /^\/admin\/[A-Za-z]{2}\/tax(?:\/|$)/.test(pathname)
  );
}

/**
 * Builds a country-aware route for a tax resource.
 *
 * @param countryCode Active country, or `null` for global administration.
 * @param resource Resource segment (for example `rules`).
 * @returns The resource path under the selected scope.
 */
export function getTaxScopedResourcePath(countryCode: string | null, resource: string): string {
  return `${getTaxScopeBasePath(countryCode)}/${resource.replace(/^\/+/, '')}`;
}

import { notFound, redirect } from 'next/navigation';

import TaxObligationTypesPage from '../tax/obligation-types/page';
import TaxRegimesPage from '../tax/regimes/page';
import TaxRuleSetsPage from '../tax/rule-sets/page';
import TaxRuleTestCasesPage from '../tax/rule-test-cases/page';
import TaxRulesPage from '../tax/rules/page';
import { TaxScopeLanding } from '@/features/tax/scope/landing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

const TAX_RESOURCE_PAGES = {
  rules: TaxRulesPage,
  regimes: TaxRegimesPage,
  'rule-sets': TaxRuleSetsPage,
  'obligation-types': TaxObligationTypesPage,
  'rule-test-cases': TaxRuleTestCasesPage,
} as const;

/**
 * Renders the shared tax workspace under a country path and resolves details
 * to the common resource overlay.
 *
 * @param props Locale, country code, and optional resource path.
 * @returns A tax landing page, resource page, or overlay redirect.
 */
export async function ScopedTaxResourcePage({
  params,
}: {
  params: Promise<{ locale: string; countryCode: string; resource?: string[] }>;
}) {
  const { locale, countryCode, resource = [] } = await params;
  if (!/^[A-Za-z]{2}$/.test(countryCode)) notFound();
  if (resource.length === 0) return <TaxScopeLanding />;

  const [resourceName, id, ...extraSegments] = resource;
  if (extraSegments.length > 0 || !resourceName) notFound();

  const ResourcePage = Object.entries(TAX_RESOURCE_PAGES).find(
    ([name]) => name === resourceName,
  )?.[1];
  if (!ResourcePage) notFound();
  if (!id) return <ResourcePage />;

  const path = `${adminPaths.taxCountry(countryCode)}/${resourceName}`;
  redirect(`/${locale}${overlayPath(path, { mode: 'view', id })}`);
}

import { getTranslations } from 'next-intl/server';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { requireSession } from '@/lib/auth/session';
import { Card, CardContent } from '@workspace/ui/components/card';

/** Props for the shared platform dashboard content. */
export interface AdminDashboardContentProps {
  /** Current route locale. */
  locale: string;
  /** Country code for a country-scoped dashboard. */
  countryCode?: string;
}

/**
 * Renders platform sections allowed by the current permission set.
 *
 * @param props Locale and optional country scope.
 * @returns The permission-filtered platform dashboard.
 */
export async function AdminDashboardContent({ locale, countryCode }: AdminDashboardContentProps) {
  const t = await getTranslations('admin.dashboard');
  const session = await requireSession(locale);
  const sections = [
    {
      title: t('sections.users'),
      href: adminPaths.users,
      permissions: [PERMISSION.PLATFORM_MANAGE_USERS],
    },
    {
      title: t('sections.organizations'),
      href: adminPaths.organizations,
      permissions: [PERMISSION.PLATFORM_MANAGE_USERS, PERMISSION.PLATFORM_MANAGE_MARKETPLACE],
    },
    {
      title: t('sections.accessControl'),
      href: adminPaths.roles,
      permissions: [PERMISSION.PLATFORM_MANAGE_USERS],
    },
    {
      title: t('sections.reference'),
      href: adminPaths.referenceCountries,
      permissions: [PERMISSION.PLATFORM_MANAGE_REFERENCES],
    },
    {
      title: t('sections.compliance'),
      href: adminPaths.auditEvents,
      permissions: [PERMISSION.PLATFORM_READ_AUDIT],
    },
    {
      title: t('sections.integrations'),
      href: adminPaths.integrationProviders,
      permissions: [PERMISSION.PLATFORM_MANAGE_INTEGRATIONS],
    },
    {
      title: t('sections.appPlatform'),
      href: adminPaths.appListings,
      permissions: [PERMISSION.PLATFORM_REVIEW_APPS],
    },
    {
      title: t('sections.ledger'),
      href: adminPaths.accountPlans,
      permissions: [PERMISSION.PLATFORM_READ_AUDIT],
    },
    {
      title: t('sections.payments'),
      href: adminPaths.paymentProviders,
      permissions: [PERMISSION.PLATFORM_MANAGE_INTEGRATIONS],
    },
    {
      title: t('sections.tax'),
      href: countryCode ? adminPaths.taxRulesForCountry(countryCode) : adminPaths.taxRules,
      permissions: [PERMISSION.PLATFORM_VALIDATE_RULES],
    },
    {
      title: t('sections.support'),
      href: adminPaths.supportTickets,
      permissions: [PERMISSION.PLATFORM_HANDLE_SUPPORT],
    },
    {
      title: t('sections.notifications'),
      href: adminPaths.messageTemplates,
      permissions: [PERMISSION.PLATFORM_HANDLE_SUPPORT],
    },
  ].filter(({ permissions }) =>
    permissions.every((permission) => session.platformPermissions.has(permission)),
  );

  return (
    <PageContainer size="wide">
      <PageHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />
      <nav aria-label={t('sectionsLabel')} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sections.map(({ title, href }) => (
          <Link key={href} href={href} className="rounded-xl focus-visible:outline-none">
            <Card className="hover:border-primary/50 h-full transition-colors">
              <CardContent className="p-5">
                <h2 className="font-semibold">{title}</h2>
              </CardContent>
            </Card>
          </Link>
        ))}
      </nav>
    </PageContainer>
  );
}

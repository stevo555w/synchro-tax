'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { CheckIcon, Flag02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { ChevronsUpDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@workspace/ui/components/dropdown-menu';
import { Button } from '@workspace/ui/components/button';

import { CountryLogo } from '@/components/tables/factory/country-display';
import { SiteLogo } from '@/components/layout/site-logo';
import { useCountry, useEnabledCountries } from '@/features/reference/hooks';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { useIsMobile } from '@/hooks/use-media-query';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { toast } from '@workspace/ui/components/toast';

import { useSetTaxScope, useTaxScope } from '@/features/tax/scope/hooks';
import { getTaxScopeBasePath, getTaxScopePath } from '@/features/tax/scope/routes';
import {
  TaxScopeSwitchProgress,
  type TaxScopeSwitchStage,
} from '@/features/tax/scope/tax-scope-switch-progress';

interface TaxScopeSwitcherProps {
  /** Whether the sidebar is collapsed to its icon-only width. */
  collapsed: boolean;
}

/**
 * Renders the validator's fiscal identity in the sidebar.
 *
 * Fixed-country validators see their country identity and cannot change scope.
 * Supranational validators get a menu for switching between enabled countries
 * and the global view.
 *
 * @param props Sidebar presentation state.
 * @returns Country identity or a scope menu, depending on session permissions.
 */
export function TaxScopeSwitcher({ collapsed }: TaxScopeSwitcherProps): React.JSX.Element {
  const t = useTranslations('admin.tax.scope');
  const locale = useLocale();
  const isMobile = useIsMobile();
  const pathname = usePathname();
  const router = useRouter();
  const scope = useTaxScope();
  const canSelectCountry = scope.data?.canSelectCountry === true;
  const countries = useEnabledCountries({
    enabled: canSelectCountry,
    staleTime: 5 * 60 * 1000,
  });
  const setScope = useSetTaxScope();
  const [switchingScope, setSwitchingScope] = useState<{
    label: string;
    countryCode: string | null;
    countryLogoUrl?: string | null;
  } | null>(null);
  const [switchStage, setSwitchStage] = useState<TaxScopeSwitchStage>('preparing');
  const [isNavigationPending, startNavigation] = useTransition();
  const navigationOrigin = useRef<string | null>(null);
  const selectedCountry = countries.data?.find(
    (country) => country.code === scope.data?.countryCode,
  );
  const countryDetails = useCountry(scope.data?.countryCode ?? '', {
    enabled: Boolean(scope.data?.countryCode) && !selectedCountry,
    staleTime: 5 * 60 * 1000,
  });
  const currentCountry = selectedCountry ?? countryDetails.data;
  const currentCountryName = scope.data?.countryCode
    ? getLocalizedCountryName(
        scope.data.countryCode,
        locale,
        currentCountry
          ? locale.startsWith('fr')
            ? currentCountry.nameFr
            : currentCountry.nameEn
          : '',
      )
    : null;
  const busy = switchingScope !== null || setScope.isPending;
  const menuDisabled = busy;
  const currentScopeLabel =
    currentCountryName ?? (scope.data?.countryCode ? t('selector') : t('allCountries'));

  useEffect(() => {
    if (
      switchingScope !== null &&
      navigationOrigin.current !== null &&
      pathname !== navigationOrigin.current &&
      !isNavigationPending
    ) {
      navigationOrigin.current = null;
      setSwitchingScope(null);
    }
  }, [isNavigationPending, pathname, switchingScope]);

  const changeScope = async (countryCode: string | null): Promise<void> => {
    if (busy) return;

    const targetCountry = countries.data?.find((country) => country.code === countryCode);
    const targetName = countryCode
      ? getLocalizedCountryName(
          countryCode,
          locale,
          targetCountry
            ? locale.startsWith('fr')
              ? targetCountry.nameFr
              : targetCountry.nameEn
            : '',
        )
      : t('allCountries');
    navigationOrigin.current = pathname;
    setSwitchingScope({
      label: targetName,
      countryCode,
      countryLogoUrl: targetCountry?.logoUrl,
    });
    setSwitchStage('preparing');

    try {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
      setSwitchStage('session');
      const updatedScope = await setScope.mutateAsync({ countryCode });
      const targetPath = getTaxScopePath(pathname, updatedScope.countryCode);
      if (targetPath === pathname) {
        navigationOrigin.current = null;
        setSwitchingScope(null);
        return;
      }
      setSwitchStage('opening');
      startNavigation(() => router.replace(`${targetPath}${window.location.search}`));
    } catch (error) {
      navigationOrigin.current = null;
      setSwitchingScope(null);
      toast.add({
        type: 'error',
        description: getErrorMessage(toApiError(error)),
      });
    }
  };

  const errorNotice =
    scope.isError || countries.isError || setScope.isError ? (
      <div
        role="alert"
        className="border-border bg-popover text-destructive absolute left-1 top-full z-50 mt-1 flex w-max max-w-[min(90vw,24rem)] items-center gap-2 rounded-md border p-2 text-xs shadow-md"
      >
        <span>
          {countries.isError
            ? t('countriesError')
            : setScope.isError
              ? t('changeError')
              : t('loadError')}
        </span>
        {(countries.isError || scope.isError) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 shrink-0"
            onClick={() => void (countries.isError ? countries.refetch() : scope.refetch())}
          >
            {t('retry')}
          </Button>
        )}
      </div>
    ) : null;

  if (!scope.data) {
    return (
      <div className="relative flex h-full w-full items-center px-2 group-data-[collapsible=icon]:justify-center">
        <SiteLogo
          href={null}
          variant={collapsed ? 'mark-only' : 'default'}
          size="sm"
          logoSrc="/icons/logo.png"
          darkLogoSrc="/icons/logo-dark.png"
        />
        {errorNotice}
      </div>
    );
  }

  if (!canSelectCountry) {
    return (
      <div className="relative h-full min-w-0">
        <Link
          href={getTaxScopeBasePath(scope.data.countryCode)}
          aria-label={currentCountryName ?? t('selector')}
          className="flex h-full min-w-0 items-center gap-2 px-2 group-data-[collapsible=icon]:justify-center"
        >
          {scope.data.countryCode ? (
            <CountryLogo
              countryCode={scope.data.countryCode}
              logoUrl={currentCountry?.logoUrl}
              className="size-8 shrink-0"
            />
          ) : (
            <SiteLogo
              href={null}
              variant="mark-only"
              size="sm"
              logoSrc="/icons/logo.png"
              darkLogoSrc="/icons/logo-dark.png"
            />
          )}
          {!collapsed && currentCountryName && (
            <span className="grid min-w-0 leading-tight">
              <span className="text-sidebar-foreground truncate text-sm font-semibold">
                {currentCountryName}
              </span>
              <span className="text-muted-foreground truncate text-xs">
                {t('countrySidebarSubtitle')}
              </span>
            </span>
          )}
        </Link>
        {errorNotice}
      </div>
    );
  }

  const currentCountryIcon = scope.data.countryCode ? (
    <CountryLogo
      countryCode={scope.data.countryCode}
      logoUrl={currentCountry?.logoUrl}
      className="size-6 shrink-0"
    />
  ) : (
    <HugeiconsIcon
      icon={Flag02Icon}
      className="text-muted-foreground size-5 shrink-0"
      aria-hidden
    />
  );

  return (
    <>
      <div className="relative flex h-full w-full min-w-0 items-center gap-2 px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        {!collapsed &&
          (scope.data.countryCode ? (
            <CountryLogo
              countryCode={scope.data.countryCode}
              logoUrl={currentCountry?.logoUrl}
              className="size-11 shrink-0"
            />
          ) : (
            <SiteLogo
              href={null}
              variant="mark-only"
              size="md"
              logoSrc="/icons/logo.png"
              darkLogoSrc="/icons/logo-dark.png"
            />
          ))}
        <DropdownMenu>
          <DropdownMenuTrigger
            type="button"
            disabled={menuDisabled}
            aria-label={`${t('selector')}: ${currentScopeLabel}`}
            aria-busy={busy}
            title={currentScopeLabel}
            className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50 group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
          >
            {collapsed ? (
              currentCountryIcon
            ) : (
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="text-sidebar-foreground truncate text-sm font-semibold">
                  {currentScopeLabel}
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {t('countrySidebarSubtitle')}
                </span>
              </span>
            )}
            <ChevronsUpDown
              className="text-muted-foreground size-4 shrink-0 group-data-[collapsible=icon]:hidden"
              aria-hidden
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? 'bottom' : 'right'}
            align="start"
            sideOffset={6}
            className="w-[min(18rem,calc(100vw-2rem))] rounded-lg p-1.5"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-muted-foreground text-[11px] uppercase tracking-wider">
                {t('selector')}
              </DropdownMenuLabel>
              <DropdownMenuItem
                disabled={menuDisabled || scope.data.countryCode === null}
                onClick={() => void changeScope(null)}
                className="gap-2 p-2 text-sm"
              >
                <HugeiconsIcon icon={Flag02Icon} className="size-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{t('allCountries')}</span>
                {scope.data.countryCode === null && (
                  <HugeiconsIcon icon={CheckIcon} className="size-4 shrink-0" aria-hidden />
                )}
              </DropdownMenuItem>
              {(countries.data ?? []).map((country) => {
                const isSelected = country.code === scope.data?.countryCode;
                return (
                  <DropdownMenuItem
                    key={country.code}
                    disabled={menuDisabled || isSelected}
                    onClick={() => void changeScope(country.code)}
                    className="gap-2 p-2 text-sm"
                  >
                    <CountryLogo
                      countryCode={country.code}
                      logoUrl={country.logoUrl}
                      className="size-5 shrink-0"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {getLocalizedCountryName(
                        country.code,
                        locale,
                        locale.startsWith('fr') ? country.nameFr : country.nameEn,
                      )}
                    </span>
                    {isSelected && (
                      <HugeiconsIcon icon={CheckIcon} className="size-4 shrink-0" aria-hidden />
                    )}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {errorNotice}
      </div>
      {switchingScope && (
        <TaxScopeSwitchProgress
          stage={switchStage}
          countryCode={switchingScope.countryCode}
          countryName={switchingScope.label}
          countryLogoUrl={switchingScope.countryLogoUrl}
        />
      )}
    </>
  );
}

TaxScopeSwitcher.displayName = 'TaxScopeSwitcher';

'use client';

import type { ReactNode } from 'react';

import type { ThemeRequest } from '@workspace/contracts';

import { useOrganizationTheme } from '@/hooks/use-organization-theme';
import { useOrganizationThemePortal } from '@/hooks/use-organization-theme-portal';
import { cn } from '@workspace/ui/lib/utils';

interface OrganizationThemeScopeProps {
  children: ReactNode;
  className?: string;
  theme: ThemeRequest | null;
}

export function OrganizationThemeScope({
  children,
  className,
  theme,
}: OrganizationThemeScopeProps) {
  const organizationTheme = useOrganizationTheme(theme);
  useOrganizationThemePortal(organizationTheme);

  return (
    <div
      className={cn(className, organizationTheme.isCustom && 'organization-theme')}
      style={organizationTheme.isCustom ? organizationTheme.style : undefined}
    >
      {children}
    </div>
  );
}

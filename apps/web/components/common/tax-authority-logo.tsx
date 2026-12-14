'use client';

import type { ResolvedLogoProps } from './resolved-logo';
import { ResolvedLogo } from './resolved-logo';
import { cn } from '@workspace/ui/lib/utils';

type TaxAuthorityLogoProps = Omit<ResolvedLogoProps, 'fit'>;

/** Renders tax-authority artwork on a white surface in both color schemes. */
export function TaxAuthorityLogo({ className, ...props }: TaxAuthorityLogoProps) {
  return (
    <ResolvedLogo
      {...props}
      className={cn(className, 'border-border/60 rounded-sm border bg-white p-1')}
      fit="contain"
    />
  );
}

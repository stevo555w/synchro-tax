'use client';

import type { ReactNode } from 'react';

import { Button } from '@workspace/ui/components/button';
import { requestMarketplaceActivation } from '@/components/marketplace/marketplace-activation';

export function MarketplaceActivationButton({
  organizationId,
  children,
  variant = 'default',
  className,
}: {
  organizationId: string;
  children: ReactNode;
  variant?: 'default' | 'outline' | 'ghost';
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      onClick={() => requestMarketplaceActivation(organizationId)}
    >
      {children}
    </Button>
  );
}

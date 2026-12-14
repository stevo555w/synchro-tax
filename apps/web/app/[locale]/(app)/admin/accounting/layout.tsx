import { Suspense, type ReactNode } from 'react';

import { PlatformAccountingResourceOverlay } from '@/features/accounting/overlay/resource-overlays';
import { adminPaths } from '@/lib/constants/routes';

export default function AccountingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <PlatformAccountingResourceOverlay basePath={adminPaths.accounting} />
      </Suspense>
    </>
  );
}

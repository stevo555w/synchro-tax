import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ReactNode } from 'react';
import { Suspense } from 'react';

import { PageContainer } from '@/components/layout/page-container';
import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { referenceRegistry } from '@/features/reference/overlay/registry';
import { Link } from '@/i18n/navigation';

interface ScopedReferenceResourceLayoutProps {
  children: ReactNode;
  backHref: string;
  backLabel: string;
  basePath: string;
  parentIdAtBasePath?: string;
}

/** Navigation de retour et overlay conservant la portée du référentiel parent. */
export function ScopedReferenceResourceLayout({
  children,
  backHref,
  backLabel,
  basePath,
  parentIdAtBasePath,
}: ScopedReferenceResourceLayoutProps) {
  return (
    <>
      <PageContainer as="div" size="wide" paddingY="sm" className="pb-0">
        <div className="mb-3 flex items-center">
          <Link
            href={backHref}
            className="text-muted-foreground hover:text-foreground inline-flex h-9 items-center gap-2 rounded-md text-sm font-medium"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
            {backLabel}
          </Link>
        </div>
      </PageContainer>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={referenceRegistry}
          basePath={basePath}
          parentIdAtBasePath={parentIdAtBasePath}
        />
      </Suspense>
    </>
  );
}

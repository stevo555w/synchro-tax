'use client';

import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const ForeignResourceOverlayContent = lazy(() => import('./foreign-resource-overlay-content'));

/** Charge le registre transversal uniquement quand une cible étrangère est demandée. */
export function ForeignResourceOverlay() {
  const searchParams = useSearchParams();
  const isRequested = searchParams.has('ref');
  const [wasRequested, setWasRequested] = useState(isRequested);

  if (isRequested && !wasRequested) setWasRequested(true);

  if (!isRequested && !wasRequested) return null;

  return (
    <Suspense fallback={null}>
      <ForeignResourceOverlayContent />
    </Suspense>
  );
}

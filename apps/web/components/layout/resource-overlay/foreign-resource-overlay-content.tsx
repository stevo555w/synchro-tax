'use client';

import { ResourceOverlay } from './overlay';
import { foreignResourceRegistry } from '@/features/resource-overlay/registry';

/** Contenu à chargement différé de l'overlay transversal. */
export default function ForeignResourceOverlayContent() {
  return <ResourceOverlay registry={foreignResourceRegistry} basePath="/" resourceParam="ref" />;
}

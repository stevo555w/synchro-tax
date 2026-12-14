/**
 * @module layout/resource-overlay
 *
 * @description **Barrel export** du système d'overlay générique.
 *
 * Permet :
 *   - `import { ResourceOverlay } from '@/components/layout/resource-overlay';`
 *   - `import type { ResourceConfig } from '@/components/layout/resource-overlay';`
 */

export { ResourceOverlay } from './overlay';

export type {
  ResourceConfig,
  ResourceDetailsProps,
  ResourceFormProps,
  ResourceOverlayMode,
  ResourceOverlayParams,
  ResourceOverlayProps,
  ResourceRegistry,
} from './types';

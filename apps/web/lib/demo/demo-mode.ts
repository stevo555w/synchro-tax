import 'server-only';

import { env } from '@/lib/types/env';

/**
 * Données d'organisation réservées aux écrans de démonstration fonctionnels.
 * Elles ne créent ni session ni identité authentifiée.
 */
export const DEMO_ORGANIZATION_ID = '00000000-0000-4000-8000-000000000002';

/**
 * Active les données de démonstration des fonctionnalités, sans modifier
 * les flux d'authentification.
 */
export function isDemoDataEnabled(): boolean {
  if (env.DEMO_DATA_ENABLED === 'false') return false;
  if (env.DEMO_DATA_ENABLED === 'true') {
    return process.env.NODE_ENV !== 'production';
  }

  const hasBackendConfig = Boolean(
    process.env.NEXT_PUBLIC_API_URL?.trim() && process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(),
  );
  return !hasBackendConfig;
}

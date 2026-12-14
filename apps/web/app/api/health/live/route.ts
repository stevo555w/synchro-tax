/**
 * Rôle : sonde same-origin pour confirmer uniquement que le processus API
 * répond, sans exiger PostgreSQL, Redis ou les services auxiliaires. Un 500
 * applicatif ne suffit pas à conclure que le processus est indisponible.
 *
 * Dépend de :
 *   - `@/lib/api/server` pour appeler `/health/live` sans retry implicite ;
 *   - `@/lib/api/errors` pour relayer une référence d'incident si disponible.
 *
 * Utilisé par :
 *   - `lib/api/backend-availability.ts` — confirmer une panne de transport.
 */

import { NextResponse } from 'next/server';

import { getErrorCorrelationId } from '@/lib/api/errors';
import { isBackendUnavailableError } from '@/lib/api/backend-availability';
import { serverFetchRaw } from '@/lib/api/server';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;
const LIVE_TIMEOUT_MS = 2_500;

/**
 * Retourne 200 si le processus API répond, même si une dépendance ou une
 * route applicative échoue; seules une panne réseau, un timeout ou une
 * réponse de passerelle 502/503/504 confirment l'indisponibilité.
 */
export async function GET(): Promise<NextResponse> {
  try {
    const response = await serverFetchRaw('/health/live', {
      cache: 'no-store',
      signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
    });

    if (response.ok) {
      return NextResponse.json({ available: true }, { headers: NO_STORE_HEADERS });
    }

    if (![502, 503, 504].includes(response.status)) {
      return NextResponse.json({ available: true }, { headers: NO_STORE_HEADERS });
    }

    const correlationId = response.headers.get('x-correlation-id');
    return NextResponse.json(
      { available: false },
      {
        status: 503,
        headers: {
          ...NO_STORE_HEADERS,
          ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
        },
      },
    );
  } catch (error) {
    if (!isBackendUnavailableError(error)) {
      throw error;
    }

    const correlationId = getErrorCorrelationId(error);
    console.warn('Backend liveness check failed.', correlationId ?? 'no-correlation-id');
    return NextResponse.json(
      { available: false },
      {
        status: 503,
        headers: {
          ...NO_STORE_HEADERS,
          ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
        },
      },
    );
  }
}

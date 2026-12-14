import { NextRequest, NextResponse } from 'next/server';

import { getAuthenticatedHomePath } from '@/lib/auth/session';
import { getErrorCorrelationId, getRetryAfterMs, isRateLimited } from '@/lib/api/errors';
import { isBackendUnavailableError } from '@/lib/api/backend-availability';
import { routing } from '@/i18n/routing';
import { COOKIE } from '@/lib/constants/config';

export async function GET(request: NextRequest) {
  const requestedLocale = request.nextUrl.searchParams.get('locale');
  const locale = routing.locales.find((supported) => supported === requestedLocale);

  if (!locale) {
    return NextResponse.json({ error: 'invalid_locale' }, { status: 400 });
  }

  if (!request.cookies.has(COOKIE.sessionName)) {
    return NextResponse.json({ homePath: null }, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const homePath = await getAuthenticatedHomePath(locale);
    return NextResponse.json({ homePath }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!isBackendUnavailableError(error) && !isRateLimited(error)) {
      throw error;
    }

    console.error('Unable to verify auth session because the API is unavailable.', error);
    const rateLimited = isRateLimited(error);
    const retryAfterMs = getRetryAfterMs(error);
    return NextResponse.json(
      {
        error: rateLimited ? 'rate_limited' : 'backend_unavailable',
        correlationId: getErrorCorrelationId(error) ?? null,
      },
      {
        status: rateLimited ? 429 : 503,
        headers: {
          'Cache-Control': 'no-store',
          ...(retryAfterMs !== null
            ? { 'Retry-After': String(Math.ceil(retryAfterMs / 1_000)) }
            : {}),
        },
      },
    );
  }
}

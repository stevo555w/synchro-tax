import { NextResponse, type NextRequest } from 'next/server';
import type { OAuthIdentityResponseProvider } from '@workspace/contracts';

import { routing, type Locale } from '@/i18n/routing';
import { resolveDeviceId, setDeviceIdCookie } from '@/lib/api/bff';
import { serverFetchRaw } from '@/lib/api/server';
import { APP, COOKIE } from '@/lib/constants/config';

const PROVIDERS: readonly OAuthIdentityResponseProvider[] = ['google', 'facebook', 'apple'];

function isOAuthProvider(value: string): value is OAuthIdentityResponseProvider {
  return PROVIDERS.some((provider) => provider === value);
}

function isLocale(value: string | null): value is Locale {
  return routing.locales.some((locale) => locale === value);
}

function errorCode(value: unknown): string | undefined {
  if (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string'
  ) {
    return value.code;
  }
  return undefined;
}

function toOAuthError(code: string | undefined): string {
  if (code === 'oauth.disabled') return 'oauth_disabled';
  if (code === 'oauth.provider_unknown' || code === 'oauth.provider_disabled') {
    return 'provider_unknown';
  }
  if (code === 'auth.device_limit_reached') return 'device_limit_reached';
  return 'backend_error';
}

function errorRedirect(
  request: NextRequest,
  locale: Locale,
  provider: string,
  org: string | null,
  code: string,
  deviceId: string,
): NextResponse {
  const loginPath =
    org && /^[a-z0-9-]+$/i.test(org)
      ? `/${locale}/login/${encodeURIComponent(org)}`
      : `/${locale}/login`;
  const target = new URL(loginPath, request.url);
  target.searchParams.set('oauth_error', code);
  target.searchParams.set('oauth_provider', provider);

  const response = NextResponse.redirect(target);
  setDeviceIdCookie(response, COOKIE.deviceIdName, deviceId, APP.isProduction);
  return response;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
): Promise<NextResponse> {
  const { provider } = await context.params;
  const deviceId = resolveDeviceId(request.cookies.get(COOKIE.deviceIdName)?.value);
  const localeParam = request.nextUrl.searchParams.get('locale');
  const locale = isLocale(localeParam) ? localeParam : routing.defaultLocale;
  const org = request.nextUrl.searchParams.get('org');

  if (!isOAuthProvider(provider)) {
    return errorRedirect(request, locale, provider, org, 'provider_unknown', deviceId);
  }

  const query = new URLSearchParams({ locale });
  if (org) query.set('org', org);

  let backendResponse: Response;
  try {
    backendResponse = await serverFetchRaw(`/v1/auth/oauth/${provider}?${query.toString()}`, {
      headers: {
        Accept: 'application/json',
        'X-Device-Id': deviceId,
        'Accept-Language': request.headers.get('accept-language') ?? locale,
      },
    });
  } catch {
    return errorRedirect(request, locale, provider, org, 'backend_error', deviceId);
  }

  let data: unknown;
  try {
    data = await backendResponse.json();
  } catch {
    return errorRedirect(request, locale, provider, org, 'backend_error', deviceId);
  }

  if (!backendResponse.ok) {
    return errorRedirect(request, locale, provider, org, toOAuthError(errorCode(data)), deviceId);
  }

  const authorizationUrl =
    typeof data === 'object' &&
    data !== null &&
    'authorizationUrl' in data &&
    typeof data.authorizationUrl === 'string'
      ? data.authorizationUrl
      : null;

  if (!authorizationUrl) {
    return errorRedirect(request, locale, provider, org, 'backend_error', deviceId);
  }

  let target: URL;
  try {
    target = new URL(authorizationUrl);
  } catch {
    return errorRedirect(request, locale, provider, org, 'backend_error', deviceId);
  }

  if (target.protocol !== 'https:' || target.username || target.password) {
    return errorRedirect(request, locale, provider, org, 'backend_error', deviceId);
  }

  const response = NextResponse.redirect(target);
  setDeviceIdCookie(response, COOKIE.deviceIdName, deviceId, APP.isProduction);
  return response;
}

import { HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { ProblemDetailsFilter } from './problem-details.filter';

function makeFilter() {
  const translations: Record<string, string> = {
    'errors.auth.invalid_credentials.title': 'Invalid credentials',
    'errors.auth.invalid_credentials.detail': 'Check your sign-in details.',
    'errors.validation-failed.title': 'Invalid data',
    'errors.validation-failed.detail':
      'Check the invalid fields and try again.',
    'errors.validation.invalid_type.detail': 'The value has an invalid type.',
    'errors.validation.invalid-field.detail': 'Check the value you entered.',
    'errors.forbidden.title': 'Access denied',
    'errors.forbidden.detail':
      'You do not have permission to perform this action.',
  };
  const i18n = {
    getDefaultLocale: () => 'fr',
    getSupportedLocales: () => ['fr', 'en'],
    translateOrNull: (key: string, locale: string) =>
      locale === 'en' ? (translations[key] ?? null) : null,
  };
  const config = { get: () => 'production' };
  return new ProblemDetailsFilter(config as never, i18n as never);
}

function makeHost(request: Record<string, unknown>) {
  const response = {
    status: vi.fn().mockReturnThis(),
    type: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  };
  return { host, response };
}

describe('ProblemDetailsFilter localization', () => {
  it('uses the validated request correlation ID instead of a malformed header', () => {
    const filter = makeFilter();
    const malformedId = '01a1e3d8-0762-7735-952e-198bdcb38cdd4';
    const { host, response } = makeHost({
      headers: { 'x-correlation-id': malformedId },
      method: 'POST',
      originalUrl: '/v1/me/business-parties/join',
      url: '/v1/me/business-parties/join',
    });

    filter.catch(new HttpException('Conflict', 409), host as never);

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        ),
      }),
    );
    expect(response.json).not.toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: malformedId }),
    );
  });

  it('uses the requested page locale and keeps the stable error code', () => {
    const filter = makeFilter();
    const { host, response } = makeHost({
      headers: { 'accept-language': 'en' },
      context: { user: { locale: 'fr' } },
      method: 'POST',
      originalUrl: '/v1/auth/login',
      url: '/v1/auth/login',
    });

    filter.catch(
      new HttpException(
        {
          type: 'https://guc.cm/errors/auth-invalid-credentials',
          title: 'Identifiants incorrects',
          detail: 'Les identifiants saisis sont incorrects.',
          status: 401,
          code: 'auth.invalid_credentials',
        },
        401,
      ),
      host as never,
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'auth.invalid_credentials',
        title: 'Invalid credentials',
        detail: 'Check your sign-in details.',
      }),
    );
  });

  it('localizes field messages while preserving their technical codes and paths', () => {
    const filter = makeFilter();
    const { host, response } = makeHost({
      headers: { 'accept-language': 'en' },
      method: 'POST',
      originalUrl: '/v1/users',
      url: '/v1/users',
    });

    filter.catch(
      new HttpException(
        {
          type: 'https://guc.cm/errors/validation-failed',
          title: 'Requête invalide',
          detail: 'Le corps de la requête contient des champs invalides.',
          status: 400,
          errors: [
            { path: 'email', code: 'invalid_type', message: 'Invalid input' },
            {
              path: 'name',
              code: 'custom',
              message: 'Message métier français',
            },
          ],
        },
        400,
      ),
      host as never,
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Invalid data',
        detail: 'Check the invalid fields and try again.',
        errors: [
          {
            path: 'email',
            code: 'invalid_type',
            message: 'The value has an invalid type.',
          },
          {
            path: 'name',
            code: 'custom',
            message: 'Check the value you entered.',
          },
        ],
      }),
    );
  });

  it('uses the localized HTTP fallback for an untranslated business detail', () => {
    const filter = makeFilter();
    const { host, response } = makeHost({
      headers: { 'accept-language': 'en' },
      method: 'GET',
      originalUrl: '/v1/organizations',
      url: '/v1/organizations',
    });

    filter.catch(
      new HttpException(
        {
          type: 'https://guc.cm/errors/organization-custom',
          title: 'Erreur métier',
          detail: 'Détail métier uniquement disponible en français.',
          status: 403,
          code: 'organizations.untranslated_action',
        },
        403,
      ),
      host as never,
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'organizations.untranslated_action',
        title: 'Access denied',
        detail: 'You do not have permission to perform this action.',
      }),
    );
  });
});

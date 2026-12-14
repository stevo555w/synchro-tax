import { describe, expect, it, vi } from 'vitest';

import { AuthSmsService } from './auth-sms.service';

describe('AuthSmsService', () => {
  const makeService = () => {
    const gateway = {
      send: vi
        .fn()
        .mockResolvedValue({ status: 'sent', correlationId: 'test' }),
    };
    const i18n = {
      getSupportedLocales: () => ['fr', 'en', 'es', 'pt', 'ar'],
      getDefaultLocale: () => 'fr',
      translate: vi.fn(
        (
          key: string,
          locale: string,
          params: Record<string, string | number>,
        ) => `${locale}:${key}:${JSON.stringify(params)}`,
      ),
    };

    return {
      service: new AuthSmsService(gateway as never, i18n as never),
      gateway,
      i18n,
    };
  };

  it.each([
    ['signup_verification', undefined, 'verificationCode'],
    [
      'signup_verification',
      'https://example.test/verify',
      'verificationCodeWithLink',
    ],
    ['password_reset', undefined, 'passwordResetCode'],
    ['contact_change', undefined, 'contactChangeCode'],
    [
      'contact_change',
      'https://example.test/contact-change',
      'contactChangeCodeWithLink',
    ],
  ] as const)(
    'translates %s message with link=%s',
    async (purpose, verificationUrl, messageKey) => {
      const { service, gateway, i18n } = makeService();

      await service.sendCode({
        to: '+237655000000',
        locale: 'fr',
        purpose,
        code: '482913',
        expiresInMinutes: 10,
        verificationUrl,
      });

      expect(i18n.translate).toHaveBeenCalledWith(
        `emails.auth.sms.${messageKey}`,
        'fr',
        {
          appName: 'GUC',
          code: '482913',
          minutes: 10,
          url: verificationUrl ?? '',
        },
      );
      expect(gateway.send).toHaveBeenCalledWith({
        to: '+237655000000',
        message: expect.stringContaining(`emails.auth.sms.${messageKey}`),
        skipSubscriptionCheck: true,
      });
    },
  );

  it('falls back to French when the account locale has no template', async () => {
    const { service, gateway, i18n } = makeService();

    await service.sendCode({
      to: '+237655000000',
      locale: 'sg',
      purpose: 'signup_verification',
      code: '482913',
      expiresInMinutes: 10,
    });

    expect(i18n.translate).toHaveBeenCalledWith(
      'emails.auth.sms.verificationCode',
      'fr',
      expect.any(Object),
    );
    expect(gateway.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: '+237655000000' }),
    );
  });
});

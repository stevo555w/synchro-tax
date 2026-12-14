import { afterEach, describe, expect, it, vi } from 'vitest';

import { EmailGatewayService } from './email-gateway.service';

const AUTH_TEMPLATE_CODES = [
  'verify-code',
  'password-reset-code',
  'password-reset-success',
  'welcome',
  'oauth-provider-linked',
  'oauth-provider-unlinked',
  'login-new-device',
  'account-locked',
  'password-changed',
  'mfa-enabled',
  'mfa-disabled',
  'email-change-notify',
  'email-change-verify',
  'phone-change-notify',
  'phone-change-verify',
  'email-change-confirmed',
  'phone-change-confirmed',
] as const;

describe('EmailGatewayService auth templates', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(AUTH_TEMPLATE_CODES)(
    'loads auth/%s from the email templates directory',
    async (template) => {
      vi.stubEnv('EMAIL_TEMPLATES_DIR', '');
      const execute = vi.fn().mockResolvedValue({
        outcome: 'confirmed',
        attempts: [],
        correlationId: 'test-correlation',
      });
      const service = new EmailGatewayService({ execute } as never);

      const result = await service.send({
        to: 'test@example.cm',
        subject: 'Test',
        templateCode: `auth/${template}`,
      });

      expect(result.status).toBe('sent');
      expect(execute).toHaveBeenCalledOnce();
      expect(execute).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            to: { email: 'test@example.cm' },
            subject: 'Test',
            html: expect.any(String),
          }),
        }),
      );
    },
  );

  it('converts explicit sender and reply-to addresses to provider objects', async () => {
    vi.stubEnv('EMAIL_TEMPLATES_DIR', '');
    const execute = vi.fn().mockResolvedValue({
      outcome: 'confirmed',
      attempts: [],
      correlationId: 'test-correlation',
    });
    const service = new EmailGatewayService({ execute } as never);

    await service.send({
      to: 'test@example.cm',
      from: 'Support GUC <support@guc.cm>',
      replyTo: 'support@guc.cm',
      subject: 'Test',
      html: '<p>Test</p>',
    });

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          to: { email: 'test@example.cm' },
          from: { email: 'support@guc.cm', name: 'Support GUC' },
          replyTo: { email: 'support@guc.cm' },
        }),
      }),
    );
  });
});

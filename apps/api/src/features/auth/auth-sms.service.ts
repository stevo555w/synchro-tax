import { Injectable, Logger } from '@nestjs/common';

import { I18nService } from '../../common/i18n/i18n.service';
import { SmsGatewayService } from '../../integrations/sms-gateway/sms-gateway.service.js';

export type AuthSmsPurpose =
  'signup_verification' | 'password_reset' | 'contact_change';

/**
 * Les libellés SMS sont localisés dans `messages/{locale}.json`, sous
 * `emails.auth.sms`. Les fichiers SMS autonomes ne sont pas nécessaires :
 * le gateway reçoit le message déjà traduit et interpolé.
 */
const MESSAGE_KEYS: Record<AuthSmsPurpose, string> = {
  signup_verification: 'verificationCode',
  password_reset: 'passwordResetCode',
  contact_change: 'contactChangeCode',
};

@Injectable()
export class AuthSmsService {
  private readonly logger = new Logger(AuthSmsService.name);

  constructor(
    private readonly gateway: SmsGatewayService,
    private readonly i18n: I18nService,
  ) {}

  async sendCode(input: {
    to: string;
    locale: string;
    purpose: AuthSmsPurpose;
    code: string;
    expiresInMinutes: number;
    verificationUrl?: string;
  }): Promise<boolean> {
    const locale =
      this.i18n.getSupportedLocales().find((item) => item === input.locale) ??
      this.i18n.getDefaultLocale();
    const messageKey =
      input.verificationUrl && input.purpose === 'contact_change'
        ? 'contactChangeCodeWithLink'
        : input.verificationUrl && input.purpose === 'signup_verification'
          ? 'verificationCodeWithLink'
          : MESSAGE_KEYS[input.purpose];
    const message = this.i18n.translate(
      `emails.auth.sms.${messageKey}`,
      locale,
      {
        appName: 'GUC',
        code: input.code,
        minutes: input.expiresInMinutes,
        url: input.verificationUrl ?? '',
      },
    );
    const result = await this.gateway.send({
      to: input.to,
      message,
      skipSubscriptionCheck: true,
    });

    if (result.status !== 'sent') {
      this.logger.warn(
        `Auth SMS delivery failed (purpose=${input.purpose}, ` +
          `to=${maskPhone(input.to)}, status=${result.status}, ` +
          `code=${result.error?.code}, correlation=${result.correlationId})`,
      );
    }

    return result.status === 'sent';
  }
}

function maskPhone(phone: string): string {
  return phone.length < 7 ? '***' : `${phone.slice(0, 4)}***${phone.slice(-2)}`;
}

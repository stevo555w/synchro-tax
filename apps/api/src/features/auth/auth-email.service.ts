import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { I18nService } from '../../common/i18n/i18n.service';
import type { AppConfiguration } from '../../config/configuration';
import { EmailGatewayService } from '../../integrations/email-gateway/email-gateway.service.js';
import { describeUserAgent } from './user-agent.js';

const COMMON_TEXT_KEYS = [
  'footerTagline',
  'footerAutoNote',
  'footerRights',
  'aboutLabel',
  'contactLabel',
  'termsLabel',
  'privacyLabel',
  'legalLabel',
  'helpLabel',
  'supportNote',
  'detailsLabel',
  'dateLabel',
  'deviceLabel',
  'ipLabel',
  'locationLabel',
  'providerLabel',
  'unknownValue',
  'unknownDevice',
  'unknownBrowser',
  'unknownOs',
] as const;

const TEMPLATE_TEXT_KEYS = {
  'verify-code': [
    'subject',
    'preheader',
    'badgeVerify',
    'title',
    'greeting',
    'bodyLine1',
    'codeLabel',
    'expiresLabel',
    'maxAttemptsLabel',
    'orLabel',
    'linkCtaLabel',
    'linkFallbackText',
    'disclaimerTitle',
    'disclaimerBody',
  ],
  'password-reset-code': [
    'subject',
    'preheader',
    'title',
    'greeting',
    'bodyLine1',
    'codeLabel',
    'expiresLabel',
    'maxAttemptsLabel',
    'orLabel',
    'linkCtaLabel',
    'linkFallbackText',
    'disclaimerTitle',
    'disclaimerBody',
  ],
  'password-reset-success': [
    'subject',
    'preheader',
    'badgeSuccess',
    'title',
    'greeting',
    'bodyLine1',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  welcome: [
    'subject',
    'preheader',
    'badgeWelcome',
    'title',
    'bodyLine1',
    'step1',
    'step2',
    'step3',
    'step4',
    'ctaLabel',
    'supportNote',
  ],
  'oauth-provider-linked': [
    'subject',
    'preheader',
    'badgeLinked',
    'title',
    'greeting',
    'bodyLine1',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  'oauth-provider-unlinked': [
    'subject',
    'preheader',
    'badgeUnlinked',
    'title',
    'greeting',
    'bodyLine1',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  'login-new-device': [
    'subject',
    'preheader',
    'badgeNewDevice',
    'title',
    'greeting',
    'bodyLine1',
    'sessionsLabel',
    'activeSessions',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  'account-locked': [
    'subject',
    'preheader',
    'badgeLocked',
    'title',
    'greeting',
    'bodyLine1',
    'maxAttemptsLabel',
    'maxAttempts',
    'unlockTimeLabel',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  'password-changed': [
    'subject',
    'preheader',
    'badgeChanged',
    'title',
    'greeting',
    'bodyLine1',
    'sessionsRevokedLabel',
    'sessionsRevoked',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  'mfa-enabled': [
    'subject',
    'preheader',
    'badgeMfaEnabled',
    'title',
    'greeting',
    'bodyLine1',
    'methodLabel',
    'method',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  'mfa-disabled': [
    'subject',
    'preheader',
    'badgeMfaDisabled',
    'title',
    'greeting',
    'bodyLine1',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
    'supportNote',
  ],
  'email-change-notify': [
    'subject',
    'preheader',
    'badgeChangeNotice',
    'title',
    'greeting',
    'bodyLine1',
    'oldValueLabel',
    'newValueLabel',
    'expiresLabel',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
  ],
  'email-change-verify': [
    'subject',
    'preheader',
    'badgeVerify',
    'title',
    'greeting',
    'bodyLine1',
    'codeLabel',
    'expiresLabel',
    'maxAttemptsLabel',
    'orLabel',
    'linkCtaLabel',
    'linkFallbackText',
    'disclaimerTitle',
    'disclaimerBody',
  ],
  'phone-change-notify': [
    'subject',
    'preheader',
    'badgeChangeNotice',
    'title',
    'greeting',
    'bodyLine1',
    'oldValueLabel',
    'newValueLabel',
    'expiresLabel',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
  ],
  'phone-change-verify': [
    'subject',
    'preheader',
    'badgeVerify',
    'title',
    'greeting',
    'bodyLine1',
    'codeLabel',
    'expiresLabel',
    'maxAttemptsLabel',
    'orLabel',
    'linkCtaLabel',
    'linkFallbackText',
    'disclaimerTitle',
    'disclaimerBody',
  ],
  'email-change-confirmed': [
    'subject',
    'preheader',
    'badgeConfirmed',
    'title',
    'greeting',
    'bodyLine1',
    'detailsLabel',
    'dateLabel',
    'oldValueLabel',
    'newValueLabel',
    'sessionsRevokedLabel',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
  ],
  'phone-change-confirmed': [
    'subject',
    'preheader',
    'badgeConfirmed',
    'title',
    'greeting',
    'bodyLine1',
    'detailsLabel',
    'dateLabel',
    'oldValueLabel',
    'newValueLabel',
    'sessionsRevokedLabel',
    'disclaimerTitle',
    'disclaimerBody',
    'ctaLabel',
  ],
} as const;

export type AuthEmailTemplate = keyof typeof TEMPLATE_TEXT_KEYS;

export interface SendAuthEmailInput {
  template: AuthEmailTemplate;
  to: string;
  locale: string;
  data?: Record<string, unknown>;
  translationParams?: Record<string, string | number>;
}

@Injectable()
export class AuthEmailService {
  private readonly logger = new Logger(AuthEmailService.name);
  private readonly appUrl: string;
  private readonly logoUrl: string;

  constructor(
    private readonly emailGateway: EmailGatewayService,
    private readonly i18n: I18nService,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.appUrl = config
      .get('web.publicUrl', { infer: true })
      .replace(/\/+$/, '');
    this.logoUrl = `${this.appUrl}/icons/logo-dark.png`;
  }

  async send(input: SendAuthEmailInput): Promise<boolean> {
    const locale =
      this.i18n.getSupportedLocales().find((item) => item === input.locale) ??
      this.i18n.getDefaultLocale();
    const translationParams = input.translationParams ?? {};
    const common = Object.fromEntries(
      COMMON_TEXT_KEYS.map((key) => [
        key,
        this.i18n.translate(
          `emails.auth.common.${key}`,
          locale,
          translationParams,
        ),
      ]),
    );
    const templateTexts = Object.fromEntries(
      TEMPLATE_TEXT_KEYS[input.template].map((key) => [
        key,
        this.i18n.translate(
          `emails.auth.templates.${input.template}.${key}`,
          locale,
          translationParams,
        ),
      ]),
    );
    const data = input.data ?? {};
    const vars = {
      appName: 'GUC',
      appFullName: 'Guichet Unique du Contribuable',
      appUrl: this.appUrl,
      logoUrl: this.logoUrl,
      locale,
      direction: locale === 'ar' ? 'rtl' : 'ltr',
      year: new Date().getFullYear().toString(),
      aboutUrl: this.localizedUrl('/about', locale),
      helpUrl: this.localizedUrl('/help', locale),
      contactUrl: this.localizedUrl('/contact', locale),
      termsUrl: this.localizedUrl('/legal/terms', locale),
      privacyUrl: this.localizedUrl('/legal/privacy', locale),
      legalUrl: this.localizedUrl('/legal', locale),
      loginUrl: this.localizedUrl('/login', locale),
      preferencesUrl: this.localizedUrl('/me/preferences', locale),
      unsubscribeUrl: this.localizedUrl('/me/preferences', locale),
      connectionsUrl: this.localizedUrl('/me/security', locale),
      securityUrl: this.localizedUrl('/me/security', locale),
      passwordForgotUrl: this.localizedUrl('/password/forgot', locale),
      linkedinUrl: 'https://www.linkedin.com/company/guc-cameroun',
      twitterUrl: 'https://x.com/guc_cameroun',
      facebookUrl: 'https://www.facebook.com/guc.cameroun',
      ...common,
      ...data,
      ...templateTexts,
    };
    const subject = String(templateTexts.subject);
    const result = await this.emailGateway.send({
      to: input.to,
      subject,
      templateCode: `auth/${input.template}`,
      vars,
    });

    if (result.status !== 'sent') {
      this.logger.warn(
        `Auth email delivery failed (template=${input.template}, ` +
          `to=${maskEmail(input.to)}, status=${result.status}, ` +
          `code=${result.error?.code}, correlation=${result.correlationId})`,
      );
    }

    return result.status === 'sent';
  }

  async sendAppPartnerStatus(input: {
    to: string;
    locale: string;
    contactName: string;
    companyName: string;
    event: 'activated' | 'app_approved' | 'app_returned' | 'app_suspended';
    applicationName?: string;
  }): Promise<{ status: 'sent' | 'failed'; correlationId: string }> {
    const locale =
      this.i18n.getSupportedLocales().find((item) => item === input.locale) ??
      this.i18n.getDefaultLocale();
    const firstName = escapeEmailHtml(
      input.contactName.trim().split(/\s+/)[0] || input.contactName,
    );
    const companyName = escapeEmailHtml(input.companyName);
    const applicationName = escapeEmailHtml(input.applicationName ?? '');
    const copy: Record<
      string,
      Record<
        typeof input.event,
        { subject: string; badge: string; title: string; body: string }
      >
    > = {
      fr: {
        activated: {
          subject: 'Votre accès partenaire GUC est activé',
          badge: 'Accès activé',
          title: 'Bienvenue dans l’espace partenaire',
          body: `Le profil éditeur ${companyName} est actif. Vous pouvez accéder à vos applications et à leurs informations d’intégration.`,
        },
        app_approved: {
          subject: 'Votre application est publiée sur GUC',
          badge: 'Publication approuvée',
          title: 'Application publiée',
          body: `L’application ${applicationName} a été approuvée et publiée dans le catalogue GUC.`,
        },
        app_returned: {
          subject: 'Votre application nécessite des ajustements',
          badge: 'Revue terminée',
          title: 'Application renvoyée en brouillon',
          body: `L’application ${applicationName} a été renvoyée en brouillon. Vous pouvez la mettre à jour puis la soumettre à nouveau.`,
        },
        app_suspended: {
          subject: 'Votre application GUC a été suspendue',
          badge: 'Application suspendue',
          title: 'Publication suspendue',
          body: `La publication de l’application ${applicationName} a été suspendue. Contactez le support GUC pour obtenir des précisions.`,
        },
      },
      en: {
        activated: {
          subject: 'Your GUC partner access is active',
          badge: 'Access activated',
          title: 'Welcome to the partner workspace',
          body: `The ${companyName} publisher profile is active. You can access your applications and integration details.`,
        },
        app_approved: {
          subject: 'Your application is published on GUC',
          badge: 'Publication approved',
          title: 'Application published',
          body: `The application ${applicationName} has been approved and published in the GUC catalog.`,
        },
        app_returned: {
          subject: 'Your application needs changes',
          badge: 'Review completed',
          title: 'Application returned to draft',
          body: `The application ${applicationName} was returned to draft. Update it and submit it for review again.`,
        },
        app_suspended: {
          subject: 'Your GUC application was suspended',
          badge: 'Application suspended',
          title: 'Publication suspended',
          body: `Publication of the application ${applicationName} was suspended. Contact GUC support for more information.`,
        },
      },
      es: {
        activated: {
          subject: 'Tu acceso de socio de GUC está activo',
          badge: 'Acceso activado',
          title: 'Bienvenido al espacio de socios',
          body: `El perfil de editor ${companyName} está activo. Ya puedes acceder a tus aplicaciones y a sus datos de integración.`,
        },
        app_approved: {
          subject: 'Tu aplicación está publicada en GUC',
          badge: 'Publicación aprobada',
          title: 'Aplicación publicada',
          body: `La aplicación ${applicationName} fue aprobada y publicada en el catálogo de GUC.`,
        },
        app_returned: {
          subject: 'Tu aplicación necesita cambios',
          badge: 'Revisión completada',
          title: 'Aplicación devuelta a borrador',
          body: `La aplicación ${applicationName} volvió a borrador. Actualízala y envíala de nuevo a revisión.`,
        },
        app_suspended: {
          subject: 'Tu aplicación de GUC fue suspendida',
          badge: 'Aplicación suspendida',
          title: 'Publicación suspendida',
          body: `Se suspendió la publicación de la aplicación ${applicationName}. Contacta con el soporte de GUC para obtener más información.`,
        },
      },
      pt: {
        activated: {
          subject: 'Seu acesso de parceiro GUC está ativo',
          badge: 'Acesso ativado',
          title: 'Bem-vindo ao espaço do parceiro',
          body: `O perfil de editor ${companyName} está ativo. Você já pode acessar seus aplicativos e dados de integração.`,
        },
        app_approved: {
          subject: 'Seu aplicativo foi publicado na GUC',
          badge: 'Publicação aprovada',
          title: 'Aplicativo publicado',
          body: `O aplicativo ${applicationName} foi aprovado e publicado no catálogo GUC.`,
        },
        app_returned: {
          subject: 'Seu aplicativo precisa de ajustes',
          badge: 'Revisão concluída',
          title: 'Aplicativo devolvido para rascunho',
          body: `O aplicativo ${applicationName} voltou para rascunho. Atualize-o e envie novamente para revisão.`,
        },
        app_suspended: {
          subject: 'Seu aplicativo GUC foi suspenso',
          badge: 'Aplicativo suspenso',
          title: 'Publicação suspensa',
          body: `A publicação do aplicativo ${applicationName} foi suspensa. Entre em contato com o suporte GUC para obter mais informações.`,
        },
      },
      ar: {
        activated: {
          subject: 'تم تفعيل وصول الشريك إلى GUC',
          badge: 'تم تفعيل الوصول',
          title: 'مرحبًا بك في مساحة الشريك',
          body: `تم تفعيل ملف الناشر ${companyName}. يمكنك الآن الوصول إلى تطبيقاتك ومعلومات التكامل.`,
        },
        app_approved: {
          subject: 'تم نشر تطبيقك على GUC',
          badge: 'تمت الموافقة على النشر',
          title: 'تم نشر التطبيق',
          body: `تمت الموافقة على التطبيق ${applicationName} ونشره في كتالوج GUC.`,
        },
        app_returned: {
          subject: 'يحتاج تطبيقك إلى تعديلات',
          badge: 'اكتملت المراجعة',
          title: 'أُعيد التطبيق إلى المسودة',
          body: `أُعيد التطبيق ${applicationName} إلى المسودة. حدّثه ثم أرسله للمراجعة مرة أخرى.`,
        },
        app_suspended: {
          subject: 'تم تعليق تطبيقك على GUC',
          badge: 'تم تعليق التطبيق',
          title: 'تم تعليق النشر',
          body: `تم تعليق نشر التطبيق ${applicationName}. تواصل مع دعم GUC للحصول على مزيد من التفاصيل.`,
        },
      },
    };
    const labels: Record<
      string,
      { greeting: string; cta: string; footer: string }
    > = {
      fr: {
        greeting: `Bonjour ${firstName},`,
        cta: 'Accéder à GUC',
        footer:
          'Si vous avez besoin d’aide, contactez notre équipe de support.',
      },
      en: {
        greeting: `Hello ${firstName},`,
        cta: 'Open GUC',
        footer: 'Contact our support team if you need help.',
      },
      es: {
        greeting: `Hola ${firstName},`,
        cta: 'Acceder a GUC',
        footer: 'Si necesitas ayuda, contacta con nuestro equipo de soporte.',
      },
      pt: {
        greeting: `Olá ${firstName},`,
        cta: 'Acessar GUC',
        footer: 'Se precisar de ajuda, entre em contato com o suporte.',
      },
      ar: {
        greeting: `مرحبًا ${firstName}،`,
        cta: 'الدخول إلى GUC',
        footer: 'إذا كنت بحاجة إلى مساعدة، فتواصل مع فريق الدعم.',
      },
    };
    const message = copy[locale]?.[input.event] ?? copy.fr[input.event];
    const text = labels[locale] ?? labels.fr;
    const result = await this.emailGateway.send({
      to: input.to,
      subject: message.subject,
      templateCode: 'platform/app-partner-status',
      organizationId: null,
      vars: {
        appName: 'GUC',
        appFullName: 'Guichet Unique du Contribuable',
        appUrl: this.appUrl,
        logoUrl: this.logoUrl,
        locale,
        direction: locale === 'ar' ? 'rtl' : 'ltr',
        year: new Date().getFullYear().toString(),
        subject: message.subject,
        badge: message.badge,
        title: message.title,
        greeting: text.greeting,
        body: message.body,
        ctaLabel: text.cta,
        ctaUrl: this.localizedUrl('/login', locale),
        footer: text.footer,
      },
    });
    if (result.status !== 'sent') {
      this.logger.warn(
        `Partner status email failed (event=${input.event}, to=${maskEmail(input.to)}, status=${result.status}, code=${result.error?.code}, correlation=${result.correlationId})`,
      );
    }
    return {
      status: result.status === 'sent' ? 'sent' : 'failed',
      correlationId: result.correlationId,
    };
  }

  async sendNewDeviceNotification(input: {
    to: string;
    locale: string;
    fullName: string;
    ipAddress: string | null;
    userAgent: string | null;
    activeSessions: number;
  }): Promise<boolean> {
    const firstName = input.fullName.trim().split(/\s+/)[0] ?? input.fullName;
    const dateLocale =
      Intl.DateTimeFormat.supportedLocalesOf([input.locale])[0] ??
      this.i18n.getDefaultLocale();
    return this.send({
      template: 'login-new-device',
      to: input.to,
      locale: input.locale,
      translationParams: {
        firstName,
        count: input.activeSessions,
      },
      data: {
        occurredAt: new Date().toLocaleString(dateLocale, {
          timeZone: 'Africa/Douala',
          dateStyle: 'long',
          timeStyle: 'short',
        }),
        deviceName:
          describeUserAgent(input.userAgent) ??
          this.commonText('unknownDevice', input.locale),
        ipAddress:
          input.ipAddress ?? this.commonText('unknownValue', input.locale),
        location: this.commonText('unknownValue', input.locale),
      },
    });
  }

  commonText(key: string, locale: string): string {
    const supportedLocale =
      this.i18n.getSupportedLocales().find((item) => item === locale) ??
      this.i18n.getDefaultLocale();
    return this.i18n.translate(`emails.auth.common.${key}`, supportedLocale);
  }

  localizedUrl(path: string, locale: string): string {
    const supportedLocale =
      this.i18n.getSupportedLocales().find((item) => item === locale) ??
      this.i18n.getDefaultLocale();
    return `${this.appUrl}/${supportedLocale}${path.startsWith('/') ? path : `/${path}`}`;
  }
}

function maskEmail(email: string): string {
  const atIndex = email.indexOf('@');
  if (atIndex <= 1) return '***';
  return `${email.slice(0, 2)}***${email.slice(atIndex)}`;
}

function escapeEmailHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return value.replace(
    /[&<>"']/g,
    (character) => entities[character] ?? character,
  );
}

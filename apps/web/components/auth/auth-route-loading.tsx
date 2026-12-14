'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Spinner } from '@/components/common/loading';
import { routing } from '@/i18n/routing';
import { cn } from '@workspace/ui/lib/utils';

type AuthPage =
  | 'login'
  | 'sessionRecovery'
  | 'register'
  | 'verify'
  | 'mfa'
  | 'forgotPassword'
  | 'resetLink'
  | 'resetCode'
  | 'newPassword';

type AuthMessageKey =
  | 'login.eyebrow'
  | 'login.title'
  | 'login.description'
  | 'sessionRecovery.eyebrow'
  | 'sessionRecovery.title'
  | 'sessionRecovery.description'
  | 'register.eyebrow'
  | 'register.title'
  | 'register.description'
  | 'verify.eyebrow'
  | 'verify.title'
  | 'verify.description'
  | 'mfa.eyebrow'
  | 'mfa.title'
  | 'mfa.description'
  | 'forgotPassword.eyebrow'
  | 'forgotPassword.title'
  | 'forgotPassword.description'
  | 'passwordResetLink.eyebrow'
  | 'passwordResetLink.title'
  | 'passwordResetLink.description'
  | 'verifyResetCode.eyebrow'
  | 'verifyResetCode.title'
  | 'verifyResetCode.description'
  | 'resetPassword.eyebrow'
  | 'newPassword.metadata.title'
  | 'newPassword.metadata.description';

const AUTH_PAGE_COPY = {
  login: {
    eyebrow: 'login.eyebrow',
    title: 'login.title',
    description: 'login.description',
  },
  sessionRecovery: {
    eyebrow: 'sessionRecovery.eyebrow',
    title: 'sessionRecovery.title',
    description: 'sessionRecovery.description',
  },
  register: {
    eyebrow: 'register.eyebrow',
    title: 'register.title',
    description: 'register.description',
  },
  verify: {
    eyebrow: 'verify.eyebrow',
    title: 'verify.title',
    description: 'verify.description',
  },
  mfa: {
    eyebrow: 'mfa.eyebrow',
    title: 'mfa.title',
    description: 'mfa.description',
  },
  forgotPassword: {
    eyebrow: 'forgotPassword.eyebrow',
    title: 'forgotPassword.title',
    description: 'forgotPassword.description',
  },
  resetLink: {
    eyebrow: 'passwordResetLink.eyebrow',
    title: 'passwordResetLink.title',
    description: 'passwordResetLink.description',
  },
  resetCode: {
    eyebrow: 'verifyResetCode.eyebrow',
    title: 'verifyResetCode.title',
    description: 'verifyResetCode.description',
  },
  newPassword: {
    eyebrow: 'resetPassword.eyebrow',
    title: 'newPassword.metadata.title',
    description: 'newPassword.metadata.description',
  },
} as const satisfies Record<
  AuthPage,
  {
    eyebrow: AuthMessageKey;
    title: AuthMessageKey;
    description: AuthMessageKey;
  }
>;

function getAuthPage(pathname: string): AuthPage | null {
  const segments = pathname.split('/').filter(Boolean);
  const hasLocale = routing.locales.some((locale) => locale === segments[0]);
  const route = hasLocale ? segments.slice(1) : segments;

  if (route[0] === 'logout') return null;
  if (route[0] === 'session-recovery') return 'sessionRecovery';
  if (route[0] === 'register') return 'register';
  if (route[0] === 'verify') return 'verify';
  if (route[0] === 'mfa') return 'mfa';
  if (route[0] === 'password') {
    if (route[1] === 'forgot') return 'forgotPassword';
    if (route[1] === 'reset' && route[2] === 'link') return 'resetLink';
    if (route[1] === 'new') return 'newPassword';
    return 'resetCode';
  }

  return 'login';
}

export function AuthRouteLoading({ className }: { className?: string }) {
  const page = getAuthPage(usePathname());
  const t = useTranslations('auth');
  const tCommon = useTranslations('common.states');

  if (!page) {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        role="status"
        className={cn('bg-background flex min-h-full items-center justify-center', className)}
      >
        <Spinner size="xl" className="text-primary" ariaLabel={tCommon('loading')} />
      </div>
    );
  }

  const copy = AUTH_PAGE_COPY[page];

  return (
    <section
      aria-busy="true"
      aria-live="polite"
      className={cn(
        'bg-background text-foreground flex min-h-full flex-col items-center justify-center gap-5 px-6 py-12 text-center',
        className,
      )}
    >
      <Spinner size="xl" className="text-primary" ariaLabel={tCommon('loading')} />
      <div className="space-y-2">
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {t(copy.eyebrow)}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{t(copy.title)}</h1>
        <p className="text-muted-foreground max-w-sm text-sm">{t(copy.description)}</p>
      </div>
    </section>
  );
}

AuthRouteLoading.displayName = 'AuthRouteLoading';

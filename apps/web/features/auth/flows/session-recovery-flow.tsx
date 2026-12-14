'use client';

import { useLocale } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { authApi } from '@/features/auth/api/api';
import {
  broadcastSessionDead,
  broadcastSessionRefreshed,
  SESSION_REFRESH_LOCK_NAME,
} from '@/features/auth/hooks/auth/use-refresh';
import { LoadingState } from '@/components/layout/loading-state';
import { isApiError } from '@/lib/api/errors';
import { authPaths } from '@/lib/constants/routes';
import { routing, type Locale } from '@/i18n/routing';

const RECOVERY_COPY: Record<
  Locale,
  { title: string; detail: string; retry: string; login: string }
> = {
  fr: {
    title: 'Récupération de votre session',
    detail: 'Le service est temporairement indisponible. Nous réessayons automatiquement.',
    retry: 'Réessayer maintenant',
    login: 'Se reconnecter',
  },
  en: {
    title: 'Recovering your session',
    detail: 'The service is temporarily unavailable. We’ll retry automatically.',
    retry: 'Try again now',
    login: 'Sign in',
  },
  es: {
    title: 'Recuperando tu sesión',
    detail: 'El servicio no está disponible temporalmente. Volveremos a intentarlo.',
    retry: 'Intentar de nuevo',
    login: 'Iniciar sesión',
  },
  pt: {
    title: 'A recuperar a sua sessão',
    detail: 'O serviço está temporariamente indisponível. Tentaremos novamente.',
    retry: 'Tentar agora',
    login: 'Iniciar sessão',
  },
  ar: {
    title: 'جارٍ استعادة جلستك',
    detail: 'الخدمة غير متاحة مؤقتًا. سنحاول الاتصال مجددًا تلقائيًا.',
    retry: 'أعد المحاولة الآن',
    login: 'تسجيل الدخول',
  },
  sg: {
    title: 'Recovering your session',
    detail: 'The service is temporarily unavailable. We’ll retry automatically.',
    retry: 'Try again now',
    login: 'Sign in',
  },
};

export function SessionRecoveryFlow() {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const initialAttemptStarted = useRef(false);
  const [unavailable, setUnavailable] = useState(false);
  const copy = RECOVERY_COPY[locale] ?? RECOVERY_COPY[routing.defaultLocale];

  const attemptRecovery = useCallback(async () => {
    try {
      const locks = (typeof navigator !== 'undefined' ? navigator : null) as
        (Navigator & { locks?: LockManager }) | null;
      if (locks?.locks) {
        let refreshed = false;
        await locks.locks.request(
          SESSION_REFRESH_LOCK_NAME,
          { ifAvailable: true },
          async (lock) => {
            if (!lock) return;
            await authApi.refresh();
            refreshed = true;
          },
        );
        if (!refreshed) {
          await locks.locks.request(SESSION_REFRESH_LOCK_NAME, () => undefined);
        } else {
          broadcastSessionRefreshed();
        }
      } else {
        await authApi.refresh();
        broadcastSessionRefreshed();
      }
      router.replace('/');
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        broadcastSessionDead();
        router.replace(authPaths.login);
        return;
      }

      setUnavailable(true);
    }
  }, [router]);

  useEffect(() => {
    if (initialAttemptStarted.current) return;
    initialAttemptStarted.current = true;
    void attemptRecovery();
  }, [attemptRecovery]);

  useEffect(() => {
    if (!unavailable) return;
    const timer = setTimeout(() => void attemptRecovery(), 10_000);
    return () => clearTimeout(timer);
  }, [attemptRecovery, unavailable]);

  if (!unavailable) {
    return <LoadingState className="flex-1" />;
  }

  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <div role="status" aria-live="polite">
        <h1 className="text-foreground text-lg font-semibold">{copy.title}</h1>
        <p className="text-muted-foreground mt-2 max-w-md text-sm">{copy.detail}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          setUnavailable(false);
          void attemptRecovery();
        }}
        className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-4 py-2 text-sm font-medium"
      >
        {copy.retry}
      </button>
      <Link href={authPaths.login} className="text-muted-foreground hover:text-foreground text-sm">
        {copy.login}
      </Link>
    </main>
  );
}

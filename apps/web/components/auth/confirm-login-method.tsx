// apps/web/features/auth/components/confirm-login-method.tsx
'use client';
import { useEffect, useRef } from 'react';
import { confirmPendingLoginMethod } from '@/lib/auth/last-login-method';

export function ConfirmLoginMethod({ sessionKey }: { sessionKey: string | null }) {
  const fired = useRef(false);
  useEffect(() => {
    if (sessionKey && !fired.current) {
      fired.current = true;
      confirmPendingLoginMethod();
    }
  }, [sessionKey]);
  return null;
}

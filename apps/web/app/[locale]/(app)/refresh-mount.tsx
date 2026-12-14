'use client';

import { useEffect } from 'react';

import { useRefresh } from '@/features/auth/hooks/auth/use-refresh';
import { useAuth } from '@/providers/auth-provider';

export function RefreshMount() {
  const { session } = useAuth();
  const { scheduleRefresh } = useRefresh();

  useEffect(() => {
    if (session?.expiresAt) scheduleRefresh(session.expiresAt);
  }, [session?.expiresAt, scheduleRefresh]);

  return null;
}

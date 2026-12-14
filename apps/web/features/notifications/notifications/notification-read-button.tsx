'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { notificationsApi } from './api';

export function NotificationReadButton({ id }: { id: string }) {
  const [read, setRead] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  async function markRead() {
    setPending(true);
    setError('');
    try {
      await notificationsApi.markRead(id);
      setRead(true);
      router.refresh();
    } catch {
      setError('La notification n’a pas pu être marquée comme lue. Réessayez.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      {read ? (
        <p role="status" className="text-muted-foreground text-sm">
          Notification marquée comme lue.
        </p>
      ) : (
        <button
          type="button"
          className="hover:bg-muted rounded-md border px-4 py-2 text-sm disabled:opacity-50"
          onClick={() => void markRead()}
          disabled={pending}
        >
          {pending ? 'Enregistrement…' : 'Marquer comme lue'}
        </button>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { Link } from '@/i18n/navigation';
import { notificationsApi, type NotificationRecord } from './api';

export function NotificationsList({
  initialItems,
  locale,
  unreadOnly = false,
}: {
  initialItems: NotificationRecord[];
  locale: string;
  unreadOnly?: boolean;
}) {
  const [items, setItems] = useState(initialItems);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [isPending, startTransition] = useTransition();
  async function markRead(id: string) {
    setPendingId(id);
    setError('');
    try {
      const updated = await notificationsApi.markRead(id);
      startTransition(() =>
        setItems((current) =>
          unreadOnly
            ? current.filter((item) => item.id !== id)
            : current.map((item) => (item.id === id ? updated : item)),
        ),
      );
    } catch {
      setError('La notification n’a pas pu être marquée comme lue. Réessayez.');
    } finally {
      setPendingId(null);
    }
  }
  if (!items.length)
    return (
      <div className="rounded-xl border border-dashed p-8 text-center">
        Aucune notification à afficher.
      </div>
    );
  return (
    <section className="space-y-3" aria-label="Notifications">
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {items.map((item) => (
        <article key={item.id} className="bg-card rounded-xl border p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-medium">
                <Link className="hover:underline" href={`/me/notifications/${item.id}`}>
                  {item.type.replaceAll('.', ' · ')}
                </Link>
              </h2>
              <p className="text-muted-foreground mt-1 text-sm">
                {Object.entries(item.params)
                  .map(([key, value]) => `${key}: ${String(value ?? '')}`)
                  .join(' · ')}
              </p>
            </div>
            {item.read_at ? (
              <span className="text-muted-foreground text-xs">Lue</span>
            ) : (
              <button
                className="rounded-md border px-3 py-2 text-sm"
                disabled={isPending || pendingId === item.id}
                onClick={() => void markRead(item.id)}
              >
                {pendingId === item.id ? 'Enregistrement…' : 'Marquer comme lue'}
              </button>
            )}
          </div>
          <p className="text-muted-foreground mt-3 text-xs">
            {new Date(item.created_at).toLocaleString(locale)}
          </p>
        </article>
      ))}
    </section>
  );
}

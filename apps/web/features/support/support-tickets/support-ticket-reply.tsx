'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supportTicketsApi } from './api';

export function SupportTicketReply({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await supportTicketsApi.reply(ticketId, body, isInternal);
      setBody('');
      router.refresh();
    } catch {
      setError('La réponse n’a pas pu être envoyée. Réessayez.');
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      className="bg-card space-y-3 rounded-xl border p-5"
      onSubmit={(event) => void submit(event)}
    >
      <h2 className="font-semibold">Répondre au ticket</h2>
      <textarea
        className="bg-background min-h-32 w-full rounded-md border p-3"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        minLength={1}
        maxLength={5000}
        required
        aria-label="Votre réponse"
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isInternal}
          onChange={(event) => setIsInternal(event.target.checked)}
        />
        Note interne (visible uniquement aux agents)
      </label>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <button
        className="bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm"
        disabled={pending || !body.trim()}
      >
        {pending ? 'Envoi…' : 'Envoyer'}
      </button>
    </form>
  );
}

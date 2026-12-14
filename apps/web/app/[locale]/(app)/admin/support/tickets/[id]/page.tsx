import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import type { Locale } from '@/i18n/routing';
import type { SupportTicketDetail } from '@/features/support/support-tickets/api';
import { SupportTicketReply } from '@/features/support/support-tickets/support-ticket-reply';

export default async function SupportTicketPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  await requireSession(locale);
  let ticket: SupportTicketDetail;
  try {
    ticket = await serverHttp.get<SupportTicketDetail>(`/v1/platform/support/tickets/${id}`, {
      locale: locale as Locale,
    });
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  return (
    <PageContainer size="default">
      <Link
        href={`/${locale}/admin/support/tickets`}
        className="text-primary text-sm hover:underline"
      >
        ← Retour à la file support
      </Link>
      <PageHeader
        eyebrow={ticket.ticket_number}
        title={ticket.subject}
        description={`${ticket.requester_label} · ${ticket.contact_masked ?? 'Contact masqué'} · ${ticket.status}`}
      />
      <section className="space-y-3" aria-label="Messages du ticket">
        {ticket.messages.map((message) => (
          <article key={message.id} className="bg-card rounded-xl border p-5">
            <div className="text-muted-foreground mb-2 flex justify-between gap-3 text-xs">
              <span>{message.is_internal ? 'Note interne' : 'Message'}</span>
              <time>{new Date(message.created_at).toLocaleString(locale)}</time>
            </div>
            <p className="whitespace-pre-wrap">{message.body}</p>
          </article>
        ))}
      </section>
      <SupportTicketReply ticketId={id} />
    </PageContainer>
  );
}

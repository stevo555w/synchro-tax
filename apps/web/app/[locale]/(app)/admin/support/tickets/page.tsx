import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';
import type { SupportTicket } from '@/features/support/support-tickets/api';

export default async function SupportTicketsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireSession(locale);
  const tickets = await serverHttp.get<SupportTicket[]>('/v1/platform/support/tickets', {
    locale: locale as Locale,
    query: { limit: 100 },
  });
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Administration"
        title="Support"
        description="File des demandes d’assistance."
      />
      {tickets.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
          Aucun ticket.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Ticket</th>
                <th className="p-3">Demandeur</th>
                <th className="p-3">Sujet</th>
                <th className="p-3">Statut</th>
                <th className="p-3">Priorité</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr className="border-t" key={ticket.id}>
                  <td className="p-3">
                    <Link
                      className="text-primary font-medium hover:underline"
                      href={`/${locale}/admin/support/tickets/${ticket.id}`}
                    >
                      {ticket.ticket_number}
                    </Link>
                  </td>
                  <td className="p-3">
                    {ticket.requester_label}
                    <span className="text-muted-foreground block text-xs">
                      {ticket.contact_masked ?? ''}
                    </span>
                  </td>
                  <td className="p-3">{ticket.subject}</td>
                  <td className="p-3">{ticket.status}</td>
                  <td className="p-3">{ticket.priority}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}

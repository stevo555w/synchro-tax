import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';

export type TreasuryField = { label: string; value: string; href?: string };
export type TreasuryListRecord = {
  id: string;
  title: string;
  description: string;
  status?: string;
  href: string;
};

function TreasuryWorkflowNotice({ children }: { children: string }) {
  return (
    <p className="text-muted-foreground rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
      {children}
    </p>
  );
}

export function TreasuryRecordList({
  title,
  description,
  records,
  notice,
}: {
  title: string;
  description: string;
  records: TreasuryListRecord[];
  notice?: string;
}) {
  return (
    <PageContainer size="wide">
      <PageHeader eyebrow="Trésorerie" title={title} description={description} />
      {notice && <TreasuryWorkflowNotice>{notice}</TreasuryWorkflowNotice>}
      {records.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
          Aucune donnée disponible pour cette organisation.
        </p>
      ) : (
        <div className="space-y-3">
          {records.map((record) => (
            <Link
              key={record.id}
              href={record.href}
              className="bg-card hover:border-primary/50 flex flex-wrap items-center gap-4 rounded-xl border p-5 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-medium">{record.title}</h2>
                <p className="text-muted-foreground mt-1 text-sm">{record.description}</p>
              </div>
              {record.status && (
                <span className="bg-muted rounded-full px-2.5 py-1 text-xs">{record.status}</span>
              )}
            </Link>
          ))}
        </div>
      )}
    </PageContainer>
  );
}

export function TreasuryRecordDetails({
  title,
  description,
  backHref,
  fields,
  notice,
}: {
  title: string;
  description: string;
  backHref: string;
  fields: TreasuryField[];
  notice?: string;
}) {
  return (
    <PageContainer size="narrow">
      <Link
        href={backHref}
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex text-sm"
      >
        ← Retour
      </Link>
      <PageHeader eyebrow="Trésorerie" title={title} description={description} />
      {notice && <TreasuryWorkflowNotice>{notice}</TreasuryWorkflowNotice>}
      <dl className="bg-card grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.label}>
            <dt className="text-muted-foreground text-xs">{field.label}</dt>
            <dd className="mt-1 break-words text-sm font-medium">
              {field.href ? (
                <Link className="text-primary hover:underline" href={field.href}>
                  {field.value}
                </Link>
              ) : (
                field.value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </PageContainer>
  );
}

export function TreasuryUnavailablePage({
  title,
  description,
  notice,
  backHref,
  backLabel,
}: {
  title: string;
  description: string;
  notice: string;
  backHref: string;
  backLabel: string;
}) {
  return (
    <PageContainer size="narrow">
      <PageHeader eyebrow="Trésorerie" title={title} description={description} />
      <TreasuryWorkflowNotice>{notice}</TreasuryWorkflowNotice>
      <Link
        className="hover:bg-muted mt-5 inline-flex rounded-md border px-4 py-2 text-sm"
        href={backHref}
      >
        {backLabel}
      </Link>
    </PageContainer>
  );
}

export function formatTreasuryDate(value: string | null | undefined, locale = 'fr') {
  return value ? new Date(value).toLocaleString(locale) : '—';
}

export function formatTreasuryAmount(value: string | number, currency: string, locale = 'fr') {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Number(value));
}

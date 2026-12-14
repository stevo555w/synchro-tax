import Link from 'next/link';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export interface ReadOnlyRecord {
  id: string;
  created_at?: string;
  updated_at?: string;
  row_version?: number;
  [key: string]: unknown;
}

const DISPLAY_FIELDS = [
  'code',
  'label',
  'name',
  'description',
  'kind',
  'status',
  'is_enabled',
  'is_sandbox',
  'rule_set_id',
  'obligation_type_id',
  'applicability',
  'formula',
  'due_date_rule',
  'source_reference',
  'channel',
  'locale',
  'version',
  'subject',
  'body',
  'is_active',
] as const;

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function ReadOnlyRecordList({
  title,
  description,
  rows,
  detailBasePath,
}: {
  title: string;
  description: string;
  rows: ReadOnlyRecord[];
  detailBasePath: string;
}) {
  return (
    <PageContainer as="main" size="wide">
      <PageHeader eyebrow="Administration" title={title} description={description} />
      {rows.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
          Aucun élément trouvé.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Identifiant</th>
                <th className="p-3">Nom / code</th>
                <th className="p-3">Créé le</th>
                <th className="p-3">Version</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr className="border-t" key={row.id}>
                  <td className="p-3">
                    <Link
                      className="text-primary font-medium hover:underline"
                      href={`${detailBasePath}/${encodeURIComponent(row.id)}`}
                    >
                      {row.id}
                    </Link>
                  </td>
                  <td className="p-3">{displayValue(row.name ?? row.label ?? row.code)}</td>
                  <td className="p-3">{row.created_at ?? '—'}</td>
                  <td className="p-3">{row.row_version ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}

export function ReadOnlyRecordDetail({
  title,
  record,
  listPath,
}: {
  title: string;
  record: ReadOnlyRecord;
  listPath: string;
}) {
  return (
    <PageContainer as="main" size="wide">
      <PageHeader eyebrow="Administration" title={title} description={record.id} />
      <Link href={listPath} className="text-primary text-sm hover:underline">
        Retour à la liste
      </Link>
      <dl className="mt-6 grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        {DISPLAY_FIELDS.filter((field) => record[field] !== undefined).map((field) => (
          <div key={field}>
            <dt className="text-muted-foreground text-sm capitalize">
              {field.replaceAll('_', ' ')}
            </dt>
            <dd className="break-words">{displayValue(record[field])}</dd>
          </div>
        ))}
        <div>
          <dt className="text-muted-foreground text-sm">Identifiant</dt>
          <dd className="break-all">{record.id}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Version</dt>
          <dd>{record.row_version ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Créé le</dt>
          <dd>{record.created_at ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Mis à jour le</dt>
          <dd>{record.updated_at ?? '—'}</dd>
        </div>
      </dl>
      <p className="text-muted-foreground mt-4 text-sm">
        Consultation seule : l’API ne fournit pas d’opération de création ou de modification pour
        cette ressource.
      </p>
    </PageContainer>
  );
}

export function ReadOnlyWriteUnavailable({ title, listPath }: { title: string; listPath: string }) {
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow="Administration"
        title={title}
        description="Cette opération n’est pas disponible."
      />
      <p className="text-muted-foreground max-w-2xl rounded-xl border border-dashed p-6 text-sm">
        L’API ne propose pas de route de création ou de modification pour cette ressource. Cette
        page reste en consultation seule.
      </p>
      <Link className="text-primary mt-5 inline-flex text-sm hover:underline" href={listPath}>
        Retour à la liste
      </Link>
    </PageContainer>
  );
}

export function AdminRouteUnavailable({
  title,
  backPath,
  eyebrow = 'Administration',
  message = 'Le contrôleur de modèles de notification existe dans le code source, mais il n’est pas enregistré dans le module Notifications. L’API ne fournit donc pas de route active à appeler depuis cette page.',
}: {
  title: string;
  backPath: string;
  eyebrow?: string;
  message?: string;
}) {
  return (
    <PageContainer as="main" size="wide">
      <PageHeader eyebrow={eyebrow} title={title} description="Route indisponible." />
      <p className="text-muted-foreground max-w-2xl rounded-xl border border-dashed p-6 text-sm">
        {message}
      </p>
      <Link className="text-primary mt-5 inline-flex text-sm hover:underline" href={backPath}>
        Retour
      </Link>
    </PageContainer>
  );
}

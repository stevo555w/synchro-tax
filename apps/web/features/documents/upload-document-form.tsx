'use client';

import * as React from 'react';
import { Button } from '@workspace/ui/components/button';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { getErrorMessage } from '@/lib/api/errors';
import { Link, useRouter } from '@/i18n/navigation';
import { documentsApi } from './documents/api';

const kinds = [
  ['receipt', 'Reçu'],
  ['invoice_pdf', 'Facture'],
  ['supporting_document', 'Justificatif'],
  ['identity_document', 'Document d’identité'],
  ['payment_receipt', 'Preuve de paiement'],
  ['declaration_proof', 'Preuve de déclaration'],
  ['other', 'Autre'],
] as const;

const acceptedTypes = [
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.txt',
  '.csv',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
].join(',');

export function UploadDocumentForm({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [file, setFile] = React.useState<File | null>(null);
  const [kind, setKind] = React.useState<(typeof kinds)[number][0]>('other');
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError('Choisissez un fichier à envoyer.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Le fichier ne peut pas dépasser 10 Mo.');
      return;
    }

    setPending(true);
    setError(null);
    try {
      const document = await documentsApi.upload(organizationId, file, kind);
      router.push(`/o/${organizationId}/documents/documents/${document.id}`);
    } catch (cause) {
      setError(getErrorMessage(cause));
      setPending(false);
    }
  }

  return (
    <PageContainer as="main" size="narrow">
      <PageHeader
        title="Ajouter un document"
        description="Le fichier reste privé et ne pourra être téléchargé qu’après validation de son analyse antivirus (10 Mo maximum)."
      />
      <form onSubmit={submit} className="bg-card grid gap-5 rounded-xl border p-5">
        <label className="grid gap-2 text-sm font-medium">
          Fichier
          <input
            className="bg-background rounded-md border p-3 text-sm"
            type="file"
            accept={acceptedTypes}
            required
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <span className="text-muted-foreground text-xs font-normal">
            PDF, images, texte/CSV ou fichiers Office.
          </span>
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Catégorie
          <select
            className="bg-background rounded-md border px-3 py-2.5 text-sm font-normal"
            value={kind}
            onChange={(event) => setKind(event.target.value as (typeof kinds)[number][0])}
          >
            {kinds.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p
            role="alert"
            className="border-destructive/30 bg-destructive/5 text-destructive rounded-md border p-3 text-sm"
          >
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending || !file}>
            {pending ? 'Envoi en cours…' : 'Envoyer le document'}
          </Button>
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/documents/documents`}
          >
            Annuler
          </Link>
        </div>
      </form>
    </PageContainer>
  );
}

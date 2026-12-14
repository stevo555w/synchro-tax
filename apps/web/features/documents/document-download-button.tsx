'use client';

import * as React from 'react';
import { Download } from 'lucide-react';
import { Button } from '@workspace/ui/components/button';
import { getErrorMessage } from '@/lib/api/errors';
import { documentsApi } from './documents/api';

export function DocumentDownloadButton({
  organizationId,
  documentId,
  filename,
}: {
  organizationId: string;
  documentId: string;
  filename: string;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    try {
      const blob = await documentsApi.download(organizationId, documentId);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button type="button" onClick={download} disabled={pending}>
        <Download className="mr-2 size-4" />
        {pending ? 'Téléchargement…' : 'Télécharger'}
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

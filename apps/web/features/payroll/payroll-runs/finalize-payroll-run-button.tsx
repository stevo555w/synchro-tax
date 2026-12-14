'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { payrollRunsApi } from './api';

export function FinalizePayrollRunButton({
  organizationId,
  runId,
}: {
  organizationId: string;
  runId: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function finalize() {
    setPending(true);
    setError('');
    try {
      await payrollRunsApi.finalize(organizationId, runId);
      router.refresh();
    } catch {
      setError('Le lot n’a pas pu être finalisé. Vérifiez les lignes de paie et vos droits.');
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
        onClick={() => void finalize()}
        disabled={pending}
      >
        {pending ? 'Finalisation…' : 'Finaliser ce lot'}
      </button>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

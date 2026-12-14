import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { getDeclarationReviewFlag } from '@/features/declarations/declaration-cases/api';
import type { DeclarationReviewFlag } from '@/features/declarations/types';
import { isNotFound } from '@/lib/api/errors';
import { requireOrganization } from '@/lib/auth/session';
import { hasPermission } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { resolveDeclarationFlag } from '../../declaration-cases/[id]/actions';

export default async function DeclarationReviewFlagDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  const { session } = await requireOrganization(organizationId, locale);
  const canResolve = hasPermission(
    new Set(session.organizationPermissions[organizationId] ?? []),
    PERMISSION.DECLARATIONS_PREPARE,
  );
  let flag: DeclarationReviewFlag;
  try {
    flag = await getDeclarationReviewFlag(organizationId, id);
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  const resolve = resolveDeclarationFlag.bind(
    null,
    locale,
    organizationId,
    flag.declaration_case_id,
    flag.id,
  );

  return (
    <PageContainer as="main" size="narrow">
      <PageHeader
        title="Alerte de revue"
        description={`Détectée le ${new Date(flag.detected_at).toLocaleString()}`}
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/declarations/declaration-cases/${flag.declaration_case_id}`}
          >
            Ouvrir le dossier
          </Link>
        }
      />
      <section className="bg-card grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <Field
          label="Motif"
          value={
            flag.reason === 'entry_corrected'
              ? 'Écriture comptable corrigée'
              : 'Écriture comptable annulée'
          }
        />
        <Field label="Écriture concernée" value={flag.accounting_entry_id} />
        <Field label="Statut" value={flag.resolved_at ? 'Résolue' : 'Ouverte'} />
        <Field
          label="Résolue le"
          value={
            flag.resolved_at ? new Date(flag.resolved_at).toLocaleString() : 'Pas encore résolue'
          }
        />
        <Field
          label="Dossier rectificatif lié"
          value={flag.resolved_by_declaration_id ?? 'Aucun'}
        />
        <div className="sm:col-span-2">
          <Field label="Note de résolution" value={flag.note ?? 'Aucune note'} />
        </div>
      </section>
      {!flag.resolved_at && canResolve && (
        <form action={resolve} className="mt-5 grid gap-3 rounded-xl border p-5">
          <label className="grid gap-2 text-sm font-medium">
            Note de résolution
            <textarea
              className="bg-background min-h-24 rounded-md border p-3 font-normal"
              name="note"
              minLength={1}
              maxLength={2000}
              required
            />
          </label>
          <button
            className="bg-primary text-primary-foreground w-fit rounded-md px-4 py-2 text-sm"
            type="submit"
          >
            Résoudre l’alerte
          </button>
        </form>
      )}
    </PageContainer>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 break-all text-sm font-medium">{value}</p>
    </div>
  );
}

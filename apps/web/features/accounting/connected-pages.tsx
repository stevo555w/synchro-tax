'use client';

import * as React from 'react';
import type {
  CreateAccountingCategoryRequest,
  CreateAccountingEntryRequest,
  CreateAccountingPeriodRequest,
  CreateBusinessPartyRequest,
  CorrectAccountingEntryRequest,
  UpdateAccountingCategoryRequest,
  UpdateBusinessPartyRequest,
} from '@workspace/contracts';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { RouteLoadingState } from '@/components/layout/route-loading-state';
import { StatusBadge } from '@/components/common/status-badge';
import { PERMISSION } from '@/lib/constants/permissions';
import { hasPermission } from '@/lib/auth/permissions';
import { useAuth } from '@/providers/auth-provider';
import {
  useAccountingCategories,
  useAccountingCategory,
  useAccountingEntries,
  useAccountingEntry,
  useAccountingPeriods,
  useAccountingPeriod,
  useBusinessParties,
  useBusinessParty,
  useCancelAccountingEntry,
  useCloseAccountingPeriod,
  useCorrectAccountingEntry,
  useCreateAccountingCategory,
  useCreateAccountingEntry,
  useCreateAccountingPeriod,
  useCreateBusinessParty,
  useDeleteAccountingCategory,
  useDeleteBusinessParty,
  useUpdateAccountingCategory,
  useUpdateBusinessParty,
  useValidateAccountingEntry,
} from '@/features/accounting/hooks';
import { Link, useRouter } from '@/i18n/navigation';

type RouteProps = { params: Promise<{ organizationId: string; id?: string }> };
type FormEvent = React.FormEvent<HTMLFormElement>;

function ErrorPanel({ error, retry }: { error: Error; retry: () => void }) {
  return <ErrorState error={error} onRetry={retry} variant="inline" />;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

const inputClass = 'w-full rounded-md border bg-background px-3 py-2.5 text-sm';
const detailPath = (organizationId: string, resource: string, id: string) =>
  `/o/${organizationId}/accounting/${resource}/${id}`;

function useOrganizationParams(params: RouteProps['params']) {
  return React.use(params);
}

function useOrgCan(
  organizationId: string,
  permission: (typeof PERMISSION)[keyof typeof PERMISSION],
) {
  const { session } = useAuth();
  return hasPermission(new Set(session?.organizationPermissions[organizationId] ?? []), permission);
}

export function AccountingEntriesListPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.ACCOUNTING_WRITE);
  const [cursor, setCursor] = React.useState<string>();
  const query = useAccountingEntries({ limit: 50, ...(cursor ? { cursor } : {}) });
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title="Écritures comptables"
        description="Consultez et traitez les écritures de l’organisation."
        actions={
          canWrite ? (
            <Link
              className="bg-primary text-primary-foreground rounded-md px-4 py-2.5 text-sm"
              href={`/o/${organizationId}/accounting/entries/new`}
            >
              Nouvelle écriture
            </Link>
          ) : undefined
        }
      />
      {query.isError ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                {['Numéro', 'Date', 'Type', 'Description', 'Montant', 'Statut', 'Pièce'].map(
                  (label) => (
                    <th key={label} className="p-3">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {query.data?.items.map((entry) => (
                <tr key={entry.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary underline-offset-4 hover:underline"
                      href={detailPath(organizationId, 'entries', entry.id)}
                    >
                      {entry.entryNumber}
                    </Link>
                  </td>
                  <td className="p-3">{entry.entryDate}</td>
                  <td className="p-3">{entry.kind === 'income' ? 'Recette' : 'Dépense'}</td>
                  <td className="max-w-xs truncate p-3">{entry.description}</td>
                  <td className="p-3">
                    {entry.amount} {entry.currency}
                  </td>
                  <td className="p-3">
                    <StatusBadge status={entry.status} />
                  </td>
                  <td className="p-3">
                    {entry.hasDocument ? 'Oui' : entry.receiptMissing ? 'Manquante' : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-between">
        <Button variant="outline" disabled={!cursor} onClick={() => setCursor(undefined)}>
          Première page
        </Button>
        <Button
          variant="outline"
          disabled={!query.data?.nextCursor}
          onClick={() => setCursor(query.data?.nextCursor ?? undefined)}
        >
          Page suivante
        </Button>
      </div>
    </PageContainer>
  );
}

export function AccountingEntryDetailPage({ params }: RouteProps) {
  const { organizationId, id = '' } = useOrganizationParams(params);
  const canValidate = useOrgCan(organizationId, PERMISSION.ACCOUNTING_VALIDATE);
  const canCorrect = useOrgCan(organizationId, PERMISSION.ACCOUNTING_CORRECT);
  const router = useRouter();
  const query = useAccountingEntry(id);
  const validate = useValidateAccountingEntry();
  const correct = useCorrectAccountingEntry();
  const cancel = useCancelAccountingEntry();
  const [reason, setReason] = React.useState('');
  const [correcting, setCorrecting] = React.useState(false);
  const [dialog, setDialog] = React.useState<'validate' | 'cancel' | null>(null);

  if (query.isPending)
    return (
      <PageContainer as="main" size="default">
        <RouteLoadingState variant="centered" label="Chargement de l’écriture…" />
      </PageContainer>
    );
  if (query.isError || !query.data)
    return (
      <PageContainer as="main" size="default">
        <ErrorPanel
          error={query.error ?? new Error('Écriture introuvable.')}
          retry={() => void query.refetch()}
        />
      </PageContainer>
    );

  const entry = query.data;
  const actionError = validate.error ?? correct.error ?? cancel.error;
  const runCorrection = (event: FormEvent) => {
    event.preventDefault();
    if (!canCorrect) return;
    const data = new FormData(event.currentTarget);
    const body: CorrectAccountingEntryRequest = {
      reason: String(data.get('reason') ?? '').trim(),
      entryDate: String(data.get('entryDate') ?? ''),
      amount: String(data.get('amount') ?? ''),
      categoryId: String(data.get('categoryId') ?? ''),
      description: String(data.get('description') ?? '').trim(),
      ...(data.get('currency') ? { currency: String(data.get('currency')).toUpperCase() } : {}),
      ...(data.get('partyId') ? { partyId: String(data.get('partyId')) } : {}),
    };
    correct.mutate(
      { id, body },
      { onSuccess: (created) => router.push(detailPath(organizationId, 'entries', created.id)) },
    );
  };

  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title={`Écriture ${entry.entryNumber}`}
        description={entry.description}
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/entries`}
          >
            Retour aux écritures
          </Link>
        }
      />
      {actionError && (
        <ErrorPanel
          error={actionError}
          retry={() => {
            validate.reset();
            correct.reset();
            cancel.reset();
          }}
        />
      )}
      <section className="bg-card rounded-xl border p-5">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Statut</dt>
            <dd>
              <StatusBadge status={entry.status} />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Date de l’opération</dt>
            <dd>{entry.entryDate}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Type</dt>
            <dd>{entry.kind}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Montant</dt>
            <dd>
              {entry.amount} {entry.currency} · {entry.amountBase} (devise de base)
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Catégorie</dt>
            <dd className="break-all">{entry.categoryId}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Tiers</dt>
            <dd className="break-all">{entry.partyId ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Pièce justificative</dt>
            <dd>
              {entry.hasDocument ? 'Disponible' : entry.receiptMissing ? 'Manquante' : 'Aucune'}
            </dd>
          </div>
          {entry.correctionReason && (
            <div>
              <dt className="text-muted-foreground">Motif de correction</dt>
              <dd>{entry.correctionReason}</dd>
            </div>
          )}
          {entry.cancellationReason && (
            <div>
              <dt className="text-muted-foreground">Motif d’annulation</dt>
              <dd>{entry.cancellationReason}</dd>
            </div>
          )}
        </dl>
      </section>
      <div className="flex flex-wrap gap-2">
        {entry.status === 'draft' && canValidate && (
          <Button onClick={() => setDialog('validate')}>Valider</Button>
        )}
        {entry.status === 'validated' && canCorrect && (
          <Button variant="outline" onClick={() => setCorrecting((value) => !value)}>
            Corriger
          </Button>
        )}
        {(entry.status === 'validated' || entry.status === 'corrected') && canCorrect && (
          <Button variant="destructive" onClick={() => setDialog('cancel')}>
            Annuler l’écriture
          </Button>
        )}
      </div>
      {correcting && canCorrect && entry.status === 'validated' && (
        <form onSubmit={runCorrection} className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Créer une écriture corrective</h2>
          <Field label="Motif (minimum 3 caractères)">
            <input className={inputClass} name="reason" required minLength={3} />
          </Field>
          <Field label="Date">
            <input
              className={inputClass}
              name="entryDate"
              type="date"
              defaultValue={entry.entryDate}
              required
            />
          </Field>
          <Field label="Montant">
            <input
              className={inputClass}
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={entry.amount}
              required
            />
          </Field>
          <Field label="Devise">
            <input
              className={inputClass}
              name="currency"
              maxLength={3}
              defaultValue={entry.currency}
            />
          </Field>
          <Field label="Catégorie UUID">
            <input
              className={inputClass}
              name="categoryId"
              defaultValue={entry.categoryId}
              required
            />
          </Field>
          <Field label="Tiers UUID (facultatif)">
            <input className={inputClass} name="partyId" defaultValue={entry.partyId ?? ''} />
          </Field>
          <Field label="Description">
            <input
              className={inputClass}
              name="description"
              defaultValue={entry.description}
              required
              minLength={1}
              maxLength={500}
            />
          </Field>
          <Button type="submit" disabled={correct.isPending} className="sm:col-span-2">
            {correct.isPending ? 'Enregistrement…' : 'Créer la correction'}
          </Button>
        </form>
      )}
      <ConfirmDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        onConfirm={() => {
          if (dialog === 'validate')
            validate.mutate(id, {
              onSuccess: () => {
                setDialog(null);
                void query.refetch();
              },
            });
          if (dialog === 'cancel') {
            if (reason.trim().length < 3) return;
            cancel.mutate(
              { id, body: { reason: reason.trim() } },
              {
                onSuccess: () => {
                  setDialog(null);
                  setReason('');
                  void query.refetch();
                },
              },
            );
          }
        }}
        isPending={validate.isPending || cancel.isPending}
        title={dialog === 'validate' ? 'Valider cette écriture ?' : 'Annuler cette écriture ?'}
        description={
          dialog === 'validate'
            ? 'L’écriture sera enregistrée comme validée.'
            : 'Cette opération est définitive. Indiquez le motif d’annulation.'
        }
        confirmLabel={dialog === 'validate' ? 'Valider' : 'Annuler l’écriture'}
        variant={dialog === 'cancel' ? 'destructive' : 'default'}
      >
        {dialog === 'cancel' && (
          <Field label="Motif (minimum 3 caractères)">
            <textarea
              className={inputClass}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              minLength={3}
              required
            />
          </Field>
        )}
        {dialog === 'cancel' && reason.trim().length > 0 && reason.trim().length < 3 && (
          <p className="text-destructive text-sm">Le motif doit contenir au moins 3 caractères.</p>
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}

export function NewAccountingEntryPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.ACCOUNTING_WRITE);
  const router = useRouter();
  const categories = useAccountingCategories(
    { limit: 200, isActive: 'true' },
    { enabled: canWrite },
  );
  const parties = useBusinessParties({ limit: 200 }, { enabled: canWrite });
  const create = useCreateAccountingEntry();
  const [kind, setKind] = React.useState<CreateAccountingEntryRequest['kind']>('expense');
  const [error, setError] = React.useState<Error | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const currency = String(data.get('currency') ?? '')
      .trim()
      .toUpperCase();
    const paymentMethod = String(data.get('paymentMethod') ?? '');
    const partyId = String(data.get('partyId') ?? '');
    const body: CreateAccountingEntryRequest = {
      kind,
      entryDate: String(data.get('entryDate') ?? ''),
      amount: String(data.get('amount') ?? ''),
      categoryId: String(data.get('categoryId') ?? ''),
      description: String(data.get('description') ?? '').trim(),
      ...(currency ? { currency } : {}),
      ...(paymentMethod
        ? {
            paymentMethod: paymentMethod as NonNullable<
              CreateAccountingEntryRequest['paymentMethod']
            >,
          }
        : {}),
      ...(partyId ? { partyId } : {}),
    };
    create.mutate(body, {
      onSuccess: (entry) => router.push(detailPath(organizationId, 'entries', entry.id)),
      onError: setError,
    });
  };
  const options = (categories.data?.items ?? []).filter(
    (category) => category.kind === kind && category.isActive,
  );
  if (!canWrite)
    return (
      <PageContainer as="main" size="default">
        <PageHeader title="Nouvelle écriture" />
        <p className="rounded-xl border p-5 text-sm">
          Vous ne disposez pas de la permission requise pour créer une écriture.
        </p>
      </PageContainer>
    );
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title="Nouvelle écriture"
        description="La nouvelle écriture est créée au statut brouillon."
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/entries`}
          >
            Retour
          </Link>
        }
      />
      {(categories.isError || parties.isError) && (
        <ErrorPanel
          error={
            categories.error ?? parties.error ?? new Error('Impossible de charger les options.')
          }
          retry={() => {
            void categories.refetch();
            void parties.refetch();
          }}
        />
      )}
      {error && <ErrorPanel error={error} retry={() => setError(null)} />}
      <form onSubmit={submit} className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <Field label="Type">
          <select
            className={inputClass}
            value={kind}
            onChange={(event) => setKind(event.target.value as typeof kind)}
          >
            <option value="expense">Dépense</option>
            <option value="income">Recette</option>
          </select>
        </Field>
        <Field label="Date">
          <input
            className={inputClass}
            name="entryDate"
            type="date"
            required
            defaultValue={new Date().toISOString().slice(0, 10)}
          />
        </Field>
        <Field label="Montant">
          <input
            className={inputClass}
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
          />
        </Field>
        <Field label="Devise (facultatif)">
          <input
            className={inputClass}
            name="currency"
            maxLength={3}
            placeholder="Devise de l’organisation"
          />
        </Field>
        <Field label="Catégorie">
          <select
            className={inputClass}
            name="categoryId"
            required
            disabled={categories.isPending || options.length === 0}
          >
            <option value="">Choisir une catégorie</option>
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label} ({item.code})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tiers (facultatif)">
          <select className={inputClass} name="partyId">
            <option value="">Aucun</option>
            {parties.data?.items.map((party) => (
              <option key={party.id} value={party.id}>
                {party.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Mode de paiement">
          <select className={inputClass} name="paymentMethod">
            <option value="">Non précisé</option>
            <option value="cash">Espèces</option>
            <option value="bank_transfer">Virement bancaire</option>
            <option value="mobile_money">Mobile money</option>
            <option value="other">Autre</option>
          </select>
        </Field>
        <Field label="Description">
          <textarea
            className={inputClass}
            name="description"
            required
            minLength={1}
            maxLength={500}
          />
        </Field>
        <Button
          type="submit"
          disabled={create.isPending || categories.isPending || parties.isPending}
        >
          {create.isPending ? 'Création…' : 'Créer le brouillon'}
        </Button>
      </form>
    </PageContainer>
  );
}

export function AccountingCategoriesListPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.ACCOUNTING_WRITE);
  const [cursor, setCursor] = React.useState<string>();
  const query = useAccountingCategories({ limit: 50, ...(cursor ? { cursor } : {}) });
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title="Catégories comptables"
        description="Gérez les catégories de recettes et de dépenses de l’organisation."
        actions={
          canWrite ? (
            <Link
              className="bg-primary text-primary-foreground rounded-md px-4 py-2.5 text-sm"
              href={`/o/${organizationId}/accounting/categories/new`}
            >
              Nouvelle catégorie
            </Link>
          ) : undefined
        }
      />
      {query.isError ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                {['Code', 'Libellé', 'Nature', 'État'].map((label) => (
                  <th key={label} className="p-3">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data?.items.map((category) => (
                <tr key={category.id} className="border-t">
                  <td className="p-3 font-mono">{category.code}</td>
                  <td className="p-3">
                    <Link
                      className="text-primary underline-offset-4 hover:underline"
                      href={detailPath(organizationId, 'categories', category.id)}
                    >
                      {category.label}
                    </Link>
                  </td>
                  <td className="p-3">{category.kind === 'income' ? 'Recette' : 'Dépense'}</td>
                  <td className="p-3">
                    <StatusBadge status={category.isActive ? 'active' : 'inactive'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-between">
        <Button variant="outline" disabled={!cursor} onClick={() => setCursor(undefined)}>
          Première page
        </Button>
        <Button
          variant="outline"
          disabled={!query.data?.nextCursor}
          onClick={() => setCursor(query.data?.nextCursor ?? undefined)}
        >
          Page suivante
        </Button>
      </div>
    </PageContainer>
  );
}

export function AccountingCategoryDetailPage({ params }: RouteProps) {
  const { organizationId, id = '' } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.ACCOUNTING_WRITE);
  const router = useRouter();
  const query = useAccountingCategory(id);
  const update = useUpdateAccountingCategory();
  const remove = useDeleteAccountingCategory();
  const [error, setError] = React.useState<Error | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  if (query.isPending)
    return (
      <PageContainer as="main" size="default">
        <RouteLoadingState variant="centered" label="Chargement de la catégorie…" />
      </PageContainer>
    );
  if (query.isError || !query.data)
    return (
      <PageContainer as="main" size="default">
        <ErrorPanel
          error={query.error ?? new Error('Catégorie introuvable.')}
          retry={() => void query.refetch()}
        />
      </PageContainer>
    );
  const category = query.data;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body: UpdateAccountingCategoryRequest = {
      label: String(data.get('label') ?? '').trim(),
      isActive: data.get('isActive') === 'on',
    };
    update.mutate({ id, body }, { onError: setError });
  };
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title={category.label}
        description={`${category.code} · ${category.kind === 'income' ? 'Recette' : 'Dépense'}`}
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/categories`}
          >
            Retour aux catégories
          </Link>
        }
      />
      {error && <ErrorPanel error={error} retry={() => setError(null)} />}
      <form onSubmit={submit} className="grid gap-4 rounded-xl border p-5">
        <Field label="Code">
          <input className={inputClass} value={category.code} readOnly />
        </Field>
        <Field label="Libellé">
          <input
            className={inputClass}
            name="label"
            defaultValue={category.label}
            maxLength={120}
            required
            readOnly={category.isSystem || !canWrite}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={category.isActive}
            disabled={category.isSystem || !canWrite}
          />{' '}
          Catégorie active
        </label>
        {!category.isSystem && canWrite && (
          <div className="flex gap-2">
            <Button disabled={update.isPending}>
              {update.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
            <Button type="button" variant="destructive" onClick={() => setConfirmDelete(true)}>
              Supprimer
            </Button>
          </div>
        )}
      </form>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() =>
          remove.mutate(id, {
            onSuccess: () => router.push(`/o/${organizationId}/accounting/categories`),
            onError: setError,
          })
        }
        isPending={remove.isPending}
        title="Supprimer cette catégorie ?"
        description="La suppression sera refusée si des écritures la référencent."
        confirmLabel="Supprimer"
        variant="destructive"
      >
        {remove.isError && <ErrorPanel error={remove.error} retry={() => remove.reset()} />}
      </ConfirmDialog>
    </PageContainer>
  );
}

export function NewAccountingCategoryPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.ACCOUNTING_WRITE);
  const router = useRouter();
  const create = useCreateAccountingCategory();
  const [error, setError] = React.useState<Error | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body: CreateAccountingCategoryRequest = {
      kind: String(data.get('kind')) as CreateAccountingCategoryRequest['kind'],
      code: String(data.get('code') ?? '')
        .trim()
        .toLowerCase(),
      label: String(data.get('label') ?? '').trim(),
      isActive: data.get('isActive') === 'on',
    };
    create.mutate(body, {
      onSuccess: (category) => router.push(detailPath(organizationId, 'categories', category.id)),
      onError: setError,
    });
  };
  if (!canWrite)
    return (
      <PageContainer as="main" size="default">
        <PageHeader title="Nouvelle catégorie" />
        <p className="rounded-xl border p-5 text-sm">
          Vous ne disposez pas de la permission requise pour créer une catégorie.
        </p>
      </PageContainer>
    );
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title="Nouvelle catégorie"
        description="Créez une catégorie propre à cette organisation."
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/categories`}
          >
            Retour
          </Link>
        }
      />
      {error && <ErrorPanel error={error} retry={() => setError(null)} />}
      <form onSubmit={submit} className="grid gap-4 rounded-xl border p-5">
        <Field label="Nature">
          <select className={inputClass} name="kind">
            <option value="income">Recette</option>
            <option value="expense">Dépense</option>
          </select>
        </Field>
        <Field label="Code technique">
          <input className={inputClass} name="code" pattern="[a-z0-9_]+" maxLength={60} required />
        </Field>
        <Field label="Libellé">
          <input className={inputClass} name="label" maxLength={120} required />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked /> Catégorie active
        </label>
        <Button disabled={create.isPending}>
          {create.isPending ? 'Création…' : 'Créer la catégorie'}
        </Button>
      </form>
    </PageContainer>
  );
}

export function AccountingPeriodsListPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.ACCOUNTING_WRITE);
  const [cursor, setCursor] = React.useState<string>();
  const query = useAccountingPeriods({ limit: 50, ...(cursor ? { cursor } : {}) });
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title="Périodes comptables"
        description="Consultez et clôturez les périodes de saisie comptable."
        actions={
          canWrite ? (
            <Link
              className="bg-primary text-primary-foreground rounded-md px-4 py-2.5 text-sm"
              href={`/o/${organizationId}/accounting/periods/new`}
            >
              Nouvelle période
            </Link>
          ) : undefined
        }
      />
      {query.isError ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                {['Du', 'Au', 'Statut', 'Clôturée le'].map((label) => (
                  <th key={label} className="p-3">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data?.items.map((period) => (
                <tr key={period.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary underline-offset-4 hover:underline"
                      href={detailPath(organizationId, 'periods', period.id)}
                    >
                      {period.periodFrom}
                    </Link>
                  </td>
                  <td className="p-3">{period.periodTo}</td>
                  <td className="p-3">
                    <StatusBadge status={period.status} />
                  </td>
                  <td className="p-3">
                    {period.closedAt ? (
                      <DateDisplay value={period.closedAt} variant="datetime" />
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-between">
        <Button variant="outline" disabled={!cursor} onClick={() => setCursor(undefined)}>
          Première page
        </Button>
        <Button
          variant="outline"
          disabled={!query.data?.nextCursor}
          onClick={() => setCursor(query.data?.nextCursor ?? undefined)}
        >
          Page suivante
        </Button>
      </div>
    </PageContainer>
  );
}

export function AccountingPeriodDetailPage({ params }: RouteProps) {
  const { organizationId, id = '' } = useOrganizationParams(params);
  const canClose = useOrgCan(organizationId, PERMISSION.ACCOUNTING_CLOSE_PERIOD);
  const router = useRouter();
  const query = useAccountingPeriod(id);
  const close = useCloseAccountingPeriod();
  const [confirm, setConfirm] = React.useState(false);
  if (query.isPending)
    return (
      <PageContainer as="main" size="default">
        <RouteLoadingState variant="centered" label="Chargement de la période…" />
      </PageContainer>
    );
  if (query.isError || !query.data)
    return (
      <PageContainer as="main" size="default">
        <ErrorPanel
          error={query.error ?? new Error('Période introuvable.')}
          retry={() => void query.refetch()}
        />
      </PageContainer>
    );
  const period = query.data;
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title={`Période ${period.periodFrom} — ${period.periodTo}`}
        description="La clôture est définitive et verrouille les écritures de cette période."
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/periods`}
          >
            Retour aux périodes
          </Link>
        }
      />
      <section className="bg-card space-y-4 rounded-xl border p-5">
        <p>
          Statut : <StatusBadge status={period.status} />
        </p>
        <p>Début : {period.periodFrom}</p>
        <p>Fin : {period.periodTo}</p>
        <p>
          Clôturée :{' '}
          {period.closedAt ? <DateDisplay value={period.closedAt} variant="datetime" /> : 'Non'}
        </p>
        {period.status === 'open' && canClose && (
          <Button variant="destructive" onClick={() => setConfirm(true)}>
            Clôturer la période
          </Button>
        )}
      </section>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        onConfirm={() =>
          close.mutate(id, {
            onSuccess: () => {
              setConfirm(false);
              void query.refetch();
            },
            onError: () => undefined,
          })
        }
        isPending={close.isPending}
        title="Clôturer cette période ?"
        description="Cette opération est irréversible. Les écritures en brouillon doivent être traitées avant la clôture."
        confirmLabel="Clôturer"
        variant="destructive"
      >
        {close.isError && <ErrorPanel error={close.error} retry={() => close.reset()} />}
      </ConfirmDialog>
    </PageContainer>
  );
}

export function NewAccountingPeriodPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.ACCOUNTING_WRITE);
  const router = useRouter();
  const create = useCreateAccountingPeriod();
  const [error, setError] = React.useState<Error | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body: CreateAccountingPeriodRequest = {
      periodFrom: String(data.get('periodFrom') ?? ''),
      periodTo: String(data.get('periodTo') ?? ''),
    };
    create.mutate(body, {
      onSuccess: (period) => router.push(detailPath(organizationId, 'periods', period.id)),
      onError: setError,
    });
  };
  if (!canWrite)
    return (
      <PageContainer as="main" size="default">
        <PageHeader title="Nouvelle période comptable" />
        <p className="rounded-xl border p-5 text-sm">
          Vous ne disposez pas de la permission requise pour ouvrir une période.
        </p>
      </PageContainer>
    );
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title="Nouvelle période comptable"
        description="Les périodes ne peuvent pas se chevaucher."
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/periods`}
          >
            Retour
          </Link>
        }
      />
      {error && <ErrorPanel error={error} retry={() => setError(null)} />}
      <form onSubmit={submit} className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <Field label="Début inclus">
          <input className={inputClass} name="periodFrom" type="date" required />
        </Field>
        <Field label="Fin incluse">
          <input className={inputClass} name="periodTo" type="date" required />
        </Field>
        <Button disabled={create.isPending} className="sm:col-span-2">
          {create.isPending ? 'Ouverture…' : 'Ouvrir la période'}
        </Button>
      </form>
    </PageContainer>
  );
}

export function BusinessPartiesListPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.PARTIES_WRITE);
  const [cursor, setCursor] = React.useState<string>();
  const query = useBusinessParties({ limit: 50, ...(cursor ? { cursor } : {}) });
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title="Tiers"
        description="Gérez les clients et fournisseurs associés à l’organisation."
        actions={
          canWrite ? (
            <Link
              className="bg-primary text-primary-foreground rounded-md px-4 py-2.5 text-sm"
              href={`/o/${organizationId}/accounting/business-parties/new`}
            >
              Nouveau tiers
            </Link>
          ) : undefined
        }
      />
      {query.isError ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                {['Nom', 'Rôle', 'E-mail', 'Téléphone', 'Ville'].map((label) => (
                  <th key={label} className="p-3">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data?.items.map((party) => (
                <tr key={party.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary underline-offset-4 hover:underline"
                      href={detailPath(organizationId, 'business-parties', party.id)}
                    >
                      {party.name}
                    </Link>
                  </td>
                  <td className="p-3">
                    {[party.isCustomer && 'Client', party.isSupplier && 'Fournisseur']
                      .filter(Boolean)
                      .join(' · ')}
                  </td>
                  <td className="p-3">{party.email ?? '—'}</td>
                  <td className="p-3">{party.phone ?? '—'}</td>
                  <td className="p-3">{party.city ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-between">
        <Button variant="outline" disabled={!cursor} onClick={() => setCursor(undefined)}>
          Première page
        </Button>
        <Button
          variant="outline"
          disabled={!query.data?.nextCursor}
          onClick={() => setCursor(query.data?.nextCursor ?? undefined)}
        >
          Page suivante
        </Button>
      </div>
    </PageContainer>
  );
}

export function BusinessPartyDetailPage({ params }: RouteProps) {
  const { organizationId, id = '' } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.PARTIES_WRITE);
  const router = useRouter();
  const query = useBusinessParty(id);
  const update = useUpdateBusinessParty();
  const remove = useDeleteBusinessParty();
  const [error, setError] = React.useState<Error | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  if (query.isPending)
    return (
      <PageContainer as="main" size="default">
        <RouteLoadingState variant="centered" label="Chargement du tiers…" />
      </PageContainer>
    );
  if (query.isError || !query.data)
    return (
      <PageContainer as="main" size="default">
        <ErrorPanel
          error={query.error ?? new Error('Tiers introuvable.')}
          retry={() => void query.refetch()}
        />
      </PageContainer>
    );
  const party = query.data;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body: UpdateBusinessPartyRequest = {
      name: String(data.get('name') ?? '').trim(),
      isCustomer: data.get('isCustomer') === 'on',
      isSupplier: data.get('isSupplier') === 'on',
      phone: String(data.get('phone') ?? '').trim() || null,
      email:
        String(data.get('email') ?? '')
          .trim()
          .toLowerCase() || null,
      city: String(data.get('city') ?? '').trim() || null,
      address: String(data.get('address') ?? '').trim() || null,
      taxIdentifier:
        String(data.get('taxIdentifier') ?? '')
          .trim()
          .toUpperCase() || null,
      taxIdentifierScheme: String(data.get('taxIdentifierScheme') ?? '').trim() || null,
      countryCode:
        String(data.get('countryCode') ?? '')
          .trim()
          .toUpperCase() || null,
      notes: String(data.get('notes') ?? '').trim() || null,
      rowVersion: party.rowVersion,
    };
    update.mutate({ id, body }, { onError: setError });
  };
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title={party.name}
        description="Fiche client / fournisseur"
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/business-parties`}
          >
            Retour aux tiers
          </Link>
        }
      />
      {error && <ErrorPanel error={error} retry={() => setError(null)} />}
      <form onSubmit={submit} className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <Field label="Nom">
          <input
            className={inputClass}
            name="name"
            defaultValue={party.name}
            required
            readOnly={!canWrite}
          />
        </Field>
        <Field label="E-mail">
          <input
            className={inputClass}
            name="email"
            type="email"
            defaultValue={party.email ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <Field label="Téléphone">
          <input
            className={inputClass}
            name="phone"
            type="tel"
            defaultValue={party.phone ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <Field label="Ville">
          <input
            className={inputClass}
            name="city"
            defaultValue={party.city ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <Field label="Adresse">
          <input
            className={inputClass}
            name="address"
            defaultValue={party.address ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <Field label="Pays (ISO 2 lettres)">
          <input
            className={inputClass}
            name="countryCode"
            maxLength={2}
            defaultValue={party.countryCode ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <Field label="Identifiant fiscal">
          <input
            className={inputClass}
            name="taxIdentifier"
            defaultValue={party.taxIdentifier ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <Field label="Schéma d’identifiant fiscal">
          <input
            className={inputClass}
            name="taxIdentifierScheme"
            defaultValue={party.taxIdentifierScheme ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <Field label="Notes">
          <textarea
            className={inputClass}
            name="notes"
            defaultValue={party.notes ?? ''}
            readOnly={!canWrite}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isCustomer"
            defaultChecked={party.isCustomer}
            disabled={!canWrite}
          />{' '}
          Client
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isSupplier"
            defaultChecked={party.isSupplier}
            disabled={!canWrite}
          />{' '}
          Fournisseur
        </label>
        {canWrite && (
          <div className="flex gap-2 sm:col-span-2">
            <Button disabled={update.isPending}>
              {update.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
            <Button type="button" variant="destructive" onClick={() => setConfirmDelete(true)}>
              Archiver
            </Button>
          </div>
        )}
      </form>
      {party.userId && (
        <p className="text-muted-foreground text-sm">
          Compte lié : <span className="break-all">{party.userId}</span> — ce lien ne peut pas être
          modifié ici.
        </p>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() =>
          remove.mutate(id, {
            onSuccess: () => router.push(`/o/${organizationId}/accounting/business-parties`),
            onError: setError,
          })
        }
        isPending={remove.isPending}
        title="Archiver ce tiers ?"
        description="Le tiers est désactivé; son historique comptable reste conservé."
        confirmLabel="Archiver"
        variant="destructive"
      >
        {remove.isError && <ErrorPanel error={remove.error} retry={() => remove.reset()} />}
      </ConfirmDialog>
    </PageContainer>
  );
}

export function NewBusinessPartyPage({ params }: RouteProps) {
  const { organizationId } = useOrganizationParams(params);
  const canWrite = useOrgCan(organizationId, PERMISSION.PARTIES_WRITE);
  const router = useRouter();
  const create = useCreateBusinessParty();
  const [error, setError] = React.useState<Error | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const phone = String(data.get('phone') ?? '').trim();
    const email = String(data.get('email') ?? '')
      .trim()
      .toLowerCase();
    const city = String(data.get('city') ?? '').trim();
    const address = String(data.get('address') ?? '').trim();
    const taxIdentifier = String(data.get('taxIdentifier') ?? '')
      .trim()
      .toUpperCase();
    const taxIdentifierScheme = String(data.get('taxIdentifierScheme') ?? '').trim();
    const countryCode = String(data.get('countryCode') ?? '')
      .trim()
      .toUpperCase();
    const notes = String(data.get('notes') ?? '').trim();
    const body: CreateBusinessPartyRequest = {
      name: String(data.get('name') ?? '').trim(),
      isCustomer: data.get('isCustomer') === 'on',
      isSupplier: data.get('isSupplier') === 'on',
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
      ...(city ? { city } : {}),
      ...(address ? { address } : {}),
      ...(taxIdentifier ? { taxIdentifier } : {}),
      ...(taxIdentifierScheme ? { taxIdentifierScheme } : {}),
      ...(countryCode ? { countryCode } : {}),
      ...(notes ? { notes } : {}),
    };
    if (!body.isCustomer && !body.isSupplier) {
      setError(new Error('Sélectionnez au moins un rôle : client ou fournisseur.'));
      return;
    }
    if (Boolean(body.taxIdentifier) !== Boolean(body.taxIdentifierScheme)) {
      setError(new Error('L’identifiant fiscal et son schéma doivent être renseignés ensemble.'));
      return;
    }
    create.mutate(body, {
      onSuccess: (party) => router.push(detailPath(organizationId, 'business-parties', party.id)),
      onError: setError,
    });
  };
  if (!canWrite)
    return (
      <PageContainer as="main" size="default">
        <PageHeader title="Nouveau tiers" />
        <p className="rounded-xl border p-5 text-sm">
          Vous ne disposez pas de la permission requise pour créer un tiers.
        </p>
      </PageContainer>
    );
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title="Nouveau tiers"
        description="Ajoutez un client, un fournisseur ou les deux."
        actions={
          <Link
            className="rounded-md border px-4 py-2 text-sm"
            href={`/o/${organizationId}/accounting/business-parties`}
          >
            Retour
          </Link>
        }
      />
      {error && <ErrorPanel error={error} retry={() => setError(null)} />}
      <form onSubmit={submit} className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <Field label="Nom">
          <input className={inputClass} name="name" required />
        </Field>
        <Field label="E-mail">
          <input className={inputClass} name="email" type="email" />
        </Field>
        <Field label="Téléphone">
          <input className={inputClass} name="phone" type="tel" />
        </Field>
        <Field label="Ville">
          <input className={inputClass} name="city" />
        </Field>
        <Field label="Adresse">
          <input className={inputClass} name="address" />
        </Field>
        <Field label="Pays (ISO 2 lettres)">
          <input className={inputClass} name="countryCode" maxLength={2} />
        </Field>
        <Field label="Identifiant fiscal">
          <input className={inputClass} name="taxIdentifier" />
        </Field>
        <Field label="Schéma d’identifiant fiscal">
          <input className={inputClass} name="taxIdentifierScheme" />
        </Field>
        <Field label="Notes">
          <textarea className={inputClass} name="notes" />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isCustomer" /> Client
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isSupplier" /> Fournisseur
        </label>
        <Button disabled={create.isPending} className="sm:col-span-2">
          {create.isPending ? 'Création…' : 'Créer le tiers'}
        </Button>
      </form>
    </PageContainer>
  );
}

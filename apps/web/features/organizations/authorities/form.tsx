'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Add01Icon, Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { OrganizationAuthorityResponse } from '@workspace/contracts';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';

import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { ResourceFormField } from '@/components/form/form-field';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { useAuth } from '@/providers/auth-provider';
import { PERMISSION } from '@/lib/constants/permissions';
import {
  useCreateOrganizationAuthority,
  useOrganization,
  useOrganizationAuthority,
  useUpdateOrganizationAuthority,
} from '@/features/organizations/hooks';
import {
  useIdentifierSchemesByCountry,
  useTaxAuthoritiesByCountry,
  useTaxCentres,
  useTaxCentresByAuthority,
} from '@/features/reference/hooks';
import { useTaxRegimeOptions } from '@/features/tax/hooks';

import {
  OrganizationAuthorityEditor,
  type OrganizationOnboardingAuthorityDraft,
  type AuthorityRegimeOption,
} from '@/features/organizations/flows/organization-authority-editor';

const EMPTY_CHOICE = '__none__';

/** Formulaire de création ou modification des rattachements dans l'espace organisation. */
export function OrganizationAuthorityForm({
  mode,
  id,
  parentId,
  onSuccess,
  onCancel,
}: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.authorities');
  const { session } = useAuth();
  const organizationId = parentId ?? '';
  const canUpdate =
    Boolean(organizationId) &&
    (session?.organizationPermissions[organizationId]?.includes(PERMISSION.ORGANIZATION_UPDATE) ??
      false);

  if (!organizationId) {
    return <ErrorState error={t('loadError')} retryable={false} />;
  }
  if (!canUpdate) {
    return (
      <ErrorState error={t('permissionDenied')} title={t('permissionDenied')} retryable={false} />
    );
  }

  if (mode === 'create') {
    return (
      <OrganizationAuthorityCreateForm
        organizationId={organizationId}
        onSuccess={onSuccess}
        onCancel={onCancel}
      />
    );
  }

  if (!id) {
    return <ErrorState error={t('loadError')} retryable={false} />;
  }

  return (
    <OrganizationAuthorityEditForm
      organizationId={organizationId}
      authorityId={id}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

function OrganizationAuthorityCreateForm({
  organizationId,
  onSuccess,
  onCancel,
}: {
  organizationId: string;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('admin.organizationAudits.authorities');
  const organization = useOrganization(organizationId);
  const countryCode = organization.data?.countryCode ?? '';
  const authorities = useTaxAuthoritiesByCountry(countryCode, { enabled: Boolean(countryCode) });
  const centres = useTaxCentres({ isActive: 'true', limit: 200 });
  const schemes = useIdentifierSchemesByCountry(countryCode, { enabled: Boolean(countryCode) });
  const taxKinds = ['tax', 'customs', 'social_security', 'treasury', 'other'] as const;
  const taxRegimes = useTaxRegimeOptions(
    { countryCode, authorityKind: 'tax', limit: 200 },
    { enabled: Boolean(countryCode) },
  );
  const customsRegimes = useTaxRegimeOptions(
    { countryCode, authorityKind: 'customs', limit: 200 },
    { enabled: Boolean(countryCode) },
  );
  const socialRegimes = useTaxRegimeOptions(
    { countryCode, authorityKind: 'social_security', limit: 200 },
    { enabled: Boolean(countryCode) },
  );
  const treasuryRegimes = useTaxRegimeOptions(
    { countryCode, authorityKind: 'treasury', limit: 200 },
    { enabled: Boolean(countryCode) },
  );
  const otherRegimes = useTaxRegimeOptions(
    { countryCode, authorityKind: 'other', limit: 200 },
    { enabled: Boolean(countryCode) },
  );
  const regimeQueries = [taxRegimes, customsRegimes, socialRegimes, treasuryRegimes, otherRegimes];
  const create = useCreateOrganizationAuthority();
  const [draft, setDraft] = useState<OrganizationOnboardingAuthorityDraft | null>(() => ({
    key: 'authority-create',
    authorityId: '',
    centreId: '',
    isPrimary: false,
    registeredAt: '',
    identifiers: [],
    regimes: [],
  }));
  const [open, setOpen] = useState(true);

  const regimeOptions: AuthorityRegimeOption[] = regimeQueries.flatMap((query, index) =>
    (query.data?.items ?? []).map((regime) => ({
      id: regime.id,
      label: regime.label,
      authorityKind: taxKinds[index] ?? 'other',
    })),
  );

  const save = (nextDraft: OrganizationOnboardingAuthorityDraft) => {
    create.mutate(
      {
        organizationId,
        body: {
          authorityId: nextDraft.authorityId,
          centreId: nextDraft.centreId || null,
          isPrimary: nextDraft.isPrimary,
          registeredAt: nextDraft.registeredAt || null,
          identifiers: nextDraft.identifiers.map((identifier) => ({
            schemeCode: identifier.schemeCode,
            value: identifier.value,
            isPrimary: identifier.isPrimary,
          })),
          regimes: nextDraft.regimes.map((assignment) => ({
            regimeId: assignment.regimeId,
            validDuring: { from: assignment.from, to: assignment.to || null },
          })),
        },
      },
      { onSuccess },
    );
  };

  if (organization.isPending) {
    return <LoadingState variant="centered" label={t('loading')} />;
  }

  return (
    <OrganizationAuthorityEditor
      open={open}
      draft={draft}
      authorities={authorities.data ?? []}
      existingAuthorityIds={[]}
      centres={centres.data?.items ?? []}
      identifierSchemes={schemes.data ?? []}
      regimes={regimeOptions}
      isAuthoritiesLoading={authorities.isPending}
      isCentresLoading={centres.isPending}
      isSchemesLoading={schemes.isPending}
      isSchemesError={schemes.isError}
      isRegimesLoading={regimeQueries.some((query) => query.isPending)}
      isRegimesError={regimeQueries.some((query) => query.isError)}
      isSubmitting={create.isPending}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) onCancel();
      }}
      onDraftChange={setDraft}
      onSave={save}
    />
  );
}

function OrganizationAuthorityEditForm({
  organizationId,
  authorityId,
  onSuccess,
  onCancel,
}: {
  organizationId: string;
  authorityId: string;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('admin.organizationAudits.authorities');
  const query = useOrganizationAuthority(organizationId, authorityId);

  if (query.isPending) {
    return <LoadingState variant="centered" label={t('loading')} />;
  }
  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('loadError')}
        title={t('loadError')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
      />
    );
  }

  return (
    <OrganizationAuthorityEditBody
      key={query.data.id}
      organizationId={organizationId}
      authorityId={authorityId}
      authority={query.data}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

function OrganizationAuthorityEditBody({
  organizationId,
  authorityId,
  authority,
  onSuccess,
  onCancel,
}: {
  organizationId: string;
  authorityId: string;
  authority: OrganizationAuthorityResponse;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('admin.organizationAudits.authorities');
  const auditT = useTranslations('admin.organizationAudits');
  const update = useUpdateOrganizationAuthority();
  const centres = useTaxCentresByAuthority(authority.authority.id, { limit: 200 });
  const [centreId, setCentreId] = useState(authority.centre?.id ?? '');
  const [registeredAt, setRegisteredAt] = useState(authority.registeredAt ?? '');
  const [isPrimary, setIsPrimary] = useState(authority.isPrimary);
  const [status, setStatus] = useState<'active' | 'suspended' | 'deregistered'>(authority.status);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    update.mutate(
      {
        organizationId,
        organizationAuthorityId: authorityId,
        body: {
          centreId: centreId || null,
          isPrimary,
          status,
          registeredAt: registeredAt || null,
        },
      },
      { onSuccess },
    );
  };

  return (
    <form className="flex min-h-full min-w-0 flex-col gap-6" noValidate onSubmit={submit}>
      <header className="border-b pb-4">
        <h2 className="text-base font-semibold">{authority.authority.name}</h2>
        <p className="text-muted-foreground mt-1 text-sm">{t('form.editDescription')}</p>
      </header>

      {update.isError && (
        <ErrorState
          error={update.error}
          retryable={false}
          variant="compact"
          className="max-w-none"
        />
      )}
      {error && <p className="text-destructive text-sm">{error}</p>}

      <BooleanSetting
        id="organization-authority-primary"
        label={t('columns.primary')}
        description={t('form.primaryDescription')}
        checked={isPrimary}
        onCheckedChange={setIsPrimary}
        disabled={update.isPending}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <ResourceFormField
          id="organization-authority-centre"
          label={t('columns.centre')}
          description={t('details.centre')}
          variant="underline"
        >
          <Select
            value={centreId || EMPTY_CHOICE}
            onValueChange={(value) => setCentreId(value && value !== EMPTY_CHOICE ? value : '')}
            disabled={update.isPending || centres.isPending}
          >
            <SelectTrigger id="organization-authority-centre" className="w-full">
              <SelectValue>
                {centres.data?.items.find((centre) => centre.id === centreId)?.name ??
                  t('noCentre')}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EMPTY_CHOICE}>{t('noCentre')}</SelectItem>
              {(centres.data?.items ?? []).map((centre) => (
                <SelectItem key={centre.id} value={centre.id}>
                  {centre.name}
                  {centre.city ? ` · ${centre.city}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ResourceFormField>
        <ResourceFormField
          id="organization-authority-status"
          label={t('columns.status')}
          variant="underline"
        >
          <Select
            value={status}
            onValueChange={(value) => setStatus(value as 'active' | 'suspended' | 'deregistered')}
          >
            <SelectTrigger id="organization-authority-status" className="w-full">
              <SelectValue>{t(`statuses.${status}`)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">{t('statuses.active')}</SelectItem>
              <SelectItem value="suspended">{t('statuses.suspended')}</SelectItem>
              <SelectItem value="deregistered">{t('statuses.deregistered')}</SelectItem>
            </SelectContent>
          </Select>
        </ResourceFormField>

        <ResourceFormField
          id="organization-authority-registered"
          label={t('details.registeredAt')}
          variant="underline"
        >
          <Input
            id="organization-authority-registered"
            type="date"
            value={registeredAt}
            onChange={(event) => setRegisteredAt(event.target.value)}
            disabled={update.isPending}
            className="h-12"
          />
        </ResourceFormField>
      </div>

      <footer className="mt-auto flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={update.isPending}>
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {auditT('cancel')}
        </Button>
        <Button type="submit" disabled={update.isPending}>
          <HugeiconsIcon
            icon={update.isPending ? Add01Icon : FloppyDiskIcon}
            className="size-4"
            aria-hidden
          />
          {update.isPending ? t('form.saving') : t('form.save')}
        </Button>
      </footer>
    </form>
  );
}

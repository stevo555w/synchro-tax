'use client';

import * as React from 'react';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import { Cancel01Icon, Key01Icon, UserGroupIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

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
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { useSystemRoles } from '@/features/access/hooks';
import {
  useCreateOrganizationGrant,
  useOrganizationMemberships,
  useOrganizationRoles,
} from '@/features/organizations/hooks';
import { toApiError } from '@/lib/api/errors';

/**
 * Attribue un rôle à une adhésion active de l’organisation par son endpoint
 * org-scoped. Ce formulaire ne doit pas être enregistré dans l’overlay
 * d’administration plateforme; l’édition des grants reste indisponible.
 *
 * @param props Contexte de la ressource et callbacks de fermeture du formulaire.
 * @returns Formulaire de création soumis avec les permissions de l’organisation.
 */
export function OrganizationGrantForm({
  mode,
  parentId,
  onSuccess,
  onCancel,
}: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.grants.form');
  const organizationId = parentId ?? '';
  const memberships = useOrganizationMemberships(organizationId, {
    limit: 200,
    status: 'active',
  });
  const organizationRoles = useOrganizationRoles(
    organizationId,
    { limit: 200, isSystem: 'false' },
    { enabled: Boolean(organizationId) },
  );
  const systemRoles = useSystemRoles({ enabled: Boolean(organizationId) });
  const createGrant = useCreateOrganizationGrant();
  const [membershipId, setMembershipId] = React.useState('');
  const [roleId, setRoleId] = React.useState('');
  const [periodFrom, setPeriodFrom] = React.useState('');
  const [periodTo, setPeriodTo] = React.useState('');
  const [validUntil, setValidUntil] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  if (mode !== 'create') {
    return <ErrorState error={t('editUnavailable')} retryable={false} />;
  }
  if (!organizationId) {
    return <ErrorState error={t('organizationUnavailable')} retryable={false} />;
  }
  if (memberships.isPending || organizationRoles.isPending || systemRoles.isPending) {
    return <LoadingState variant="centered" label={t('loading')} />;
  }
  if (memberships.isError || organizationRoles.isError || systemRoles.isError) {
    return (
      <div className="space-y-4">
        {memberships.isError ? (
          <ErrorState
            error={memberships.error}
            title={t('membershipsLoadError')}
            onRetry={() => void memberships.refetch()}
            isPending={memberships.isFetching}
          />
        ) : null}
        {organizationRoles.isError ? (
          <ErrorState
            error={organizationRoles.error}
            title={t('rolesLoadError')}
            onRetry={() => void organizationRoles.refetch()}
            isPending={organizationRoles.isFetching}
          />
        ) : null}
        {systemRoles.isError ? (
          <ErrorState
            error={systemRoles.error}
            title={t('rolesLoadError')}
            onRetry={() => void systemRoles.refetch()}
            isPending={systemRoles.isFetching}
          />
        ) : null}
      </div>
    );
  }

  const roleOptions = [
    ...(systemRoles.data ?? []).filter((role) => role.scopeKind === 'organization'),
    ...(organizationRoles.data?.items ?? []),
  ];

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    createGrant.reset();

    const schema = z
      .object({
        membershipId: z.uuid(t('validation.membershipRequired')),
        roleId: z.uuid(t('validation.roleRequired')),
        periodFrom: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, t('validation.dateInvalid'))
          .optional()
          .or(z.literal('')),
        periodTo: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, t('validation.dateInvalid'))
          .optional()
          .or(z.literal('')),
        validUntil: z.string().optional(),
      })
      .superRefine((values, context) => {
        if (values.periodFrom && values.periodTo && values.periodFrom > values.periodTo) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['periodTo'],
            message: t('validation.periodOrder'),
          });
        }
        if (values.validUntil && Number.isNaN(new Date(values.validUntil).getTime())) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['validUntil'],
            message: t('validation.dateInvalid'),
          });
        }
      });
    const result = schema.safeParse({
      membershipId: membershipId.trim(),
      roleId,
      periodFrom: periodFrom || undefined,
      periodTo: periodTo || undefined,
      validUntil: validUntil || undefined,
    });

    if (!result.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    const { validUntil: validUntilValue, ...scope } = result.data;
    createGrant.mutate(
      {
        organizationId,
        membershipId: scope.membershipId,
        body: {
          roleId: scope.roleId,
          ...(scope.periodFrom ? { periodFrom: scope.periodFrom } : {}),
          ...(scope.periodTo ? { periodTo: scope.periodTo } : {}),
          ...(validUntilValue ? { validUntil: new Date(validUntilValue).toISOString() } : {}),
        },
      },
      { onSuccess },
    );
  };

  const activeMemberships = memberships.data?.items ?? [];
  const isPending = createGrant.isPending;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <header className="space-y-1">
        <h2 className="text-base font-semibold">{t('createTitle')}</h2>
        <p className="text-muted-foreground text-sm">{t('createDescription')}</p>
      </header>

      <FormAlert alert={createGrant.error ? toApiError(createGrant.error) : null} />

      <FormField
        id="organization-grant-membership"
        label={t('membership')}
        description={
          memberships.data?.nextCursor
            ? t('membershipDescriptionTruncated')
            : t('membershipDescription')
        }
        required
        error={fieldErrors.membershipId}
        variant="underline"
      >
        <Input
          id="organization-grant-membership"
          list="organization-grant-memberships"
          value={membershipId}
          onChange={(event) => setMembershipId(event.target.value)}
          placeholder={t('membershipPlaceholder')}
          autoComplete="off"
          disabled={isPending}
          aria-invalid={Boolean(fieldErrors.membershipId)}
          className="h-10"
        />
        <datalist id="organization-grant-memberships">
          {activeMemberships.map((membership) => {
            return <option key={membership.id} value={membership.id} label={membership.userId} />;
          })}
        </datalist>
      </FormField>

      <FormField
        id="organization-grant-role"
        label={t('role')}
        description={t('roleDescription')}
        required
        error={fieldErrors.roleId}
        variant="underline"
      >
        <Select
          value={roleId}
          onValueChange={(value) => setRoleId(value ?? '')}
          disabled={isPending}
        >
          <SelectTrigger
            id="organization-grant-role"
            className="h-10 w-full border-0"
            aria-invalid={Boolean(fieldErrors.roleId)}
          >
            <SelectValue placeholder={t('rolePlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            {roleOptions.map((role) => (
              <SelectItem key={role.id} value={role.id}>
                <span className="flex min-w-0 items-center gap-2">
                  <HugeiconsIcon
                    icon={role.isSystem ? Key01Icon : UserGroupIcon}
                    className="size-4 shrink-0"
                    aria-hidden
                  />
                  <span className="truncate">{role.label}</span>
                  <code className="text-muted-foreground font-mono text-xs">{role.code}</code>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {roleOptions.length === 0 ? (
          <p className="text-destructive mt-2 text-sm">{t('noRoles')}</p>
        ) : null}
      </FormField>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('scopeTitle')}
        </h3>
        <FormField
          id="organization-grant-period-from"
          label={t('periodFrom')}
          error={fieldErrors.periodFrom}
          variant="underline"
        >
          <Input
            id="organization-grant-period-from"
            type="date"
            value={periodFrom}
            onChange={(event) => setPeriodFrom(event.target.value)}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.periodFrom)}
            className="h-10"
          />
        </FormField>
        <FormField
          id="organization-grant-period-to"
          label={t('periodTo')}
          error={fieldErrors.periodTo}
          variant="underline"
        >
          <Input
            id="organization-grant-period-to"
            type="date"
            value={periodTo}
            onChange={(event) => setPeriodTo(event.target.value)}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.periodTo)}
            className="h-10"
          />
        </FormField>
        <FormField
          id="organization-grant-valid-until"
          label={t('validUntil')}
          description={t('validUntilDescription')}
          error={fieldErrors.validUntil}
          variant="underline"
        >
          <Input
            id="organization-grant-valid-until"
            type="datetime-local"
            value={validUntil}
            onChange={(event) => setValidUntil(event.target.value)}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.validUntil)}
            className="h-10"
          />
        </FormField>
      </section>

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
          className="h-10 min-w-28 gap-2"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {t('cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isPending || roleOptions.length === 0}
          className="h-10 min-w-28 gap-2"
        >
          <HugeiconsIcon icon={Key01Icon} className="size-4" aria-hidden />
          {isPending ? t('creating') : t('create')}
        </Button>
      </footer>
    </form>
  );
}

'use client';

/**
 * @description **Formulaire de création et de modification d’un rôle**
 * dans l’overlay Access.
 *
 * **Création** — Access crée les rôles système globaux via l’administration
 * plateforme; le portail d’organisation et la page Platform Organizations
 * créent un rôle personnalisé, dont l’organisation et la portée sont imposées
 * par le chemin.
 *
 * **Modification** — charge le rôle par UUID et permet à l’administrateur
 * plateforme ou organisationnelle ne modifie que `label`. Le code et la
 * portée restent immuables.
 *
 * **Validation locale** — code snake_case `[a-z_]+` (1–60 caractères),
 * libellé trim (2–120 caractères). Le formulaire plateforme fixe la portée
 * à `platform`; les rôles organisationnels se créent depuis leur organisation.
 *
 * **États et erreurs** — chargement et erreurs de lecture en mode édition,
 * reprise de lecture, erreurs champ par champ et erreurs HTTP via
 * `FormAlert`. Les mutations et leur état d’attente désactivent les actions;
 * l’overlay ne ferme qu’après succès.
 *
 * **Permissions associées** — ne sont pas modifiées dans ce formulaire.
 * Leur liste complète est gérée séparément par le remplacement atomique,
 * via la route correspondant au contexte organisation ou plateforme.
 *
 * **Présentation** — champs soulignés regroupés en sections Identité et
 * Configuration; chaque champ dispose d’une aide contextuelle accessible.
 *
 * **Traductions** — `admin.accessControl.resources.roles.form` et
 * `admin.accessControl.tables.roles.values`.
 *
 * **Dépend de** : React, `next-intl`, Zod, `Badge`, `Button`,
 * `Input`, `FormField`, `FormAlert`, `LoadingState`,
 * `ErrorState`, `ResourceFormProps`, les hooks Roles et `toApiError`.
 *
 * **Utilisé par** : `features/access/overlay/registry.tsx` en modes
 * `create` et `edit`.
 */

import * as React from 'react';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { Can } from '@/components/common/permission-gate';
import { ErrorState } from '@/components/common/error-state';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { usePathname } from '@/i18n/navigation';
import { FormHelpDialogText } from '@/components/form/form-help';
import type { getRole } from '@/features/access/roles/api';
import { useCreateRole, useRole, useUpdateRole } from '@/features/access/hooks';
import { Spinner } from '@/components/common/loading';
import {
  useCreateOrganizationRole,
  useOrganizationRole,
  useUpdateOrganizationRole,
} from '@/features/organizations/hooks';
import { toApiError } from '@/lib/api/errors';
import { toPermissionSet } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

/**
 * Code de rôle accepté par le contrat backend et la contrainte SQL :
 * minuscules et underscores uniquement.
 */
const ROLE_CODE_PATTERN = /^[a-z_]+$/;

type RoleScopeKind = Awaited<ReturnType<typeof getRole>>['scopeKind'];

/**
 * Garde le formulaire avec la permission de son contexte, puis charge le rôle
 * avant d’afficher les champs d’édition.
 *
 * La création ne lance aucune query de rôle. En édition, l’identifiant est
 * un UUID; les seuls champs éditables restent ceux du DTO, y compris pour
 * les rôles système.
 *
 * @param props Mode de l’overlay, UUID éventuel et callbacks.
 * @returns Formulaire métier ou état de chargement/erreur explicite.
 */
export function RolesForm({ mode, id, onSuccess, onCancel }: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.roles.form');
  const pathname = usePathname();
  const { session } = useAuth();
  const organizationId =
    pathname.match(/^\/o\/([^/]+)\/settings\/roles(?:\/|$)/)?.[1] ??
    pathname.match(/^\/admin\/organizations\/([^/]+)\/roles(?:\/|$)/)?.[1];
  const isOrganizationContext = pathname.startsWith('/o/');
  const permissions = isOrganizationContext
    ? toPermissionSet(session?.organizationPermissions[organizationId ?? ''] ?? [])
    : (session?.platformPermissions ?? new Set());
  const managePermission = isOrganizationContext
    ? PERMISSION.MEMBERS_MANAGE
    : PERMISSION.PLATFORM_MANAGE_USERS;
  const permissionSession = { permissions };

  return (
    <Can
      session={permissionSession}
      permission={managePermission}
      fallback={<ErrorState error={t('permissionDenied')} retryable={false} />}
    >
      <RolesFormContent
        mode={mode}
        id={id}
        organizationId={organizationId}
        isOrganizationContext={isOrganizationContext}
        onSuccess={onSuccess}
        onCancel={onCancel}
      />
    </Can>
  );
}

/**
 * Charge le rôle et rend les états propres au formulaire une fois le gate
 * de gestion passé.
 */
function RolesFormContent({
  mode,
  id,
  organizationId,
  isOrganizationContext,
  onSuccess,
  onCancel,
}: ResourceFormProps & {
  organizationId?: string;
  isOrganizationContext: boolean;
}): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.roles.form');
  const isEdit = mode === 'edit';
  const systemRole = useRole(id ?? '', {
    enabled: isEdit && Boolean(id) && !organizationId,
  });
  const organizationRole = useOrganizationRole(organizationId ?? '', id ?? '', {
    enabled: isEdit && Boolean(id) && Boolean(organizationId) && isOrganizationContext,
  });
  const platformOrganizationRole = useOrganizationRole(organizationId ?? '', id ?? '', {
    enabled: isEdit && Boolean(id) && Boolean(organizationId) && !isOrganizationContext,
  });
  const query = !organizationId
    ? systemRole
    : isOrganizationContext
      ? organizationRole
      : platformOrganizationRole;

  if (isEdit && !id) {
    return <ErrorState error={t('missingId')} retryable={false} />;
  }

  if (isEdit && query.isPending) {
    return (
      <LoadingState variant="centered" label={t('loading')} description={t('editDescription')} />
    );
  }

  if (isEdit && (query.isError || !query.data)) {
    return (
      <ErrorState
        error={query.error ?? new Error(t('loadError'))}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
      />
    );
  }

  if (isEdit && !organizationId && query.data && !query.data.isSystem) {
    return <ErrorState error={t('systemRoleOnly')} retryable={false} />;
  }

  return (
    <RolesFormBody
      key={isEdit ? id : 'create'}
      mode={mode}
      organizationId={organizationId}
      isOrganizationContext={isOrganizationContext}
      initial={isEdit ? query.data : undefined}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

/**
 * Valeurs résolues et callbacks du formulaire contrôlé de rôle.
 */
interface RolesFormBodyProps {
  /** Mode déterminant les champs modifiables et le DTO à envoyer. */
  mode: 'create' | 'edit';
  /** Présent uniquement dans une route de gestion organisationnelle. */
  organizationId?: string;
  /** Utilise les endpoints org-scoped Access plutôt que ceux plateforme. */
  isOrganizationContext: boolean;
  /** Rôle chargé en édition; absent lors de la création. */
  initial?: Awaited<ReturnType<typeof getRole>>;
  /** Termine l’overlay après réussite de la mutation. */
  onSuccess: () => void;
  /** Abandonne le brouillon sans appeler l’API. */
  onCancel: () => void;
}

/**
 * Contrôle les valeurs, valide les contraintes connues et persiste le rôle.
 *
 * En édition, le DTO ne contient que le nouveau libellé. En création, les
 * champs exposés suivent `CreateRoleRequest` et les invariants métier du DTO.
 *
 * @param props Mode, rôle initial éventuel et callbacks de l’overlay.
 * @returns Formulaire contrôlé, erreurs localisées et actions persistantes.
 */
function RolesFormBody({
  mode,
  organizationId,
  isOrganizationContext,
  initial,
  onSuccess,
  onCancel,
}: RolesFormBodyProps): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.roles.form');
  const tRoles = useTranslations('admin.accessControl.tables.roles');
  const isEdit = mode === 'edit';
  const [code, setCode] = React.useState(initial?.code ?? '');
  const [label, setLabel] = React.useState(initial?.label ?? '');
  const scopeKind: RoleScopeKind = initial?.scopeKind ?? 'platform';
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const hasAttemptedSubmit = React.useRef(false);
  const createRole = useCreateRole();
  const createScopedOrganizationRole = useCreateOrganizationRole();
  const updateRole = useUpdateRole();
  const updateScopedOrganizationRole = useUpdateOrganizationRole();
  const isPending =
    createRole.isPending ||
    createScopedOrganizationRole.isPending ||
    updateRole.isPending ||
    updateScopedOrganizationRole.isPending;
  const mutationError =
    createRole.error ??
    createScopedOrganizationRole.error ??
    updateRole.error ??
    updateScopedOrganizationRole.error;

  const getFieldErrors = (nextCode: string, nextLabel: string) => {
    const errors: Record<string, string> = {};
    const labelResult = z
      .string()
      .trim()
      .min(2, t('validation.labelMin'))
      .max(120, t('validation.labelMax'))
      .safeParse(nextLabel);
    if (!labelResult.success) errors.label = labelResult.error.issues[0]?.message ?? '';

    if (!isEdit) {
      const codeResult = z
        .string()
        .trim()
        .min(1, t('validation.codeRequired'))
        .max(60, t('validation.codeFormat'))
        .regex(ROLE_CODE_PATTERN, t('validation.codeFormat'))
        .safeParse(nextCode);
      if (!codeResult.success) errors.code = codeResult.error.issues[0]?.message ?? '';
    }
    return errors;
  };

  const updateField = (field: 'code' | 'label', value: string) => {
    if (field === 'code') setCode(value);
    else setLabel(value);
    if (hasAttemptedSubmit.current) {
      setFieldErrors(
        getFieldErrors(field === 'code' ? value : code, field === 'label' ? value : label),
      );
    }
  };

  /**
   * Valide les champs adaptés au mode puis appelle la mutation appropriée.
   *
   * @param event Événement submit du formulaire HTML.
   * @returns Rien; les erreurs sont associées aux champs ou `onSuccess`
   *   est appelé par TanStack Query après une réponse réussie.
   */
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    createRole.reset();
    createScopedOrganizationRole.reset();
    updateRole.reset();
    updateScopedOrganizationRole.reset();

    const nextErrors = getFieldErrors(code, label);
    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      hasAttemptedSubmit.current = true;
      return;
    }

    if (isEdit && initial) {
      if (organizationId) {
        const variables = {
          organizationId,
          roleId: initial.id,
          body: { label: label.trim() },
        };
        if (isOrganizationContext) {
          updateScopedOrganizationRole.mutate(variables, { onSuccess });
        } else {
          return;
        }
      } else {
        updateRole.mutate({ id: initial.id, body: { label: label.trim() } }, { onSuccess });
      }
      return;
    }

    if (organizationId) {
      const variables = {
        organizationId,
        body: { code: code.trim(), label: label.trim() },
      };
      if (isOrganizationContext) {
        createScopedOrganizationRole.mutate(variables, { onSuccess });
      } else {
        return;
      }
    } else {
      createRole.mutate(
        {
          code: code.trim(),
          label: label.trim(),
          scopeKind: 'platform',
          organizationId: null,
          isSystem: true,
        },
        { onSuccess },
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full flex-col gap-8 overflow-x-hidden"
    >
      <header className="space-y-1">
        <h2 className="text-base font-semibold">{t(isEdit ? 'editTitle' : 'createTitle')}</h2>
        <p className="text-muted-foreground text-sm">
          {t(isEdit ? 'editDescription' : 'createDescription')}
        </p>
      </header>

      <FormAlert alert={mutationError ? toApiError(mutationError) : null} />

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('sections.identity')}
        </h3>
        <FormField
          id="role-code"
          label={t('fields.code')}
          description={t(isEdit ? 'help.immutableCode' : 'help.code')}
          help={
            <FormHelpDialogText title={t('fields.code')} triggerLabel={t('help.open')}>
              {t(isEdit ? 'help.immutableCode' : 'help.code')}
            </FormHelpDialogText>
          }
          required={!isEdit}
          error={fieldErrors.code}
          variant="underline"
        >
          <Input
            id="role-code"
            value={code}
            onChange={(event) => updateField('code', event.target.value.toLowerCase())}
            maxLength={60}
            disabled={isEdit || isPending}
            readOnly={isEdit}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(fieldErrors.code)}
            className="h-10 font-mono"
          />
        </FormField>

        <FormField
          id="role-label"
          label={t('fields.label')}
          description={t('help.label')}
          help={
            <FormHelpDialogText title={t('fields.label')} triggerLabel={t('help.open')}>
              {t('help.label')}
            </FormHelpDialogText>
          }
          required
          error={fieldErrors.label}
          variant="underline"
        >
          <Input
            id="role-label"
            value={label}
            onChange={(event) => updateField('label', event.target.value)}
            maxLength={120}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.label)}
            className="h-10"
          />
        </FormField>
      </section>

      {!organizationId && (
        <section className="space-y-4">
          <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            {t('sections.configuration')}
          </h3>
          <FormField
            id="role-scope"
            label={t('fields.scopeKind')}
            description={t('help.scopeKind')}
            help={
              <FormHelpDialogText title={t('fields.scopeKind')} triggerLabel={t('help.open')}>
                {t('help.scopeKind')}
              </FormHelpDialogText>
            }
            variant="underline"
          >
            <div className="flex h-10 items-center">
              <Badge variant="secondary">
                {tRoles(`values.${isEdit ? scopeKind : 'platform'}`)}
              </Badge>
            </div>
          </FormField>
        </section>
      )}

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 mt-auto flex flex-wrap justify-end gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
          className="h-10 gap-2"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isPending}
          aria-busy={isPending || undefined}
          className="h-10 gap-2"
        >
          {isPending ? (
            <Spinner size="sm" ariaLabel={t('actions.saving')} />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />
          )}
          {isPending ? t('actions.saving') : t(isEdit ? 'actions.save' : 'actions.create')}
        </Button>
      </footer>
    </form>
  );
}

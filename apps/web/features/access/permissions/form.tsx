'use client';

/**
 * @description **Formulaire de création et de modification d’une
 * permission** dans l’overlay Access.
 *
 * **Création** — choisit d’abord la portée, puis l’entité et l’action.
 * Le code `domaine.action` est composé et affiché en lecture seule.
 * La portée `platform` impose le domaine `platform`, conformément au
 * contrat serveur. Les choix absents des listes peuvent être saisis
 * manuellement; l’aide de l’action rappelle sa portée sur l’entité.
 *
 * **Modification** — charge la permission par son code stable; code et
 * portée sont immuables, seule la description est modifiable. La fiche
 * n’envoie que le DTO de description au endpoint `PATCH`.
 *
 * **Validation locale** — code composé : format exact d’un point et deux
 * segments en minuscules/underscores, longueur maximale 80; description : 3–500
 * caractères après trim. Ces règles reflètent `CreatePermissionSchema`
 * et `UpdatePermissionSchema`; le backend revalide aussi la cohérence du
 * préfixe et de la portée.
 *
 * **États et erreurs** — en édition, lecture en chargement ou en erreur
 * récupérable avec action de reprise. Les erreurs de validation restent
 * rattachées à leurs champs; les erreurs HTTP sont converties avec
 * `toApiError` et affichées dans `FormAlert`. L’overlay ne se ferme qu’au
 * callback `onSuccess` après succès de la mutation.
 *
 * **Contrat et sécurité** — la lecture est authentifiée; la création et
 * les changements nécessitent un rôle plateforme côté backend. L’interface
 * ne remplace jamais les contrôles d’autorisation serveur.
 *
 * **Présentation** — définition et description sont séparées en sections;
 * les contrôles utilisent le style souligné et une aide contextuelle.
 *
 * **Traductions** — `admin.accessControl.resources.permissions.form` et
 * `admin.accessControl.tables.permissions.values`.
 *
 * **Dépend de** : React, `next-intl`, Zod, `Badge`, `Button`, `Input`,
 * `Select`, `Textarea`, `FormField`, `FormAlert`, `LoadingState`,
 * `ErrorState`, `ResourceFormProps`, les hooks Permissions et `toApiError`.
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { Textarea } from '@workspace/ui/components/textarea';

import { ErrorState } from '@/components/common/error-state';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { FormHelpDialogText } from '@/components/form/form-help';
import type { getPermission } from '@/features/access/permissions/api';
import { useCreatePermission, usePermission, useUpdatePermission } from '@/features/access/hooks';
import { Spinner } from '@/components/common/loading';
import { toApiError } from '@/lib/api/errors';

/**
 * Format admis par le schéma runtime backend : deux segments snake_case
 * séparés par un point, sans majuscules ni segments supplémentaires.
 */
const PERMISSION_CODE_PATTERN = /^[a-z_]+\.[a-z_]+$/;
const PERMISSION_SEGMENT_PATTERN = /^[a-z_]+$/;
const CUSTOM_OPTION = '__custom__';

type PermissionScopeKind = 'organization' | 'platform';

const ORGANIZATION_RESOURCES = [
  'organization',
  'members',
  'accounting',
  'parties',
  'documents',
  'invoices',
  'tax',
  'declarations',
  'payments',
  'audit',
  'integrations',
  'payroll',
  'marketplace',
] as const;

const ORGANIZATION_ACTIONS = [
  'read',
  'update',
  'manage',
  'write',
  'validate',
  'correct',
  'close_period',
  'issue',
  'calculate',
  'prepare',
  'approve',
  'submit',
  'initiate',
  'publish',
] as const;

const PLATFORM_ACTIONS = [
  'manage_users',
  'manage_references',
  'validate_rules',
  'handle_support',
  'read_audit',
  'manage_anomalies',
  'manage_integrations',
  'review_apps',
  'manage_marketplace',
] as const;

/**
 * Résout les données nécessaires avant d’afficher les champs de permission.
 *
 * En création, le formulaire vierge est immédiatement disponible. En
 * modification, l’identifiant doit être le code métier; le composant
 * attend la lecture avant d’initialiser les valeurs contrôlées afin d’éviter
 * une synchronisation d’état par effet.
 *
 * @param props Mode de l’overlay, code de permission éventuel et callbacks.
 * @returns États de lecture ou formulaire spécialisé create/edit.
 */
export function PermissionsForm({
  mode,
  id,
  onSuccess,
  onCancel,
}: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.permissions.form');
  const isEdit = mode === 'edit';
  const query = usePermission(id ?? '', { enabled: isEdit && Boolean(id) });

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

  return (
    <PermissionsFormBody
      key={isEdit ? id : 'create'}
      mode={mode}
      initial={isEdit ? query.data : undefined}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

/**
 * Valeurs résolues et callbacks transmis au corps contrôlé du formulaire.
 */
interface PermissionsFormBodyProps {
  /** Sélectionne le schéma de validation et le DTO à envoyer. */
  mode: 'create' | 'edit';
  /** Permission lue avant édition; absente en création. */
  initial?: Awaited<ReturnType<typeof getPermission>>;
  /** Ferme ou actualise l’overlay après une réponse API réussie. */
  onSuccess: () => void;
  /** Ferme l’overlay sans persister le brouillon local. */
  onCancel: () => void;
}

/**
 * Contrôle les champs, valide les limites du contrat et appelle la mutation
 * correspondant au mode.
 *
 * Les segments personnalisés sont normalisés en minuscules pendant la
 * saisie; le backend vérifie à nouveau la cohérence du code et de la portée.
 * Les erreurs de champs ne déclenchent aucune requête.
 *
 * @param props Mode, valeur initiale optionnelle et callbacks de l’overlay.
 * @returns Formulaire monopage contrôlé avec validation accessible et
 *   actions persistantes.
 */
function PermissionsFormBody({
  mode,
  initial,
  onSuccess,
  onCancel,
}: PermissionsFormBodyProps): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.permissions.form');
  const tScope = useTranslations('admin.accessControl.tables.permissions.values');
  const isEdit = mode === 'edit';
  const [scopeKind, setScopeKind] = React.useState<PermissionScopeKind | ''>(
    initial?.scopeKind ?? '',
  );
  const [resource, setResource] = React.useState('');
  const [isCustomResource, setIsCustomResource] = React.useState(false);
  const [action, setAction] = React.useState('');
  const [isCustomAction, setIsCustomAction] = React.useState(false);
  const [description, setDescription] = React.useState(initial?.description ?? '');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const hasAttemptedSubmit = React.useRef(false);
  const createPermission = useCreatePermission();
  const updatePermission = useUpdatePermission();
  const isPending = createPermission.isPending || updatePermission.isPending;
  const mutationError = createPermission.error ?? updatePermission.error;
  const resourceCode = scopeKind === 'platform' ? 'platform' : resource.trim();
  const code = isEdit ? (initial?.code ?? '') : `${resourceCode}.${action.trim()}`;
  const actionOptions = scopeKind === 'platform' ? PLATFORM_ACTIONS : ORGANIZATION_ACTIONS;
  const scopeLabel = scopeKind ? tScope(scopeKind) : '';
  const actionHelp =
    scopeKind && (resourceCode || scopeKind === 'platform')
      ? t('help.actionScope', {
          action: action || t('fields.selectAction'),
          resource: resourceCode || t('fields.selectResource'),
          scope: scopeLabel,
        })
      : t('help.action');

  const getFieldErrors = (values: {
    scopeKind: PermissionScopeKind | '';
    resource: string;
    action: string;
    description: string;
  }) => {
    const errors: Record<string, string> = {};
    if (!isEdit) {
      if (!values.scopeKind) errors.scopeKind = t('validation.scopeRequired');

      const selectedResource =
        values.scopeKind === 'platform' ? 'platform' : values.resource.trim();
      const resourceResult = z
        .string()
        .min(1, t('validation.resourceRequired'))
        .regex(PERMISSION_SEGMENT_PATTERN, t('validation.segmentFormat'))
        .refine(
          (value) => values.scopeKind !== 'organization' || value !== 'platform',
          t('validation.platformScopeMismatch'),
        )
        .safeParse(selectedResource);
      if (!resourceResult.success) {
        errors.resource = resourceResult.error.issues[0]?.message ?? '';
      }

      const actionResult = z
        .string()
        .trim()
        .min(1, t('validation.actionRequired'))
        .regex(PERMISSION_SEGMENT_PATTERN, t('validation.segmentFormat'))
        .safeParse(values.action);
      if (!actionResult.success) {
        errors.action = actionResult.error.issues[0]?.message ?? '';
      }

      const codeResult = z
        .string()
        .trim()
        .max(80, t('validation.codeFormat'))
        .regex(PERMISSION_CODE_PATTERN, t('validation.codeFormat'))
        .safeParse(`${selectedResource}.${values.action.trim()}`);
      if (!codeResult.success) errors.code = codeResult.error.issues[0]?.message ?? '';
    }

    const descriptionResult = z
      .string()
      .trim()
      .min(3, t('validation.descriptionMin'))
      .max(500, t('validation.descriptionMax'))
      .safeParse(values.description);
    if (!descriptionResult.success) {
      errors.description = descriptionResult.error.issues[0]?.message ?? '';
    }
    return errors;
  };

  const updateFormValues = (
    changes: Partial<{
      scopeKind: PermissionScopeKind | '';
      resource: string;
      action: string;
      description: string;
    }>,
  ) => {
    const nextValues = { scopeKind, resource, action, description, ...changes };
    if (hasAttemptedSubmit.current) setFieldErrors(getFieldErrors(nextValues));
  };

  /**
   * Valide les valeurs et envoie uniquement les champs modifiables.
   *
   * @param event Événement submit du formulaire HTML.
   * @returns Rien; les erreurs sont affichées localement ou la mutation
   *   appelle `onSuccess` après réussite.
   */
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    createPermission.reset();
    updatePermission.reset();

    const nextErrors = getFieldErrors({ scopeKind, resource, action, description });
    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      hasAttemptedSubmit.current = true;
      return;
    }

    if (isEdit && initial) {
      updatePermission.mutate(
        { code: initial.code, body: { description: description.trim() } },
        { onSuccess },
      );
      return;
    }

    if (scopeKind !== 'organization' && scopeKind !== 'platform') {
      setFieldErrors({ scopeKind: t('validation.scopeRequired') });
      return;
    }

    createPermission.mutate(
      {
        code: code.trim(),
        scopeKind,
        description: description.trim(),
      },
      { onSuccess },
    );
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
          {t('sections.definition')}
        </h3>
        <FormField
          id="permission-scope"
          label={t('fields.scopeKind')}
          description={t('help.scopeKind')}
          help={
            <FormHelpDialogText title={t('fields.scopeKind')} triggerLabel={t('help.open')}>
              {t('help.scopeKind')}
            </FormHelpDialogText>
          }
          required={!isEdit}
          error={fieldErrors.scopeKind}
          variant="underline"
        >
          {isEdit ? (
            <div className="flex h-10 items-center">
              <Badge variant={scopeKind === 'platform' ? 'default' : 'secondary'}>
                {scopeLabel}
              </Badge>
            </div>
          ) : (
            <Select
              value={scopeKind}
              onValueChange={(value) => {
                if (value !== 'organization' && value !== 'platform') return;
                setScopeKind(value);
                setResource('');
                setIsCustomResource(false);
                setAction('');
                setIsCustomAction(false);
                updateFormValues({ scopeKind: value, resource: '', action: '' });
              }}
              disabled={isPending}
            >
              <SelectTrigger
                id="permission-scope"
                className="h-10 w-full"
                aria-invalid={Boolean(fieldErrors.scopeKind)}
              >
                <SelectValue placeholder={t('fields.selectScope')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="organization">{tScope('organization')}</SelectItem>
                <SelectItem value="platform">{tScope('platform')}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </FormField>

        {!isEdit && (
          <>
            <FormField
              id="permission-resource"
              label={t('fields.resource')}
              description={t(scopeKind === 'platform' ? 'help.platformResource' : 'help.resource')}
              help={
                <FormHelpDialogText title={t('fields.resource')} triggerLabel={t('help.open')}>
                  {t(scopeKind === 'platform' ? 'help.platformResource' : 'help.resource')}
                </FormHelpDialogText>
              }
              required
              error={fieldErrors.resource}
              variant="underline"
            >
              {scopeKind === 'platform' ? (
                <div className="flex h-10 items-center">
                  <Badge variant="outline" className="font-mono">
                    platform
                  </Badge>
                </div>
              ) : (
                <>
                  <Select
                    value={isCustomResource ? CUSTOM_OPTION : resource}
                    onValueChange={(value) => {
                      if (value === null) return;
                      if (value === CUSTOM_OPTION) {
                        setResource('');
                        setIsCustomResource(true);
                        updateFormValues({ resource: '' });
                        return;
                      }
                      setResource(value);
                      setIsCustomResource(false);
                      updateFormValues({ resource: value });
                    }}
                    disabled={isPending || !scopeKind}
                  >
                    <SelectTrigger
                      id="permission-resource"
                      className="h-10 w-full"
                      aria-invalid={Boolean(fieldErrors.resource)}
                    >
                      <SelectValue placeholder={t('fields.selectResource')} />
                    </SelectTrigger>
                    <SelectContent>
                      {ORGANIZATION_RESOURCES.map((item) => (
                        <SelectItem key={item} value={item}>
                          <span className="font-mono">{item}</span>
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_OPTION}>{t('fields.customOption')}</SelectItem>
                    </SelectContent>
                  </Select>
                  {isCustomResource && (
                    <Input
                      id="permission-custom-resource"
                      value={resource}
                      onChange={(event) => {
                        const value = event.target.value.toLowerCase();
                        setResource(value);
                        updateFormValues({ resource: value });
                      }}
                      maxLength={80}
                      disabled={isPending || !scopeKind}
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={Boolean(fieldErrors.resource)}
                      className="mt-2 h-10 font-mono"
                      placeholder={t('fields.customResource')}
                    />
                  )}
                </>
              )}
            </FormField>

            <FormField
              id="permission-action"
              label={t('fields.action')}
              description={actionHelp}
              help={
                <FormHelpDialogText title={t('fields.action')} triggerLabel={t('help.open')}>
                  {actionHelp}
                </FormHelpDialogText>
              }
              required
              error={fieldErrors.action}
              variant="underline"
            >
              <>
                <Select
                  value={isCustomAction ? CUSTOM_OPTION : action}
                  onValueChange={(value) => {
                    if (value === null) return;
                    if (value === CUSTOM_OPTION) {
                      setAction('');
                      setIsCustomAction(true);
                      updateFormValues({ action: '' });
                      return;
                    }
                    setAction(value);
                    setIsCustomAction(false);
                    updateFormValues({ action: value });
                  }}
                  disabled={isPending || !scopeKind || (!resource && scopeKind !== 'platform')}
                >
                  <SelectTrigger
                    id="permission-action"
                    className="h-10 w-full"
                    aria-invalid={Boolean(fieldErrors.action)}
                  >
                    <SelectValue placeholder={t('fields.selectAction')} />
                  </SelectTrigger>
                  <SelectContent>
                    {actionOptions.map((item) => (
                      <SelectItem key={item} value={item}>
                        <span className="font-mono">{item}</span>
                      </SelectItem>
                    ))}
                    <SelectItem value={CUSTOM_OPTION}>{t('fields.customOption')}</SelectItem>
                  </SelectContent>
                </Select>
                {isCustomAction && (
                  <Input
                    id="permission-custom-action"
                    value={action}
                    onChange={(event) => {
                      const value = event.target.value.toLowerCase();
                      setAction(value);
                      updateFormValues({ action: value });
                    }}
                    maxLength={80}
                    disabled={isPending || !scopeKind}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={Boolean(fieldErrors.action)}
                    className="mt-2 h-10 font-mono"
                    placeholder={t('fields.customAction')}
                  />
                )}
              </>
            </FormField>
          </>
        )}

        <FormField
          id="permission-code"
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
          <div
            aria-invalid={Boolean(fieldErrors.code)}
            className="border-input flex min-h-10 items-center overflow-hidden border-b px-3"
          >
            <code className="text-primary w-full break-all font-mono text-base font-semibold">
              {!isEdit &&
              (!scopeKind || (!resourceCode && scopeKind !== 'platform') || !action.trim())
                ? t('fields.codePreview')
                : code}
            </code>
          </div>
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('sections.description')}
        </h3>
        <FormField
          id="permission-description"
          label={t('fields.description')}
          description={t('help.description')}
          help={
            <FormHelpDialogText title={t('fields.description')} triggerLabel={t('help.open')}>
              {t('help.description')}
            </FormHelpDialogText>
          }
          required
          error={fieldErrors.description}
          variant="underline"
        >
          <Textarea
            id="permission-description"
            value={description}
            onChange={(event) => {
              const value = event.target.value;
              setDescription(value);
              updateFormValues({ description: value });
            }}
            maxLength={500}
            rows={5}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.description)}
          />
        </FormField>
      </section>

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 mt-auto flex flex-wrap justify-end gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isPending}
          aria-busy={isPending || undefined}
          className="gap-2"
        >
          {isPending ? (
            <Spinner size="sm" ariaLabel={t('actions.saving')} />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden="true" />
          )}
          {isPending ? t('actions.saving') : t(isEdit ? 'actions.save' : 'actions.create')}
        </Button>
      </footer>
    </form>
  );
}

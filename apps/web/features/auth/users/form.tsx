'use client';

/**
 * Formulaire dédié aux opérations autorisées sur un compte utilisateur.
 *
 * Le mode `profile` modifie uniquement le nom et la langue, conformément au
 * contrat `UpdateUserRequest`. Le mode `status` utilise l’endpoint de
 * transition et exige un motif d’audit; le mode `anonymize` demande un motif,
 * une confirmation explicite et appelle l’endpoint irréversible dédié.
 * La ressource est relue par identifiant avant d’afficher un formulaire, et
 * les actions invalident les listes et détails TanStack Query après succès.
 *
 * L’avatar est présenté dans le formulaire mais reste en lecture seule :
 * l’API de modification de profil n’accepte aucun champ d’image.
 *
 * Dépend de React, Zod, `next-intl`, les contrats OpenAPI, les composants
 * de formulaire partagés, les hooks utilisateur et l’API plateforme.
 *
 * Utilisé par le registre central `features/auth/overlay/registry.tsx`.
 */

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  PlatformUsersControllerAnonymizeBody,
  PlatformUsersControllerChangeStatusBody,
  PlatformUsersControllerGetResponse,
  PlatformUsersControllerUpdateBody,
} from '@workspace/contracts';
import {
  Cancel01Icon,
  FloppyDiskIcon,
  Loading03Icon,
  Shield01Icon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert, AlertDescription } from '@workspace/ui/components/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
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
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import { Link } from '@/i18n/navigation';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormHelpDialogText } from '@/components/form/form-help';
import { StatusBadge } from '@/components/common/status-badge';
import { getLocalePresentation } from '@/components/tables/factory';
import { usePlatformUser } from '@/features/auth/hooks/platform/use-users';
import { platformUsersApi } from '@/features/auth/users/api';
import type { PlatformUserStatus } from '@/features/auth/users/table/types';
import { routing, type Locale } from '@/i18n/routing';
import { adminPaths } from '@/lib/constants/routes';
import { authKeys } from '@/lib/state/query-keys';
import { getErrorMessage } from '@/lib/utils';

type UserFormView = 'profile' | 'status' | 'anonymize';
type StatusTarget = PlatformUsersControllerChangeStatusBody['status'];

/**
 * Charge l’utilisateur puis affiche son formulaire spécialisé dans l’overlay.
 *
 * @param props Mode d’overlay, identifiant, vue demandée et callbacks.
 * @returns Formulaire prêt à modifier, état de chargement ou erreur explicite.
 */
export function UsersForm({
  mode,
  id,
  formView,
  onCancel,
  onSuccess,
}: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('auth.platformUsers.table');
  const query = usePlatformUser(id ?? '');

  if (mode !== 'edit' || !id) {
    return <ErrorState error={t('actionForms.createUnavailable')} retryable={false} />;
  }

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('page.retry')}
      />
    );
  }

  if (query.data.status === 'anonymized') {
    return <ErrorState error={t('detail.anonymizedReadOnly')} retryable={false} />;
  }

  return (
    <UsersFormBody
      key={`${query.data.id}:${formView ?? 'profile'}`}
      user={query.data}
      formView={formView}
      onCancel={onCancel}
      onSuccess={onSuccess}
    />
  );
}

/**
 * Gère les valeurs contrôlées, les validations et la mutation adaptée à la vue.
 *
 * @param props Compte chargé et callbacks de fermeture après annulation/succès.
 * @returns Un formulaire monopage avec actions persistantes en bas.
 */
function UsersFormBody({
  user,
  formView,
  onCancel,
  onSuccess,
}: {
  user: PlatformUsersControllerGetResponse;
  formView?: string;
  onCancel: () => void;
  onSuccess: () => void;
}): React.JSX.Element {
  const t = useTranslations('auth.platformUsers.table');
  const statusT = useTranslations('statuses');
  const interfaceLocale = useLocale() as Locale;
  const queryClient = useQueryClient();
  const view: UserFormView =
    formView === 'status' || formView === 'anonymize' ? formView : 'profile';
  const isPendingProfile = useMutation({
    mutationFn: (body: PlatformUsersControllerUpdateBody) => platformUsersApi.update(user.id, body),
  });
  const changeStatus = useMutation({
    mutationFn: (body: PlatformUsersControllerChangeStatusBody) =>
      platformUsersApi.changeStatus(user.id, body),
  });
  const anonymize = useMutation({
    mutationFn: (body: PlatformUsersControllerAnonymizeBody) =>
      platformUsersApi.anonymize(user.id, body),
  });
  const isPending = isPendingProfile.isPending || changeStatus.isPending || anonymize.isPending;
  const [fullName, setFullName] = React.useState(user.fullName);
  const [preferredLocale, setPreferredLocale] = React.useState(user.locale);
  const [targetStatus, setTargetStatus] = React.useState<StatusTarget | ''>('');
  const [reason, setReason] = React.useState('');
  const [confirmed, setConfirmed] = React.useState(false);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const hasAttemptedSubmit = React.useRef(false);
  const allowedTargets = getAllowedStatusTargets(user.status);
  const language = getLocalePresentation(user.locale, interfaceLocale);
  const preferredLanguage = getLocalePresentation(preferredLocale, interfaceLocale);

  const getValidationError = (values: {
    fullName: string;
    preferredLocale: string;
    targetStatus: StatusTarget | '';
    reason: string;
    confirmed: boolean;
  }) => {
    if (view === 'profile') {
      const parsed = z
        .object({
          fullName: z.string().trim().min(2).max(200),
          locale: z
            .string()
            .refine((value) =>
              routing.locales.some((supportedLocale) => supportedLocale === value),
            ),
        })
        .safeParse({ fullName: values.fullName, locale: values.preferredLocale });
      if (parsed.success) return null;
      const invalidField = parsed.error.issues[0]?.path[0];
      return invalidField === 'locale'
        ? t('validation.locale')
        : values.fullName.trim().length < 2
          ? t('validation.fullNameMin')
          : t('validation.fullNameMax');
    }

    if (view === 'status') {
      if (!values.targetStatus || !allowedTargets.includes(values.targetStatus)) {
        return t('actionForms.statusPlaceholder');
      }
      if (values.reason.trim().length < 3) {
        return t('actionForms.reasonLength', { count: 3 });
      }
      return null;
    }

    if (!values.confirmed) return t('actionForms.anonymize.confirmationRequired');
    if (values.reason.trim().length < 10) {
      return t('actionForms.reasonLength', { count: 10 });
    }
    return null;
  };

  const updateValidationError = (
    changes: Partial<{
      fullName: string;
      preferredLocale: string;
      targetStatus: StatusTarget | '';
      reason: string;
      confirmed: boolean;
    }>,
  ) => {
    if (!hasAttemptedSubmit.current) {
      setFieldError(null);
      return;
    }
    setFieldError(
      getValidationError({
        fullName,
        preferredLocale,
        targetStatus,
        reason,
        confirmed,
        ...changes,
      }),
    );
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    const validationError = getValidationError({
      fullName,
      preferredLocale,
      targetStatus,
      reason,
      confirmed,
    });
    setFieldError(validationError);
    if (validationError) {
      hasAttemptedSubmit.current = true;
      return;
    }

    try {
      if (view === 'profile') {
        const parsed = z
          .object({
            fullName: z.string().trim().min(2).max(200),
            locale: z
              .string()
              .refine((value) =>
                routing.locales.some((supportedLocale) => supportedLocale === value),
              ),
          })
          .safeParse({ fullName, locale: preferredLocale });

        if (!parsed.success) return;

        await isPendingProfile.mutateAsync(parsed.data);
      } else if (view === 'status') {
        if (!targetStatus || !allowedTargets.includes(targetStatus)) return;
        await changeStatus.mutateAsync({ status: targetStatus, reason: reason.trim() });
      } else {
        if (!confirmed) return;
        await anonymize.mutateAsync({ reason: reason.trim() });
      }

      await queryClient.invalidateQueries({ queryKey: authKeys.users.all() });
      onSuccess();
    } catch (error) {
      setSubmitError(getErrorMessage(error, t('actionForms.submitError')));
    }
  };

  const formTitle =
    view === 'status'
      ? t('actionForms.status.title')
      : view === 'anonymize'
        ? t('actionForms.anonymize.title')
        : t('actionForms.edit.title');
  const formDescription =
    view === 'status'
      ? t('actionForms.status.description', { name: user.fullName })
      : view === 'anonymize'
        ? t('actionForms.anonymize.description', { name: user.fullName })
        : t('actionForms.edit.description', { name: user.fullName });
  const submitLabel =
    view === 'status'
      ? t('actionForms.applyStatus')
      : view === 'anonymize'
        ? t('actionForms.anonymize.confirm')
        : t('actionForms.save');
  const submitIcon =
    view === 'anonymize' ? UserRemove01Icon : view === 'status' ? Shield01Icon : FloppyDiskIcon;

  return (
    <form className="flex min-h-full min-w-0 flex-col gap-6" noValidate onSubmit={submit}>
      <header className="flex min-w-0 items-center gap-3 rounded-md border p-4">
        <Avatar className="size-12 shrink-0 rounded-full">
          <AvatarImage
            src={user.avatarUrl ?? undefined}
            alt={user.fullName}
            className="rounded-full object-cover"
          />
          <AvatarFallback className="rounded-full text-sm font-semibold">
            {getInitials(user.fullName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{formTitle}</h2>
          <p className="text-muted-foreground mt-1 text-xs">{formDescription}</p>
        </div>
      </header>

      {(submitError || (fieldError && !(view === 'anonymize' && !confirmed))) && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{submitError ?? fieldError}</AlertDescription>
        </Alert>
      )}

      {view === 'profile' && (
        <section className="space-y-4">
          <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            {t('detail.sections.identity')}
          </h3>
          <FormField
            id="platform-user-full-name"
            label={t('actionForms.fields.fullName')}
            description={t('actionForms.fullNameHelp')}
            help={
              <FormHelpDialogText
                title={t('actionForms.fields.fullName')}
                triggerLabel={t('actionForms.helpTrigger', {
                  field: t('actionForms.fields.fullName'),
                })}
                description={t('actionForms.fullNameHelp')}
              />
            }
            required
            error={fieldError && fullName.trim().length < 2 ? fieldError : undefined}
            variant="underline"
          >
            <Input
              id="platform-user-full-name"
              autoComplete="name"
              minLength={2}
              maxLength={200}
              required
              value={fullName}
              onChange={(event) => {
                const value = event.target.value;
                setFullName(value);
                updateValidationError({ fullName: value });
              }}
              disabled={isPending}
              className="h-10"
            />
          </FormField>
          <FormField
            id="platform-user-locale"
            label={t('actionForms.fields.locale')}
            description={t('actionForms.localeHelp')}
            help={
              <FormHelpDialogText
                title={t('actionForms.fields.locale')}
                triggerLabel={t('actionForms.helpTrigger', {
                  field: t('actionForms.fields.locale'),
                })}
                description={t('actionForms.localeHelp')}
              />
            }
            required
            variant="underline"
          >
            <Select
              value={preferredLocale}
              onValueChange={(value) => {
                const nextLocale = routing.locales.find((supported) => supported === value);
                if (nextLocale) setPreferredLocale(nextLocale);
                if (nextLocale) updateValidationError({ preferredLocale: nextLocale });
              }}
              disabled={isPending}
            >
              <SelectTrigger id="platform-user-locale" className="h-10 w-full">
                <SelectValue>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    {preferredLanguage.flag && (
                      <span aria-hidden="true">{preferredLanguage.flag}</span>
                    )}
                    <span className="truncate">{preferredLanguage.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {routing.locales.map((supportedLocale) => {
                  const presentation = getLocalePresentation(supportedLocale, interfaceLocale);
                  return (
                    <SelectItem key={supportedLocale} value={supportedLocale}>
                      <span className="inline-flex items-center gap-2">
                        {presentation.flag && <span aria-hidden="true">{presentation.flag}</span>}
                        <span>{presentation.label}</span>
                        <code className="text-muted-foreground font-mono text-xs">
                          {supportedLocale}
                        </code>
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </FormField>
          <div className="text-muted-foreground text-xs">
            {language.flag && <span aria-hidden="true">{language.flag} </span>}
            {t('actionForms.localeHelp')}
          </div>
          <Alert>
            <AlertDescription>
              <div className="space-y-2">
                <p>{t('actionForms.profileScope.description')}</p>
                <p>{t('actionForms.profileScope.roles')}</p>
                <Link
                  href={adminPaths.grants}
                  className="text-foreground underline underline-offset-4"
                >
                  {t('actionForms.profileScope.roleLink')}
                </Link>
                <p>{t('actionForms.profileScope.contact')}</p>
              </div>
            </AlertDescription>
          </Alert>
        </section>
      )}

      {view === 'status' && (
        <section className="space-y-4">
          <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            {t('actionForms.status.title')}
          </h3>
          <div className="bg-muted/20 rounded-lg border p-3">
            <span className="text-muted-foreground mr-2 text-xs">{t('columns.status')}</span>
            <StatusBadge status={user.status} />
          </div>
          <FormField
            id="platform-user-status"
            label={t('actionForms.fields.status')}
            description={t('actionForms.statusHelp', {
              current: statusT(user.status),
            })}
            help={
              <FormHelpDialogText
                title={t('actionForms.fields.status')}
                triggerLabel={t('actionForms.helpTrigger', {
                  field: t('actionForms.fields.status'),
                })}
                description={t('actionForms.statusHelp', { current: statusT(user.status) })}
              />
            }
            required
            error={fieldError && !targetStatus ? fieldError : undefined}
            variant="underline"
          >
            <Select
              value={targetStatus}
              onValueChange={(value) => {
                const nextStatus = allowedTargets.find((status) => status === value);
                if (nextStatus) setTargetStatus(nextStatus);
                if (nextStatus) updateValidationError({ targetStatus: nextStatus });
              }}
              disabled={isPending || allowedTargets.length === 0}
            >
              <SelectTrigger id="platform-user-status" className="h-10 w-full">
                <SelectValue placeholder={t('actionForms.statusPlaceholder')}>
                  {targetStatus ? statusT(targetStatus) : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {allowedTargets.map((status) => (
                  <SelectItem key={status} value={status}>
                    {statusT(status)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <ReasonField
            id="platform-user-status-reason"
            label={t('actionForms.fields.reason')}
            value={reason}
            placeholder={t('actionForms.statusReasonPlaceholder')}
            description={t('actionForms.reasonHelp')}
            minLength={3}
            disabled={isPending}
            onChange={(value) => {
              setReason(value);
              updateValidationError({ reason: value });
            }}
          />
        </section>
      )}

      {view === 'anonymize' && (
        <section className="space-y-4">
          <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            {t('actionForms.anonymize.title')}
          </h3>
          <Alert
            variant="destructive"
            className="border-destructive/50 bg-destructive/10 rounded-md p-3"
            role="alert"
          >
            <AlertDescription>{t('actionForms.anonymize.warning')}</AlertDescription>
          </Alert>
          <ReasonField
            id="platform-user-anonymize-reason"
            label={t('actionForms.fields.reason')}
            value={reason}
            placeholder={t('actionForms.anonymize.reasonPlaceholder')}
            description={t('actionForms.reasonHelp')}
            minLength={10}
            disabled={isPending}
            onChange={(value) => {
              setReason(value);
              updateValidationError({ reason: value });
            }}
          />
          <BooleanSetting
            id="platform-user-anonymize-confirmation"
            control="checkbox"
            label={t('actionForms.anonymize.acknowledge')}
            checked={confirmed}
            onCheckedChange={(value) => {
              setConfirmed(value);
              updateValidationError({ confirmed: value });
            }}
            disabled={isPending}
            error={fieldError && !confirmed ? fieldError : undefined}
          />
        </section>
      )}

      {view === 'status' && allowedTargets.length === 0 && (
        <Alert role="status">
          <AlertDescription>{t('actionForms.statusUnavailable')}</AlertDescription>
        </Alert>
      )}

      <div className="border-border/70 bg-background/95 sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
          className="h-10 min-w-28 gap-2"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
          {t('actionForms.cancel')}
        </Button>
        <Button
          type="submit"
          variant={view === 'anonymize' ? 'destructive' : 'default'}
          disabled={
            isPending ||
            (view === 'status' && allowedTargets.length === 0) ||
            (view === 'anonymize' && (user.status === 'anonymized' || !confirmed))
          }
          className="h-10 min-w-28 gap-2"
        >
          <HugeiconsIcon
            icon={isPending ? Loading03Icon : submitIcon}
            className={isPending ? 'size-4 motion-safe:animate-spin' : 'size-4'}
            aria-hidden="true"
          />
          {isPending ? t('actionForms.submitting') : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/**
 * Affiche une saisie de motif d’audit avec libellé, aide et limite visible.
 */
function ReasonField({
  id,
  label,
  value,
  placeholder,
  description,
  minLength,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  description: string;
  minLength: number;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('auth.platformUsers.table');
  return (
    <FormField
      id={id}
      label={label}
      description={description}
      help={
        <FormHelpDialogText
          title={label}
          triggerLabel={t('actionForms.helpTrigger', { field: label })}
          description={description}
        />
      }
      required
      variant="underline"
    >
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        minLength={minLength}
        maxLength={2000}
        required
        disabled={disabled}
        className="min-h-24"
      />
    </FormField>
  );
}

/**
 * Retourne uniquement les transitions proposées par le contrat API et la
 * machine d’état utilisée jusque-là par le panneau utilisateur.
 */
function getAllowedStatusTargets(current: PlatformUserStatus): StatusTarget[] {
  switch (current) {
    case 'pending_verification':
      return ['active', 'locked', 'disabled'];
    case 'active':
      return ['locked', 'disabled'];
    case 'locked':
      return ['active', 'disabled'];
    case 'disabled':
      return ['active'];
    case 'anonymized':
      return [];
  }
}

/**
 * Produit des initiales lisibles lorsque le compte n’a pas d’avatar.
 */
function getInitials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase();
}

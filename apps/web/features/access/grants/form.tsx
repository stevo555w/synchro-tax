'use client';

/**
 * @description **Formulaires d’attribution et de révocation d’un rôle
 * plateforme** dans l’overlay Access.
 *
 * **Attribution** — recherche dans les comptes actifs, permet de choisir
 * un rôle système de portée plateforme et exige un motif. Les résultats
 * utilisateurs sont limités à 50 par requête; la recherche est transmise
 * au backend. Le cas d’usage serveur valide les références et orchestre
 * l’attribution et son audit.
 *
 * **Révocation** — le mode `edit` n’accepte que `formView="revoke"`.
 * L’attribution est relue par UUID; une attribution déjà révoquée reste en
 * lecture seule. Le motif, obligatoire (5–500 caractères après trim), est
 * transmis à l’événement d’audit; il n’est pas stocké dans la ligne.
 *
 * **Validation** — UUID pour l’utilisateur et le rôle; motif trim de
 * 5–500 caractères en création comme en révocation. Les champs de sélection
 * limitent les choix au catalogue actif chargé; le serveur vérifie de
 * nouveau l’existence, l’état actif de l’utilisateur et la portée du rôle.
 *
 * **États et erreurs** — erreurs de chargement avec reprise; erreurs de
 * recherche utilisateurs avec nouvelle tentative; états de chargement des
 * catalogues; erreurs de mutation normalisées dans `FormAlert`. Une
 * mutation en cours bloque les soumissions et l’abandon du formulaire.
 *
 * **Audit et sécurité** — la création/révocation est réservée à un rôle
 * plateforme actif. L’interface ne remplace pas le `PlatformRoleGuard`,
 * les validations de l’API ni l’orchestration `AssignPlatformRoleUseCase`.
 *
 * **Présentation** — les champs soulignés sont regroupés par utilisateur,
 * accès et audit, avec aide contextuelle et actions persistantes.
 *
 * **Traductions** — `admin.accessControl.resources.grants.form`,
 * `admin.accessControl.tables.roles.values` et les erreurs API partagées.
 *
 * **Dépend de** : React, `next-intl`, Zod, `Button`, `Input`, `Select`,
 * `Textarea`, `ErrorState`, `FormField`, `FormAlert`,
 * `LoadingState`, `ResourceFormProps`, `useUsers`,
 * `usePlatformUser`, les hooks Grants/Roles et `toApiError`.
 *
 * **Utilisé par** : `features/access/overlay/registry.tsx` en modes
 * `create` et `edit`.
 */

import * as React from 'react';
import { Cancel01Icon, Key01Icon, UserRemove01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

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
import { Spinner } from '@/components/common/loading';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { usePlatformUser, useUsers } from '@/features/auth/hooks/platform/use-users';
import { useCreateGrant, useGrant, useRevokeGrant, useSystemRoles } from '@/features/access/hooks';
import { useEnabledCountries } from '@/features/reference/hooks';
import { toApiError } from '@/lib/api/errors';
import { getLocalizedCountryName } from '@/lib/utils/country';

/**
 * Choisit le parcours de création ou de révocation selon le mode de
 * l’overlay, charge l’attribution en édition et vérifie qu’elle est encore
 * active avant d’ouvrir le formulaire de révocation.
 *
 * @param props Mode, UUID, vue spécialisée et callbacks d’overlay.
 * @returns Formulaire d’attribution/révocation ou état de lecture explicite.
 */
export function GrantsForm({
  mode,
  id,
  formView,
  onSuccess,
  onCancel,
}: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.grants.form');
  const isRevoke = mode === 'edit' && formView === 'revoke';
  const grant = useGrant(id ?? '', { enabled: isRevoke && Boolean(id) });

  if (mode === 'edit' && !isRevoke) {
    return <ErrorState error={t('editUnavailable')} retryable={false} />;
  }

  if (isRevoke && !id) {
    return <ErrorState error={t('missingId')} retryable={false} />;
  }

  if (isRevoke && grant.isPending) {
    return (
      <LoadingState variant="centered" label={t('loading')} description={t('revokeDescription')} />
    );
  }

  if (isRevoke && (grant.isError || !grant.data)) {
    return (
      <ErrorState
        error={grant.error ?? new Error(t('loadError'))}
        onRetry={() => void grant.refetch()}
        isPending={grant.isFetching}
      />
    );
  }

  if (isRevoke && grant.data?.revokedAt) {
    return <ErrorState error={t('alreadyRevoked')} retryable={false} />;
  }

  if (isRevoke && grant.data) {
    return (
      <RevokeGrantForm
        key={grant.data.id}
        grantId={grant.data.id}
        onSuccess={onSuccess}
        onCancel={onCancel}
      />
    );
  }

  return <CreateGrantForm onSuccess={onSuccess} onCancel={onCancel} />;
}

/**
 * Callbacks de cycle de vie communs aux formulaires Grant.
 */
interface GrantFormBodyProps {
  /** Ferme ou actualise l’overlay après une mutation réussie. */
  onSuccess: () => void;
  /** Abandonne le brouillon sans envoyer de requête. */
  onCancel: () => void;
}

/**
 * Recherche les références disponibles, valide le motif et crée une
 * attribution de rôle plateforme.
 *
 * La recherche utilisateur est transmise au backend et la liste affichée
 * ne contient que des comptes actifs. Les rôles proviennent du catalogue
 * système et sont filtrés à `scopeKind=platform`.
 *
 * @param props Callbacks de réussite et d’annulation.
 * @returns Formulaire contrôlé avec recherche, sélecteurs et validation.
 */
function CreateGrantForm({ onSuccess, onCancel }: GrantFormBodyProps): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.grants.form');
  const tRoles = useTranslations('admin.accessControl.tables.roles');
  const locale = useLocale();
  const [userSearch, setUserSearch] = React.useState('');
  const [userId, setUserId] = React.useState('');
  const [roleId, setRoleId] = React.useState('');
  const [taxScopeCountryCode, setTaxScopeCountryCode] = React.useState('__global__');
  const [reason, setReason] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const hasAttemptedSubmit = React.useRef(false);
  const users = useUsers({
    limit: 50,
    status: 'active',
    roleScopeKind: 'none',
    ...(userSearch.trim() ? { search: userSearch.trim() } : {}),
  });
  const selectedUser = usePlatformUser(userId);
  const systemRoles = useSystemRoles();
  const createGrant = useCreateGrant();
  const platformRoles = (systemRoles.data ?? []).filter((role) => role.scopeKind === 'platform');
  const selectedRole = platformRoles.find((role) => role.id === roleId);
  const isRulesValidator = selectedRole?.code === 'rules_validator';
  const taxCountries = useEnabledCountries({ enabled: isRulesValidator });
  const taxCountryOptions = taxCountries.data ?? [];

  const getFieldErrors = (values: {
    userId: string;
    roleId: string;
    taxScopeCountryCode: string;
    reason: string;
  }) => {
    if (
      selectedUser.data?.id === values.userId &&
      (selectedUser.data.platformRoles.length > 0 || selectedUser.data.organizationRoles.length > 0)
    ) {
      return { userId: t('validation.userHasRole') };
    }

    const schema = z.object({
      userId: z.uuid(t('validation.userRequired')),
      roleId: z.uuid(t('validation.roleRequired')),
      reason: z
        .string()
        .trim()
        .min(5, t('validation.reasonMin'))
        .max(500, t('validation.reasonMax')),
    });
    const result = schema.safeParse(values);
    const errors: Record<string, string> = {};
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !errors[key]) errors[key] = issue.message;
      }
    }

    if (
      platformRoles.find((role) => role.id === values.roleId)?.code === 'rules_validator' &&
      values.taxScopeCountryCode !== '__global__' &&
      !taxCountryOptions.some((country) => country.code === values.taxScopeCountryCode)
    ) {
      errors.taxScopeCountryCode = t('validation.taxScopeCountry');
    }
    return errors;
  };

  const updateFormValues = (
    changes: Partial<{
      userId: string;
      roleId: string;
      taxScopeCountryCode: string;
      reason: string;
    }>,
  ) => {
    if (!hasAttemptedSubmit.current) return;
    setFieldErrors({ userId, roleId, taxScopeCountryCode, reason, ...changes });
  };

  /**
   * Valide les UUID et le motif avant de transmettre le DTO au backend.
   *
   * @param event Événement submit du formulaire d’attribution.
   * @returns Rien; les erreurs sont affichées sans requête ou la mutation
   *   appelle `onSuccess` après création effective.
   */
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    createGrant.reset();

    const nextErrors = getFieldErrors({ userId, roleId, taxScopeCountryCode, reason });
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      hasAttemptedSubmit.current = true;
      return;
    }

    createGrant.mutate(
      {
        userId,
        roleId,
        reason: reason.trim(),
        ...(isRulesValidator
          ? {
              taxScopeCountryCode:
                taxScopeCountryCode === '__global__' ? null : taxScopeCountryCode,
            }
          : {}),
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
        <h2 className="text-base font-semibold">{t('createTitle')}</h2>
        <p className="text-muted-foreground text-sm">{t('createDescription')}</p>
      </header>

      <FormAlert alert={createGrant.error ? toApiError(createGrant.error) : null} />

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('sections.principal')}
        </h3>
        <FormField
          id="grant-user-search"
          label={t('fields.userSearch')}
          description={t('help.userSearch')}
          help={
            <FormHelpDialogText title={t('fields.userSearch')} triggerLabel={t('help.open')}>
              {t('help.userSearch')}
            </FormHelpDialogText>
          }
          error={users.isError ? t('usersLoadError') : undefined}
          variant="underline"
        >
          <Input
            id="grant-user-search"
            value={userSearch}
            onChange={(event) => setUserSearch(event.target.value)}
            placeholder={t('fields.userSearchPlaceholder')}
            maxLength={100}
            disabled={createGrant.isPending}
            autoComplete="off"
            className="h-10"
          />
        </FormField>

        <FormField
          id="grant-user"
          label={t('fields.user')}
          description={t('help.user')}
          help={
            <FormHelpDialogText title={t('fields.user')} triggerLabel={t('help.open')}>
              {t('help.user')}
            </FormHelpDialogText>
          }
          required
          error={fieldErrors.userId}
          variant="underline"
        >
          <Select
            value={userId}
            onValueChange={(value) => {
              const nextUserId = value ?? '';
              setUserId(nextUserId);
              updateFormValues({ userId: nextUserId });
            }}
            disabled={createGrant.isPending || users.isPending || users.isError}
          >
            <SelectTrigger
              id="grant-user"
              className="h-10 w-full"
              aria-invalid={Boolean(fieldErrors.userId)}
            >
              <SelectValue placeholder={t('fields.selectUser')}>
                {userId
                  ? (users.data?.items?.find((user) => user.id === userId)?.fullName ??
                    selectedUser.data?.fullName ??
                    t('fields.selectedUserLoading'))
                  : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(users.data?.items ?? []).map((user) => (
                <SelectItem key={user.id} value={user.id}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{user.fullName}</span>
                    <span className="text-muted-foreground truncate text-xs">
                      {user.email ?? user.phoneE164 ?? t('noContact')}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {users.isPending && <p className="text-muted-foreground text-xs">{t('loadingUsers')}</p>}
          {users.isError && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void users.refetch()}
              disabled={users.isFetching}
              aria-busy={users.isFetching || undefined}
            >
              {users.isFetching && <Spinner size="sm" />}
              {users.isFetching ? t('loadingUsers') : t('retry')}
            </Button>
          )}
          {users.data?.items?.length === 0 && (
            <p className="text-muted-foreground text-xs">{t('noEligibleUsers')}</p>
          )}
          {userId && selectedUser.isError && (
            <ErrorState
              error={selectedUser.error}
              variant="compact"
              onRetry={() => void selectedUser.refetch()}
              isPending={selectedUser.isFetching}
            />
          )}
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('sections.access')}
        </h3>
        <FormField
          id="grant-role"
          label={t('fields.role')}
          description={t('help.role')}
          help={
            <FormHelpDialogText title={t('fields.role')} triggerLabel={t('help.open')}>
              {t('help.role')}
            </FormHelpDialogText>
          }
          required
          error={fieldErrors.roleId}
          variant="underline"
        >
          <Select
            value={roleId}
            onValueChange={(value) => {
              const nextRoleId = value ?? '';
              setRoleId(nextRoleId);
              setTaxScopeCountryCode('__global__');
              updateFormValues({ roleId: nextRoleId, taxScopeCountryCode: '__global__' });
            }}
            disabled={createGrant.isPending || systemRoles.isPending || systemRoles.isError}
          >
            <SelectTrigger
              id="grant-role"
              className="h-10 w-full"
              aria-invalid={Boolean(fieldErrors.roleId)}
            >
              <SelectValue placeholder={t('fields.selectRole')}>
                {platformRoles.find((role) => role.id === roleId)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {platformRoles.map((role) => (
                <SelectItem key={role.id} value={role.id}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{role.label}</span>
                    <code className="text-muted-foreground truncate text-xs">{role.code}</code>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {systemRoles.isPending && (
            <p className="text-muted-foreground text-xs">{t('loadingRoles')}</p>
          )}
          {systemRoles.isError && (
            <ErrorState
              error={systemRoles.error}
              variant="compact"
              onRetry={() => void systemRoles.refetch()}
              isPending={systemRoles.isFetching}
            />
          )}
          {systemRoles.data && platformRoles.length === 0 && (
            <p className="text-muted-foreground text-xs">{t('noPlatformRoles')}</p>
          )}
          {roleId && <p className="text-muted-foreground text-xs">{tRoles('values.platform')}</p>}
        </FormField>
        {isRulesValidator && (
          <>
            <FormField
              id="grant-tax-scope"
              label={t('fields.taxScope')}
              description={t('help.taxScope')}
              help={
                <FormHelpDialogText title={t('fields.taxScope')} triggerLabel={t('help.open')}>
                  {t('help.taxScope')}
                </FormHelpDialogText>
              }
              error={fieldErrors.taxScopeCountryCode}
              variant="underline"
            >
              <Select
                value={taxScopeCountryCode}
                onValueChange={(value) => {
                  const nextCountry = value ?? '__global__';
                  setTaxScopeCountryCode(nextCountry);
                  updateFormValues({ taxScopeCountryCode: nextCountry });
                }}
                disabled={createGrant.isPending || taxCountries.isPending || taxCountries.isError}
              >
                <SelectTrigger
                  id="grant-tax-scope"
                  className="h-10 w-full"
                  aria-invalid={Boolean(fieldErrors.taxScopeCountryCode)}
                >
                  <SelectValue placeholder={t('fields.taxScopeGlobal')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__global__">{t('fields.taxScopeGlobal')}</SelectItem>
                  {taxCountryOptions.map((country) => (
                    <SelectItem key={country.code} value={country.code}>
                      <span className="flex min-w-0 items-center gap-2">
                        <CountryLogo
                          countryCode={country.code}
                          logoUrl={country.logoUrl}
                          className="size-5"
                        />
                        <span className="truncate">
                          {getLocalizedCountryName(
                            country.code,
                            locale,
                            locale.startsWith('fr') ? country.nameFr : country.nameEn,
                          )}
                        </span>
                        <code className="text-muted-foreground shrink-0 text-xs">
                          {country.code}
                        </code>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {taxCountries.isPending && (
                <p className="text-muted-foreground text-xs">{t('loadingTaxCountries')}</p>
              )}
              {taxCountries.isError && (
                <ErrorState
                  error={taxCountries.error}
                  variant="compact"
                  onRetry={() => void taxCountries.refetch()}
                  isPending={taxCountries.isFetching}
                />
              )}
            </FormField>
          </>
        )}
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('sections.audit')}
        </h3>
        <FormField
          id="grant-reason"
          label={t('fields.reason')}
          description={t('help.grantReason')}
          help={
            <FormHelpDialogText title={t('fields.reason')} triggerLabel={t('help.open')}>
              {t('help.grantReason')}
            </FormHelpDialogText>
          }
          required
          error={fieldErrors.reason}
          variant="underline"
        >
          <Textarea
            id="grant-reason"
            value={reason}
            onChange={(event) => {
              const nextReason = event.target.value;
              setReason(nextReason);
              updateFormValues({ reason: nextReason });
            }}
            maxLength={500}
            rows={5}
            disabled={createGrant.isPending}
            aria-invalid={Boolean(fieldErrors.reason)}
          />
        </FormField>
      </section>

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 mt-auto flex flex-wrap justify-end gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={createGrant.isPending}
          className="h-10 gap-2"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          className="h-10 gap-2"
          aria-busy={createGrant.isPending || undefined}
          disabled={
            createGrant.isPending ||
            users.isError ||
            systemRoles.isError ||
            users.isPending ||
            (Boolean(userId) && selectedUser.isPending) ||
            (Boolean(userId) && selectedUser.isError) ||
            systemRoles.isPending ||
            (isRulesValidator && (taxCountries.isPending || taxCountries.isError)) ||
            platformRoles.length === 0
          }
        >
          {createGrant.isPending ? (
            <Spinner size="sm" ariaLabel={t('actions.saving')} />
          ) : (
            <HugeiconsIcon icon={Key01Icon} className="size-4" aria-hidden />
          )}
          {createGrant.isPending ? t('actions.saving') : t('actions.create')}
        </Button>
      </footer>
    </form>
  );
}

/**
 * Valide le motif de révocation et déclenche la révocation sémantique de
 * l’attribution, sans supprimer son enregistrement historique.
 *
 * @param props UUID de l’attribution active et callbacks de l’overlay.
 * @returns Formulaire contrôlé de révocation avec erreurs métier visibles.
 */
function RevokeGrantForm({
  grantId,
  onSuccess,
  onCancel,
}: GrantFormBodyProps & { grantId: string }): React.JSX.Element {
  const t = useTranslations('admin.accessControl.resources.grants.form');
  const [reason, setReason] = React.useState('');
  const [fieldError, setFieldError] = React.useState('');
  const hasAttemptedSubmit = React.useRef(false);
  const revokeGrant = useRevokeGrant();

  const getReasonError = (value: string) => {
    const result = z
      .string()
      .trim()
      .min(5, t('validation.reasonMin'))
      .max(500, t('validation.reasonMax'))
      .safeParse(value);
    return result.success ? '' : (result.error.issues[0]?.message ?? t('validation.reasonMin'));
  };

  /**
   * Valide le motif obligatoire de 5 à 500 caractères et appelle l’API.
   *
   * @param event Événement submit du formulaire de révocation.
   * @returns Rien; les erreurs restent visibles ou `onSuccess` suit la
   *   réponse réussie de la mutation.
   */
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldError('');
    revokeGrant.reset();

    const result = z.string().trim().min(5).max(500).safeParse(reason);
    if (!result.success) {
      hasAttemptedSubmit.current = true;
      setFieldError(getReasonError(reason));
      return;
    }

    revokeGrant.mutate({ id: grantId, body: { reason: result.data } }, { onSuccess });
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full flex-col gap-8 overflow-x-hidden"
    >
      <header className="space-y-1">
        <h2 className="text-base font-semibold">{t('revokeTitle')}</h2>
        <p className="text-muted-foreground text-sm">{t('revokeDescription')}</p>
      </header>

      <FormAlert alert={revokeGrant.error ? toApiError(revokeGrant.error) : null} />

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('sections.audit')}
        </h3>
        <FormField
          id="grant-revocation-reason"
          label={t('fields.revocationReason')}
          description={t('help.revokeReason')}
          help={
            <FormHelpDialogText title={t('fields.revocationReason')} triggerLabel={t('help.open')}>
              {t('help.revokeReason')}
            </FormHelpDialogText>
          }
          required
          error={fieldError}
          variant="underline"
        >
          <Textarea
            id="grant-revocation-reason"
            value={reason}
            onChange={(event) => {
              const value = event.target.value;
              setReason(value);
              if (hasAttemptedSubmit.current) setFieldError(getReasonError(value));
            }}
            maxLength={500}
            rows={5}
            disabled={revokeGrant.isPending}
            aria-invalid={Boolean(fieldError)}
          />
        </FormField>
      </section>

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 mt-auto flex flex-wrap justify-end gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={revokeGrant.isPending}
          className="h-10 gap-2"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          variant="destructive"
          disabled={revokeGrant.isPending}
          aria-busy={revokeGrant.isPending || undefined}
          className="h-10 gap-2"
        >
          {revokeGrant.isPending ? (
            <Spinner size="sm" ariaLabel={t('actions.saving')} />
          ) : (
            <HugeiconsIcon icon={UserRemove01Icon} className="size-4" aria-hidden />
          )}
          {revokeGrant.isPending ? t('actions.saving') : t('actions.revoke')}
        </Button>
      </footer>
    </form>
  );
}

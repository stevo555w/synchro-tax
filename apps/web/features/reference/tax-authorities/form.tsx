'use client';

/**
 * Rôle : créer ou modifier une administration fiscale.
 *
 * Fonctionnement :
 *   - charge l’administration en mode édition et les pays actifs pour
 *     sélectionner sa juridiction;
 *   - affiche les pays avec drapeau, nom traduit et code ISO, sans exposer
 *     un code technique comme libellé isolé;
 *   - valide les champs, téléverse le logo dans le bucket métier dédié et
 *     envoie les URL facultatives sous forme de `null`;
 *   - supprime l’ancien logo uniquement après la réussite de la mutation.
 *
 * Cycle des images : un upload reste temporaire jusqu’à la sauvegarde; le
 * champ image le nettoie en cas de fermeture de l’overlay sans sauvegarde.
 *
 * États et erreurs : lecture, chargement des pays, envoi et téléversement
 * sont représentés explicitement. Les erreurs ne sont pas masquées.
 *
 * Dépend de : Zod, `next-intl`, contrats d’administration, hooks du
 * référentiel, `FormField`, `FormHelpDialogText`, `Select`, `ReferenceImageInput`,
 * `ErrorState` et `LoadingState`.
 *
 * Ressource modifiée : `tax_authorities`.
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */
import * as React from 'react';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { TaxAuthorityResponse, UpdateTaxAuthorityRequest } from '@workspace/contracts';
import { z } from 'zod';
import { useLocale, useTranslations } from 'next-intl';

import { ErrorState } from '@/components/common/error-state';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { UrlInput } from '@/components/form/url-input';
import { Spinner } from '@/components/common/loading';
import { ReferenceImageInput } from '@/features/reference/assets/reference-image-input';
import { deleteReferenceAsset, referenceAssetIdFromUrl } from '@/features/reference/assets/api';
import {
  useCreateTaxAuthority,
  useEnabledCountries,
  useTaxAuthority,
  useUpdateTaxAuthority,
} from '@/features/reference/hooks';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { toast } from '@workspace/ui/components/toast';

import { TAX_AUTHORITY_KINDS } from './table/types';

const authorityFormSchema = z.object({
  countryCode: z.string().length(2),
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/),
  name: z.string().trim().min(1).max(200),
  kind: z.enum(TAX_AUTHORITY_KINDS),
  logoUrl: z.string().trim().refine(isOptionalHttpsUrl),
  websiteUrl: z.string().trim().refine(isOptionalHttpsUrl),
});

function isOptionalHttpsUrl(value: string): boolean {
  if (!value) return true;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export interface TaxAuthoritiesFormProps {
  mode?: 'create' | 'edit';
  id?: string;
  initial?: TaxAuthorityResponse;
  onSuccess?: (authority?: TaxAuthorityResponse) => void;
  onCancel?: () => void;
}

/**
 * Charge l’administration en édition puis monte le formulaire contrôlé.
 *
 * @param props Mode, identifiant de ressource et callbacks de l’overlay.
 * @returns Formulaire ou état initial de chargement/erreur.
 */
export function TaxAuthoritiesForm(
  props: TaxAuthoritiesFormProps & Partial<ResourceFormProps>,
): React.JSX.Element {
  const tOverlay = useTranslations('admin.reference.overlay');
  const id = props.id ?? '';
  const query = useTaxAuthority(id, {
    enabled: props.mode === 'edit' && Boolean(id) && !props.initial,
  });

  if (props.mode === 'edit' && !props.initial) {
    if (!id) {
      return (
        <ErrorState error={tOverlay('details.loadError')} retryable={false} variant="compact" />
      );
    }
    if (query.isPending) {
      return (
        <LoadingState
          variant="centered"
          label={tOverlay('details.loading')}
          description={tOverlay('details.loadingDescription')}
        />
      );
    }
    if (query.isError || !query.data) {
      return (
        <ErrorState
          error={query.error ?? tOverlay('details.loadError')}
          title={tOverlay('details.notFound')}
          onRetry={() => void query.refetch()}
          isPending={query.isFetching}
          retryLabel={tOverlay('details.retry')}
        />
      );
    }
    return <TaxAuthoritiesFormBody key={query.data.id} {...props} initial={query.data} />;
  }

  return <TaxAuthoritiesFormBody {...props} initial={props.initial} />;
}

/**
 * Formulaire contrôlé de création ou modification d’une administration.
 *
 * @param props Administration chargée et callbacks de l’overlay.
 * @returns Champs validés, image du bucket dédié et actions fixes.
 */
function TaxAuthoritiesFormBody({
  initial,
  onSuccess,
  onCancel,
}: TaxAuthoritiesFormProps): React.JSX.Element {
  const t = useTranslations('admin.reference.taxAuthorities');
  const tOverlay = useTranslations('admin.reference.overlay');
  const locale = useLocale();
  const countries = useEnabledCountries();
  const createAuthority = useCreateTaxAuthority();
  const updateAuthority = useUpdateTaxAuthority();
  const uploadCommitRef = React.useRef<(() => void) | null>(null);
  const [values, setValues] = React.useState({
    countryCode: initial?.countryCode ?? '',
    code: initial?.code ?? '',
    name: initial?.name ?? '',
    kind: initial?.kind ?? ('tax' as (typeof TAX_AUTHORITY_KINDS)[number]),
    logoUrl: initial?.logoUrl ?? '',
    websiteUrl: initial?.websiteUrl ?? '',
  });
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<Error | null>(null);
  const [imageError, setImageError] = React.useState<Error | null>(null);
  const [isLogoUploading, setIsLogoUploading] = React.useState(false);
  const hasAttemptedSubmit = React.useRef(false);
  const isPending = createAuthority.isPending || updateAuthority.isPending;
  const canSubmit =
    (countries.isSuccess || Boolean(initial)) &&
    ((countries.data?.length ?? 0) > 0 || Boolean(initial)) &&
    !isPending;
  const setField = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => {
    const nextValues = { ...values, [key]: value };
    setValues(nextValues);
    if (hasAttemptedSubmit.current) {
      setValidationError(
        authorityFormSchema.safeParse(nextValues).success ? null : t('validation.invalidForm'),
      );
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = authorityFormSchema.safeParse(values);
    if (!parsed.success) {
      hasAttemptedSubmit.current = true;
      setValidationError(t('validation.invalidForm'));
      return;
    }
    setValidationError(null);
    setSubmitError(null);

    let authority: TaxAuthorityResponse;
    try {
      const request = {
        ...parsed.data,
        logoUrl: parsed.data.logoUrl || null,
        websiteUrl: parsed.data.websiteUrl || null,
      };
      authority = initial
        ? await updateAuthority.mutateAsync({
            id: initial.id,
            body: request satisfies UpdateTaxAuthorityRequest,
          })
        : await createAuthority.mutateAsync(request);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error
          : new Error(t(initial ? 'form.updateError' : 'form.submitError')),
      );
      return;
    }

    uploadCommitRef.current?.();
    const previousLogoId = referenceAssetIdFromUrl('tax-authorities', initial?.logoUrl);
    if (previousLogoId && initial?.logoUrl !== values.logoUrl) {
      try {
        await deleteReferenceAsset('tax-authorities', previousLogoId);
      } catch {
        toast.add({
          type: 'warning',
          description: tOverlay('image.cleanupWarning'),
        });
      }
    }
    onSuccess?.(authority);
  };

  const isBusy = isPending || isLogoUploading;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full min-w-0 flex-col gap-5 overflow-x-hidden"
    >
      {countries.isError && (
        <ErrorState
          error={countries.error}
          onRetry={() => void countries.refetch()}
          isPending={countries.isFetching}
          retryLabel={t('actions.retry')}
          variant="compact"
        />
      )}
      {countries.isSuccess && countries.data.length === 0 && !initial && (
        <ErrorState
          error={t('form.noCountries')}
          retryable={false}
          variant="compact"
          className="max-w-none"
        />
      )}

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('overlayForm.sections.identity')}
        </h3>
        <FormField
          id="tax-authority-country"
          label={t('form.country')}
          description={t('overlayForm.help.country')}
          required
          help={
            <FormHelpDialogText
              title={t('form.country')}
              description={t('overlayForm.help.country')}
            />
          }
          variant="underline"
        >
          <Select
            value={values.countryCode || undefined}
            onValueChange={(countryCode) => {
              if (countryCode) setField('countryCode', countryCode);
            }}
            disabled={
              (!countries.isSuccess && !initial) ||
              ((countries.data?.length ?? 0) === 0 && !initial) ||
              isBusy
            }
          >
            <SelectTrigger id="tax-authority-country" className="w-full">
              <SelectValue
                placeholder={
                  countries.isPending ? t('form.loadingCountries') : t('form.selectCountry')
                }
              >
                {values.countryCode ? (
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <CountryLogo
                      logoUrl={
                        countries.data?.find((country) => country.code === values.countryCode)
                          ?.logoUrl
                      }
                      className="size-5"
                    />
                    <span className="truncate">
                      {getLocalizedCountryName(
                        values.countryCode,
                        locale,
                        countries.data?.find((country) => country.code === values.countryCode)
                          ?.nameFr ?? values.countryCode,
                      )}
                    </span>
                  </span>
                ) : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {initial &&
                !countries.data?.some((country) => country.code === initial.countryCode) && (
                  <SelectItem value={initial.countryCode}>
                    <span className="inline-flex items-center gap-2">
                      <CountryLogo className="size-5" />
                      {initial.countryCode}
                    </span>
                  </SelectItem>
                )}
              {(countries.data ?? []).map((country) => (
                <SelectItem key={country.code} value={country.code}>
                  <span className="inline-flex items-center gap-2">
                    <CountryLogo logoUrl={country.logoUrl} className="size-5" />
                    {getLocalizedCountryName(
                      country.code,
                      locale,
                      locale.startsWith('fr') ? country.nameFr : country.nameEn,
                    )}{' '}
                    ({country.code})
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id="tax-authority-code"
          label={t('table.code')}
          description={t('overlayForm.help.code')}
          required
          help={
            <FormHelpDialogText title={t('table.code')} description={t('overlayForm.help.code')} />
          }
          variant="underline"
        >
          <Input
            id="tax-authority-code"
            value={values.code}
            onChange={(event) => setField('code', event.target.value.toLowerCase())}
            maxLength={40}
            pattern="[a-z0-9_]+"
            required
            autoComplete="off"
            disabled={isBusy}
          />
        </FormField>
        <FormField
          id="tax-authority-kind"
          label={t('table.kind')}
          description={t('overlayForm.help.kind')}
          help={
            <FormHelpDialogText title={t('table.kind')} description={t('overlayForm.help.kind')} />
          }
          variant="underline"
        >
          <Select
            value={values.kind}
            onValueChange={(kind) => {
              const selectedKind = TAX_AUTHORITY_KINDS.find((candidate) => candidate === kind);
              if (selectedKind) setField('kind', selectedKind);
            }}
            disabled={isBusy}
          >
            <SelectTrigger id="tax-authority-kind" className="w-full">
              <SelectValue>{t(`kinds.${values.kind}`)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {TAX_AUTHORITY_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(`kinds.${kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id="tax-authority-name"
          label={t('table.authority')}
          description={t('overlayForm.help.name')}
          required
          help={
            <FormHelpDialogText
              title={t('table.authority')}
              description={t('overlayForm.help.name')}
            />
          }
          variant="underline"
        >
          <Input
            id="tax-authority-name"
            value={values.name}
            onChange={(event) => setField('name', event.target.value)}
            maxLength={200}
            required
            disabled={isBusy}
          />
        </FormField>
        <FormField
          id="tax-authority-logo"
          label={t('form.logoUrl')}
          description={tOverlay('image.help')}
          help={
            <FormHelpDialogText title={t('form.logoUrl')} description={tOverlay('image.help')} />
          }
          variant="underline"
        >
          <ReferenceImageInput
            id="tax-authority-logo"
            resource="tax-authorities"
            imageUrl={values.logoUrl}
            onImageUrlChange={(logoUrl) => setField('logoUrl', logoUrl)}
            uploadCommitRef={uploadCommitRef}
            initials={values.code.slice(0, 2).toUpperCase()}
            variant="default"
            aspect="wide"
            objectFit="contain"
            previewBackgroundClassName="bg-white"
            disabled={isPending}
            onUploadStateChange={setIsLogoUploading}
            onError={(message) => setImageError(message ? new Error(message) : null)}
            labels={{
              upload: tOverlay('image.upload'),
              remove: tOverlay('image.remove'),
              replace: tOverlay('image.replace'),
              retry: tOverlay('image.retry'),
              cancel: tOverlay('image.cancel'),
            }}
          />
        </FormField>
        <FormField
          id="tax-authority-website"
          label={t('form.websiteUrl')}
          description={t('overlayForm.help.website')}
          help={
            <FormHelpDialogText
              title={t('form.websiteUrl')}
              description={t('overlayForm.help.website')}
            />
          }
          variant="underline"
        >
          <UrlInput
            id="tax-authority-website"
            value={values.websiteUrl}
            onChange={(value) => setField('websiteUrl', value)}
            placeholder="https://"
            disabled={isBusy}
          />
        </FormField>
      </section>

      {submitError && (
        <ErrorState
          error={submitError}
          retryable={false}
          variant="compact"
          className="max-w-none"
        />
      )}
      {imageError && (
        <ErrorState error={imageError} retryable={false} variant="compact" className="max-w-none" />
      )}
      {validationError && (
        <p role="alert" className="text-destructive text-sm">
          {validationError}
        </p>
      )}

      <div className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex justify-end gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isBusy}
            className="h-10"
          >
            <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
            {t('actions.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={!canSubmit || isBusy} className="h-10 gap-2">
          {isBusy && (
            <Spinner size="sm" ariaLabel={t(initial ? 'actions.saving' : 'actions.creating')} />
          )}
          {!isBusy && <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden="true" />}
          {isBusy
            ? t(initial ? 'actions.saving' : 'actions.creating')
            : t(initial ? 'actions.edit' : 'form.submit')}
        </Button>
      </div>
    </form>
  );
}

/**
 * Aide contextuelle propre aux champs d’une administration fiscale.
 *
 * @param props Libellé et description traduits du champ concerné.
 * @returns Bouton ouvrant une aide accessible en dialogue ou tiroir.
 */

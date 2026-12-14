'use client';

/**
 * Formulaire plateforme de création et de modification des types
 * d’obligations.
 *
 * Le formulaire collecte uniquement les métadonnées de référence : il ne
 * prétend ni qualifier juridiquement une obligation ni définir ses règles.
 * Il permet de choisir une portée globale ou un pays, puis limite la liste
 * des administrations à la juridiction choisie et présente leurs logos.
 * L’URL de source est validée en HTTPS; le code stable est immuable après
 * création. Les écritures passent par les opérations plateforme existantes
 * et conservent leurs erreurs réseau dans l’interface.
 *
 * Dépend de :
 *   - `@workspace/contracts` pour les bodies OpenAPI et la réponse ;
 *   - `features/tax/hooks` pour les mutations et la lecture plateforme ;
 *   - `features/reference/hooks` pour les pays et administrations ;
 *   - `ResourceFormProps` pour le cycle de vie de l’overlay ;
 *   - les composants communs de formulaire, chargement, erreur et avatar.
 *
 * Utilisé par le registre central `features/tax/overlay/registry.tsx`.
 */
import * as React from 'react';
import { z } from 'zod';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { ErrorState } from '@/components/common/error-state';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { UrlInput } from '@/components/form/url-input';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { LoadingState } from '@/components/layout/loading-state';
import { Spinner } from '@/components/common/loading';
import { ReferenceImageInput } from '@/features/reference/assets/reference-image-input';
import { useEnabledCountries, useTaxAuthoritiesByCountry } from '@/features/reference/hooks';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { Textarea } from '@workspace/ui/components/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';

import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import {
  useCreateTaxObligationType,
  useTaxObligationType,
  useUpdateTaxObligationType,
} from '../hooks';
import type {
  PlatformObligationTypesControllerCreateBody,
  PlatformObligationTypesControllerUpdateBody,
  TaxObligationTypeResponse,
} from '@workspace/contracts';
import { TAX_OBLIGATION_FREQUENCIES } from './table/types';

type FormValidationKey =
  | 'form.validation.codeRequired'
  | 'form.validation.codeFormat'
  | 'form.validation.labelRequired'
  | 'form.validation.labelTooLong'
  | 'form.validation.descriptionTooLong'
  | 'form.validation.logoUrl'
  | 'form.validation.sourceReferenceTooLong'
  | 'form.validation.sourceUrl'
  | 'form.validation.authorityRequiresCountry';

/**
 * Construit la validation locale du payload avant toute mutation réseau.
 *
 * @param t Traducteur limité aux messages de validation du formulaire.
 * @returns Schéma Zod des valeurs contrôlées et de leurs contraintes métier.
 */
function createFormSchema(t: (key: FormValidationKey) => string) {
  return z
    .object({
      code: z
        .string()
        .trim()
        .min(1, t('form.validation.codeRequired'))
        .max(60, t('form.validation.codeFormat'))
        .regex(/^[a-z0-9_]+$/, t('form.validation.codeFormat')),
      label: z
        .string()
        .trim()
        .min(1, t('form.validation.labelRequired'))
        .max(200, t('form.validation.labelTooLong')),
      description: z.string().trim().max(2000, t('form.validation.descriptionTooLong')),
      frequency: z.enum(TAX_OBLIGATION_FREQUENCIES),
      countryCode: z
        .string()
        .regex(/^[A-Z]{2}$/)
        .or(z.literal('')),
      authorityId: z.string().uuid().or(z.literal('')),
      logoUrl: z.string().trim().refine(isOptionalHttpsUrl, t('form.validation.logoUrl')),
      sourceReference: z.string().trim().max(500, t('form.validation.sourceReferenceTooLong')),
      sourceUrl: z.string().trim().refine(isOptionalHttpsUrl, t('form.validation.sourceUrl')),
      isActive: z.boolean(),
    })
    .superRefine((values, context) => {
      if (values.authorityId && !values.countryCode) {
        context.addIssue({
          code: 'custom',
          path: ['authorityId'],
          message: t('form.validation.authorityRequiresCountry'),
        });
      }
    });
}

/** Accepte un champ vide ou une URL HTTPS absolue valide. */
function isOptionalHttpsUrl(value: string): boolean {
  if (!value) return true;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

type FormValues = z.infer<ReturnType<typeof createFormSchema>>;
type FormFieldName = keyof FormValues;

const EMPTY_VALUES: FormValues = {
  code: '',
  label: '',
  description: '',
  frequency: 'monthly',
  countryCode: '',
  authorityId: '',
  logoUrl: '',
  sourceReference: '',
  sourceUrl: '',
  isActive: true,
};

/**
 * Associe chaque problème Zod au champ visible qui doit l’expliquer.
 *
 * @param error Erreur de validation complète produite par le schéma.
 * @returns Première erreur de chaque champ contrôlé.
 */
function getFormFieldErrors(error: z.ZodError): Partial<Record<FormFieldName, string>> {
  const fieldErrors: Partial<Record<FormFieldName, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      field === 'code' ||
      field === 'label' ||
      field === 'description' ||
      field === 'frequency' ||
      field === 'countryCode' ||
      field === 'authorityId' ||
      field === 'logoUrl' ||
      field === 'sourceReference' ||
      field === 'sourceUrl' ||
      field === 'isActive'
    ) {
      fieldErrors[field] ??= issue.message;
    }
  }
  return fieldErrors;
}

/**
 * Charge l’entrée en mode édition puis rend le formulaire contrôlé.
 *
 * @param props Mode de l’overlay, identifiant éventuel et callbacks.
 * @returns État de chargement/erreur ou formulaire d’édition/création.
 */
export function TaxObligationTypesForm({
  mode,
  id,
  onSuccess,
  onCancel,
}: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.tax.obligationTypes');
  const detail = useTaxObligationType(id ?? '', {
    enabled: mode === 'edit' && Boolean(id),
  });

  if (mode === 'edit' && !id) {
    return <ErrorState error={t('detail.notFound')} retryable={false} />;
  }
  if (mode === 'edit' && detail.isPending) {
    return <LoadingState variant="centered" label={t('page.loading')} />;
  }
  if (mode === 'edit' && (detail.isError || !detail.data)) {
    return (
      <ErrorState
        error={detail.error ?? t('detail.notFound')}
        onRetry={() => void detail.refetch()}
        isPending={detail.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  return (
    <TaxObligationTypesFormBody
      key={mode === 'edit' ? detail.data?.id : 'create'}
      initial={mode === 'edit' ? detail.data : undefined}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

/** Données d’entrée et callbacks du formulaire contrôlé. */
interface FormBodyProps {
  /** Type déjà chargé en mode édition; absent pour une création. */
  initial?: TaxObligationTypeResponse;
  /** Signale au registre que la mutation est terminée. */
  onSuccess: () => void;
  /** Ferme l’overlay sans enregistrer. */
  onCancel: () => void;
}

/**
 * Gère les valeurs, la validation locale et la mutation OpenAPI du formulaire.
 *
 * @param props Valeurs initiales éventuelles et callbacks du registre.
 * @returns Formulaire complet avec erreurs accessibles et actions persistantes.
 */
function TaxObligationTypesFormBody({
  initial,
  onSuccess,
  onCancel,
}: FormBodyProps): React.JSX.Element {
  const t = useTranslations('admin.tax.obligationTypes');
  const tOverlay = useTranslations('admin.reference.overlay');
  const locale = useLocale();
  const formSchema = React.useMemo(() => createFormSchema((key) => t(key)), [t]);
  const countries = useEnabledCountries();
  const create = useCreateTaxObligationType();
  const update = useUpdateTaxObligationType();
  const [values, setValues] = React.useState<FormValues>(() =>
    initial
      ? {
          code: initial.code,
          label: initial.label,
          description: initial.description ?? '',
          frequency: initial.frequency,
          countryCode: initial.countryCode ?? '',
          authorityId: initial.authority?.id ?? '',
          logoUrl: initial.logoUrl ?? '',
          sourceReference: initial.sourceReference ?? '',
          sourceUrl: initial.sourceUrl ?? '',
          isActive: initial.isActive,
        }
      : EMPTY_VALUES,
  );
  const [validationMessage, setValidationMessage] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Partial<Record<FormFieldName, string>>>({});
  const [submitError, setSubmitError] = React.useState<Error | null>(null);
  const [imageError, setImageError] = React.useState<Error | null>(null);
  const [isLogoUploading, setIsLogoUploading] = React.useState(false);
  const uploadCommitRef = React.useRef<(() => void) | null>(null);
  const isPending = create.isPending || update.isPending;

  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setValidationMessage(null);
    setSubmitError(null);
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const handleCountryChange = (countryCode: string | null) => {
    setValues((current) => ({
      ...current,
      countryCode: !countryCode || countryCode === '__global__' ? '' : countryCode,
      authorityId: '',
    }));
    setValidationMessage(null);
    setSubmitError(null);
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.countryCode;
      delete next.authorityId;
      return next;
    });
  };

  const countryAuthorities = useTaxAuthoritiesByCountry(values.countryCode, {
    enabled: Boolean(values.countryCode),
  });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    const parsed = formSchema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(getFormFieldErrors(parsed.error));
      setValidationMessage(t('form.invalidForm'));
      return;
    }
    if (isLogoUploading) return;
    if (imageError) {
      setSubmitError(imageError);
      return;
    }
    setFieldErrors({});
    setValidationMessage(null);

    const data = parsed.data;
    const createPayload: PlatformObligationTypesControllerCreateBody = {
      code: data.code,
      label: data.label,
      description: data.description || null,
      frequency: data.frequency,
      countryCode: data.countryCode || null,
      authorityId: data.authorityId || null,
      logoUrl: data.logoUrl || null,
      sourceReference: data.sourceReference || null,
      sourceUrl: data.sourceUrl || null,
      isActive: data.isActive,
    };
    const updatePayload: PlatformObligationTypesControllerUpdateBody = {
      label: data.label,
      description: data.description || null,
      frequency: data.frequency,
      countryCode: data.countryCode || null,
      authorityId: data.authorityId || null,
      logoUrl: data.logoUrl || null,
      sourceReference: data.sourceReference || null,
      sourceUrl: data.sourceUrl || null,
      isActive: data.isActive,
    };

    try {
      if (initial) {
        await update.mutateAsync({
          id: initial.id,
          body: updatePayload,
        });
      } else {
        await create.mutateAsync({ body: createPayload });
      }
      uploadCommitRef.current?.();
      onSuccess();
    } catch (error) {
      setSubmitError(error instanceof Error ? error : new Error(t('form.saveError')));
    }
  };

  const countryOptions = countries.data ?? [];
  const countryByCode = Object.fromEntries(
    countryOptions.map((country) => [country.code, country]),
  );
  const selectedCountry = countryOptions.find((country) => country.code === values.countryCode);
  const authorityOptions = countryAuthorities.data ?? [];
  const selectedAuthority =
    authorityOptions.find((authority) => authority.id === values.authorityId) ??
    (initial?.authority?.id === values.authorityId ? initial.authority : null);

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-full min-w-0 flex-col gap-5">
      {countries.isError && (
        <ErrorState
          error={countries.error}
          onRetry={() => void countries.refetch()}
          isPending={countries.isFetching}
          retryLabel={t('actions.retry')}
          variant="compact"
        />
      )}
      {values.countryCode && countryAuthorities.isError && (
        <ErrorState
          error={countryAuthorities.error}
          onRetry={() => void countryAuthorities.refetch()}
          isPending={countryAuthorities.isFetching}
          retryLabel={t('actions.retry')}
          variant="compact"
        />
      )}
      {countries.isLoading && (
        <p className="text-muted-foreground text-sm" role="status">
          {t('form.loadingCountries')}
        </p>
      )}

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.identity')}
        </h3>
        <FormField
          id="obligation-code"
          label={t('form.code')}
          description={t('form.help.code')}
          required={!initial}
          help={<FormHelpDialogText title={t('form.code')} description={t('form.help.code')} />}
          variant="underline"
        >
          <Input
            id="obligation-code"
            value={values.code}
            onChange={(event) => setField('code', event.target.value.toLowerCase())}
            maxLength={60}
            pattern="[a-z0-9_]+"
            required={!initial}
            disabled={Boolean(initial) || isPending}
            aria-invalid={Boolean(fieldErrors.code)}
          />
          <FieldError message={fieldErrors.code} />
        </FormField>
        <FormField
          id="obligation-label"
          label={t('form.label')}
          description={t('form.help.label')}
          required
          help={<FormHelpDialogText title={t('form.label')} description={t('form.help.label')} />}
          variant="underline"
        >
          <Input
            id="obligation-label"
            value={values.label}
            onChange={(event) => setField('label', event.target.value)}
            maxLength={200}
            required
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.label)}
          />
          <FieldError message={fieldErrors.label} />
        </FormField>
        <FormField
          id="obligation-description"
          label={t('form.description')}
          description={t('form.help.description')}
          variant="underline"
        >
          <Textarea
            id="obligation-description"
            value={values.description}
            onChange={(event) => setField('description', event.target.value)}
            maxLength={2000}
            rows={3}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.description)}
          />
          <FieldError message={fieldErrors.description} />
        </FormField>
        <FormField
          id="obligation-logo-url"
          label={t('form.logoUrl')}
          description={t('form.help.logoUrl')}
          help={
            <FormHelpDialogText title={t('form.logoUrl')} description={t('form.help.logoUrl')} />
          }
          variant="underline"
        >
          <ReferenceImageInput
            id="obligation-logo-url"
            resource="tax-obligation-types"
            imageUrl={values.logoUrl || selectedAuthority?.logoUrl || ''}
            onImageUrlChange={(logoUrl) => setField('logoUrl', logoUrl)}
            uploadCommitRef={uploadCommitRef}
            initials={values.code.slice(0, 2).toUpperCase()}
            variant="default"
            aspect="wide"
            objectFit="contain"
            disabled={isPending || isLogoUploading}
            error={fieldErrors.logoUrl}
            onError={(message) => setImageError(message ? new Error(message) : null)}
            onUploadStateChange={setIsLogoUploading}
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
          id="obligation-frequency"
          label={t('form.frequency')}
          description={t('form.help.frequency')}
          required
          help={
            <FormHelpDialogText
              title={t('form.frequency')}
              description={t('form.help.frequency')}
            />
          }
          variant="underline"
        >
          <Select
            value={values.frequency}
            onValueChange={(frequency) => {
              const selected = TAX_OBLIGATION_FREQUENCIES.find((item) => item === frequency);
              if (selected) setField('frequency', selected);
            }}
            disabled={isPending}
          >
            <SelectTrigger
              id="obligation-frequency"
              className="w-full"
              aria-invalid={Boolean(fieldErrors.frequency)}
            >
              <SelectValue>{t(`frequencies.${values.frequency}`)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {TAX_OBLIGATION_FREQUENCIES.map((frequency) => (
                <SelectItem key={frequency} value={frequency}>
                  {t(`frequencies.${frequency}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={fieldErrors.frequency} />
        </FormField>
        <FormField
          id="obligation-country"
          label={t('form.country')}
          description={t('form.help.country')}
          variant="underline"
        >
          <Select
            value={values.countryCode || '__global__'}
            onValueChange={handleCountryChange}
            disabled={isPending || countries.isPending}
          >
            <SelectTrigger
              id="obligation-country"
              className="w-full"
              aria-invalid={Boolean(fieldErrors.countryCode)}
            >
              <SelectValue>
                {selectedCountry ? (
                  <CountryCodeDisplay
                    code={selectedCountry.code}
                    countryByCode={countryByCode}
                    displayLocale={locale}
                    globalLabel={t('values.global')}
                  />
                ) : (
                  <CountryCodeDisplay
                    code={null}
                    countryByCode={countryByCode}
                    displayLocale={locale}
                    globalLabel={t('values.global')}
                  />
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__global__">
                <CountryCodeDisplay
                  code={null}
                  countryByCode={countryByCode}
                  displayLocale={locale}
                  globalLabel={t('values.global')}
                />
              </SelectItem>
              {countryOptions.map((country) => (
                <SelectItem key={country.code} value={country.code}>
                  <CountryCodeDisplay
                    code={country.code}
                    countryByCode={countryByCode}
                    displayLocale={locale}
                    globalLabel={t('values.global')}
                  />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={fieldErrors.countryCode} />
        </FormField>
        <FormField
          id="obligation-authority"
          label={t('form.authority')}
          description={t('form.help.authority')}
          variant="underline"
        >
          <Select
            value={values.authorityId || '__none__'}
            onValueChange={(authorityId) =>
              setField('authorityId', !authorityId || authorityId === '__none__' ? '' : authorityId)
            }
            disabled={isPending || !values.countryCode || countryAuthorities.isPending}
          >
            <SelectTrigger
              id="obligation-authority"
              className="w-full"
              aria-invalid={Boolean(fieldErrors.authorityId)}
            >
              <SelectValue placeholder={t('form.selectAuthority')}>
                {selectedAuthority ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <TaxAuthorityLogo
                      src={selectedAuthority.logoUrl}
                      alt=""
                      className="h-6 max-w-20"
                      layout="intrinsic"
                      fallback={
                        <span className="text-[0.6rem] font-semibold">
                          {selectedAuthority.code.slice(0, 2).toUpperCase()}
                        </span>
                      }
                    />
                    <span className="truncate">{selectedAuthority.name}</span>
                  </span>
                ) : (
                  t('values.notSpecified')
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t('values.notSpecified')}</SelectItem>
              {authorityOptions.map((authority) => (
                <SelectItem key={authority.id} value={authority.id}>
                  <span className="flex min-w-0 items-center gap-2">
                    <TaxAuthorityLogo
                      src={authority.logoUrl}
                      alt=""
                      className="h-7 max-w-24"
                      layout="intrinsic"
                      fallback={
                        <span className="text-[0.6rem] font-semibold">
                          {authority.code.slice(0, 2).toUpperCase()}
                        </span>
                      }
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{authority.name}</span>
                      <span className="text-muted-foreground block font-mono text-xs">
                        {authority.code}
                      </span>
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={fieldErrors.authorityId} />
          {values.countryCode &&
            !countryAuthorities.isPending &&
            !countryAuthorities.isError &&
            authorityOptions.length === 0 && (
              <p className="text-muted-foreground mt-2 text-xs">
                {t('form.noAuthoritiesForCountry')}
              </p>
            )}
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.source')}
        </h3>
        <FormField
          id="obligation-source-reference"
          label={t('form.sourceReference')}
          description={t('form.help.sourceReference')}
          variant="underline"
        >
          <Input
            id="obligation-source-reference"
            value={values.sourceReference}
            onChange={(event) => setField('sourceReference', event.target.value)}
            maxLength={500}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.sourceReference)}
          />
          <FieldError message={fieldErrors.sourceReference} />
        </FormField>
        <FormField
          id="obligation-source-url"
          label={t('form.sourceUrl')}
          description={t('form.help.sourceUrl')}
          variant="underline"
        >
          <UrlInput
            id="obligation-source-url"
            placeholder="https://"
            autoComplete="url"
            value={values.sourceUrl}
            onChange={(value) => setField('sourceUrl', value)}
            disabled={isPending}
            error={fieldErrors.sourceUrl}
            className="h-12"
          />
          <FieldError message={fieldErrors.sourceUrl} />
        </FormField>
        <BooleanSetting
          id="obligation-active"
          label={t('form.active')}
          description={t('form.help.active')}
          help={<FormHelpDialogText title={t('form.active')} description={t('form.help.active')} />}
          checked={values.isActive}
          onCheckedChange={(checked) => setField('isActive', checked)}
          disabled={isPending}
          error={fieldErrors.isActive}
        />
      </section>

      {validationMessage && (
        <p role="alert" className="text-destructive text-sm">
          {validationMessage}
        </p>
      )}
      {submitError && <ErrorState error={submitError} retryable={false} variant="compact" />}

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex flex-col-reverse gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md sm:flex-row sm:justify-end">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isPending}
            className="h-10 w-full gap-2 sm:w-auto"
          >
            <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
            {t('actions.cancel')}
          </Button>
        )}
        <Button
          type="submit"
          disabled={isPending || isLogoUploading || Boolean(imageError) || countries.isError}
          className="h-10 w-full gap-2 sm:w-auto"
        >
          {isPending && <Spinner size="sm" ariaLabel={t('actions.saving')} />}
          {!isPending && <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />}
          {t(initial ? 'actions.save' : 'actions.create')}
        </Button>
      </footer>
    </form>
  );
}

/**
 * Affiche une erreur Zod à proximité immédiate du champ concerné.
 *
 * @param message Message déjà localisé; absent lorsque le champ est valide.
 * @returns Texte d’erreur accessible ou `null`.
 */
function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-destructive mt-1 text-xs">
      {message}
    </p>
  );
}

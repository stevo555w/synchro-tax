'use client';

/**
 * Formulaire plateforme de création et de modification d’un régime fiscal.
 *
 * Le code et le pays définissent l’identité stable de la référence et sont
 * éditables uniquement à la création. Le formulaire ne collecte ni taux ni
 * règles juridiques, qui relèvent des jeux de règles versionnés.
 */
import * as React from 'react';
import { z } from 'zod';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  PlatformRegimesControllerCreateBody,
  PlatformRegimesControllerUpdateBody,
  TaxRegimeResponse,
} from '@workspace/contracts';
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
import { LoadingState } from '@/components/layout/loading-state';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { Spinner } from '@/components/common/loading';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useEnabledCountries } from '@/features/reference/hooks';
import { useCreateTaxRegime, useTaxRegime, useUpdateTaxRegime } from '@/features/tax/hooks';

type ValidationKey =
  | 'form.validation.codeRequired'
  | 'form.validation.codeFormat'
  | 'form.validation.labelRequired'
  | 'form.validation.labelTooLong'
  | 'form.validation.descriptionTooLong'
  | 'form.validation.country';

const AUTHORITY_KINDS = ['tax', 'customs', 'social_security', 'treasury', 'other'] as const;

/** Construit les contraintes de formulaire avec les messages localisés. */
function createSchema(t: (key: ValidationKey) => string) {
  return z.object({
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
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .or(z.literal('')),
    authorityKind: z.enum(AUTHORITY_KINDS),
    isActive: z.boolean(),
  });
}

type FormValues = z.infer<ReturnType<typeof createSchema>>;
type FieldName = keyof FormValues;

const EMPTY_VALUES: FormValues = {
  code: '',
  label: '',
  description: '',
  countryCode: '',
  authorityKind: 'tax',
  isActive: true,
};

/** Extrait une erreur par champ pour l’associer aux contrôles accessibles. */
function getFieldErrors(error: z.ZodError): Partial<Record<FieldName, string>> {
  const errors: Partial<Record<FieldName, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      field === 'code' ||
      field === 'label' ||
      field === 'description' ||
      field === 'countryCode' ||
      field === 'authorityKind' ||
      field === 'isActive'
    ) {
      errors[field] ??= issue.message;
    }
  }
  return errors;
}

/**
 * Charge le régime en édition et présente le formulaire partagé.
 *
 * @param props Mode, identifiant éventuel et callbacks de l’overlay.
 * @returns État de lecture ou formulaire contrôlé.
 */
export function TaxRegimeForm({
  mode,
  id,
  onSuccess,
  onCancel,
}: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.tax.regimes');
  const detail = useTaxRegime(id ?? '', {
    enabled: mode === 'edit' && Boolean(id),
  });

  if (mode === 'edit' && !id) {
    return <ErrorState error={t('detail.notFound')} retryable={false} />;
  }
  if (mode === 'edit' && detail.isPending) {
    return <LoadingState variant="centered" label={t('form.loading')} />;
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
    <TaxRegimeFormBody
      key={mode === 'edit' ? detail.data?.id : 'create'}
      initial={mode === 'edit' ? detail.data : undefined}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

interface FormBodyProps {
  /** Régime chargé en édition; absent lors de la création. */
  initial?: TaxRegimeResponse;
  /** Notifie l’overlay lorsque la mutation a réussi. */
  onSuccess: () => void;
  /** Ferme l’overlay sans enregistrer. */
  onCancel: () => void;
}

/** Formulaire contrôlé qui valide puis transmet les bodies OpenAPI. */
function TaxRegimeFormBody({ initial, onSuccess, onCancel }: FormBodyProps): React.JSX.Element {
  const t = useTranslations('admin.tax.regimes');
  const locale = useLocale();
  const schema = React.useMemo(() => createSchema((key) => t(key)), [t]);
  const countries = useEnabledCountries();
  const countryByCode = React.useMemo(
    () => Object.fromEntries((countries.data ?? []).map((country) => [country.code, country])),
    [countries.data],
  );
  const create = useCreateTaxRegime();
  const update = useUpdateTaxRegime();
  const [values, setValues] = React.useState<FormValues>(() =>
    initial
      ? {
          code: initial.code,
          label: initial.label,
          description: initial.description ?? '',
          countryCode: initial.countryCode ?? '',
          authorityKind: initial.authorityKind ?? 'tax',
          isActive: initial.isActive,
        }
      : EMPTY_VALUES,
  );
  const selectedCountry = values.countryCode ? countryByCode[values.countryCode] : undefined;
  const [fieldErrors, setFieldErrors] = React.useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = React.useState<Error | null>(null);
  const isPending = create.isPending || update.isPending;

  const setField = <K extends FieldName>(field: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = schema.safeParse(values);
    if (!result.success) {
      setFieldErrors(getFieldErrors(result.error));
      setFormError(new Error(t('form.invalidForm')));
      return;
    }

    setFormError(null);
    try {
      if (initial) {
        const body: PlatformRegimesControllerUpdateBody = {
          label: result.data.label,
          description: result.data.description || null,
          isActive: result.data.isActive,
        };
        await update.mutateAsync({
          id: initial.id,
          body,
          idempotencyKey: crypto.randomUUID(),
        });
      } else {
        const body: PlatformRegimesControllerCreateBody = {
          code: result.data.code,
          label: result.data.label,
          description: result.data.description || null,
          countryCode: result.data.countryCode || null,
          authorityKind: result.data.authorityKind,
          isActive: result.data.isActive,
        };
        await create.mutateAsync({ body, idempotencyKey: crypto.randomUUID() });
      }
      onSuccess();
    } catch (error) {
      setFormError(error instanceof Error ? error : new Error(t('form.saveError')));
    }
  };

  if (countries.isError) {
    return (
      <ErrorState
        error={countries.error}
        title={t('form.countriesError')}
        onRetry={() => void countries.refetch()}
        isPending={countries.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-full min-w-0 flex-col gap-6">
      {formError && (
        <ErrorState error={formError} retryable={false} variant="inline" className="max-w-none" />
      )}

      <section className="space-y-4">
        <h3 className="text-base font-semibold">{t('form.sections.identity')}</h3>
        <FormField
          id="regime-code"
          label={t('form.code')}
          description={t('form.help.code')}
          help={<FormHelpDialogText title={t('form.code')} description={t('form.help.code')} />}
          error={fieldErrors.code}
          required={!initial}
        >
          <Input
            id="regime-code"
            value={values.code}
            onChange={(event) => setField('code', event.target.value)}
            disabled={Boolean(initial) || isPending}
            maxLength={60}
            autoComplete="off"
            aria-invalid={Boolean(fieldErrors.code)}
          />
        </FormField>
        <FormField
          id="regime-label"
          label={t('form.label')}
          help={<FormHelpDialogText title={t('form.label')} description={t('form.help.label')} />}
          error={fieldErrors.label}
          required
        >
          <Input
            id="regime-label"
            value={values.label}
            onChange={(event) => setField('label', event.target.value)}
            disabled={isPending}
            maxLength={200}
            aria-invalid={Boolean(fieldErrors.label)}
          />
        </FormField>
        <FormField
          id="regime-description"
          label={t('form.description')}
          description={t('form.help.description')}
          help={
            <FormHelpDialogText
              title={t('form.description')}
              description={t('form.help.description')}
            />
          }
          error={fieldErrors.description}
        >
          <Textarea
            id="regime-description"
            value={values.description}
            onChange={(event) => setField('description', event.target.value)}
            disabled={isPending}
            maxLength={2000}
            rows={4}
            aria-invalid={Boolean(fieldErrors.description)}
          />
        </FormField>
        <FormField
          id="regime-authority-kind"
          label={t('form.authorityKind')}
          description={
            initial ? t('form.help.immutableAuthorityKind') : t('form.help.authorityKind')
          }
          error={fieldErrors.authorityKind}
        >
          <Select
            value={values.authorityKind}
            onValueChange={(value) => {
              const selectedKind = AUTHORITY_KINDS.find((kind) => kind === value);
              if (selectedKind) setField('authorityKind', selectedKind);
            }}
            disabled={Boolean(initial) || isPending}
          >
            <SelectTrigger id="regime-authority-kind">
              <SelectValue>{t(`form.authorityKindOptions.${values.authorityKind}`)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {AUTHORITY_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(`form.authorityKindOptions.${kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id="regime-country"
          label={t('form.country')}
          description={initial ? t('form.help.immutableCountry') : t('form.help.country')}
          help={
            <FormHelpDialogText
              title={t('form.country')}
              description={initial ? t('form.help.immutableCountry') : t('form.help.country')}
            />
          }
          error={fieldErrors.countryCode}
        >
          <Select
            value={values.countryCode || '__global__'}
            onValueChange={(value) =>
              setField('countryCode', !value || value === '__global__' ? '' : value)
            }
            disabled={Boolean(initial) || isPending || countries.isPending}
          >
            <SelectTrigger id="regime-country" aria-invalid={Boolean(fieldErrors.countryCode)}>
              <SelectValue
                placeholder={
                  countries.isPending ? t('form.loadingCountries') : t('form.selectCountry')
                }
              >
                {selectedCountry ? (
                  <CountryCodeDisplay
                    code={selectedCountry.code}
                    countryByCode={countryByCode}
                    displayLocale={locale}
                    globalLabel={t('values.global')}
                  />
                ) : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__global__">{t('values.global')}</SelectItem>
              {countries.data?.map((country) => (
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
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-base font-semibold">{t('form.sections.availability')}</h3>
        <BooleanSetting
          id="regime-active"
          label={t('form.isActive')}
          description={t('form.help.isActive')}
          help={
            <FormHelpDialogText title={t('form.isActive')} description={t('form.help.isActive')} />
          }
          checked={values.isActive}
          onCheckedChange={(checked) => setField('isActive', checked)}
          disabled={isPending}
        />
      </section>

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex flex-col-reverse gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md sm:flex-row sm:justify-end">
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
        <Button
          type="submit"
          disabled={isPending || countries.isPending}
          className="h-10 w-full gap-2 sm:w-auto"
        >
          {isPending && <Spinner className="size-4" />}
          {!isPending && <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />}
          {t(isPending ? 'actions.saving' : 'actions.save')}
        </Button>
      </footer>
    </form>
  );
}

TaxRegimeForm.displayName = 'TaxRegimeForm';

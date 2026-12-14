'use client';

/**
 * Formulaire plateforme de création et de modification des métadonnées d’un
 * jeu de règles.
 *
 * L’identité versionnée (code, version, pays et type démonstration) est
 * fixée à la création; en édition, seuls les champs autorisés par le contrat
 * de brouillon sont modifiables. Les dates de validité sont enregistrées
 * comme intervalle semi-ouvert `[début, fin)`, avec une fin facultative.
 *
 * Dépend de `@workspace/contracts` pour les DTO OpenAPI, des hooks Tax pour
 * les mutations et la lecture, des hooks Reference pour les pays et les
 * administrations, et de `ResourceFormProps` pour le cycle de vie d’overlay.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  PlatformRuleSetsControllerCreateBody,
  PlatformRuleSetsControllerUpdateBody,
  RuleSetResponse,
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
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { Spinner } from '@/components/common/loading';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { UrlInput } from '@/components/form/url-input';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import {
  useEnabledCountries,
  useTaxAuthority,
  useTaxAuthoritiesByCountry,
} from '@/features/reference/hooks';
import { useCreateTaxRuleSet, useTaxRuleSet, useUpdateTaxRuleSet } from '@/features/tax/hooks';

type ValidationKey =
  | 'form.validation.codeRequired'
  | 'form.validation.codeFormat'
  | 'form.validation.version'
  | 'form.validation.nameRequired'
  | 'form.validation.nameTooLong'
  | 'form.validation.country'
  | 'form.validation.authority'
  | 'form.validation.sourceReference'
  | 'form.validation.sourceUrl'
  | 'form.validation.publishedOn'
  | 'form.validation.validFrom'
  | 'form.validation.validTo'
  | 'form.validation.validityOrder';

interface RuleSetFormValues {
  code: string;
  version: string;
  name: string;
  countryCode: string;
  authorityId: string;
  isDemonstration: boolean;
  sourceReference: string;
  sourceUrl: string;
  publishedOn: string;
  validFrom: string;
  validTo: string;
}

type RuleSetFormField = keyof RuleSetFormValues;

const EMPTY_VALUES: RuleSetFormValues = {
  code: '',
  version: '1',
  name: '',
  countryCode: '',
  authorityId: '',
  isDemonstration: false,
  sourceReference: '',
  sourceUrl: '',
  publishedOn: '',
  validFrom: '',
  validTo: '',
};

function isOptionalUrl(value: string): boolean {
  if (!value) return true;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function createRuleSetSchema(t: (key: ValidationKey) => string) {
  return z
    .object({
      code: z
        .string()
        .trim()
        .min(1, t('form.validation.codeRequired'))
        .max(120, t('form.validation.codeFormat'))
        .regex(/^[a-z0-9_.-]+$/, t('form.validation.codeFormat')),
      version: z
        .string()
        .regex(/^[1-9]\d*$/, t('form.validation.version'))
        .refine((value) => Number(value) <= 2_147_483_647, t('form.validation.version')),
      name: z
        .string()
        .trim()
        .min(1, t('form.validation.nameRequired'))
        .max(255, t('form.validation.nameTooLong')),
      countryCode: z.string().regex(/^[A-Z]{2}$/, t('form.validation.country')),
      authorityId: z.string().uuid().or(z.literal('')),
      isDemonstration: z.boolean(),
      sourceReference: z.string().trim().max(1000, t('form.validation.sourceReference')),
      sourceUrl: z
        .string()
        .trim()
        .max(2048, t('form.validation.sourceUrl'))
        .refine(isOptionalUrl, t('form.validation.sourceUrl')),
      publishedOn: z.iso.date().or(z.literal('')),
      validFrom: z.iso.date().or(z.literal('')),
      validTo: z.iso.date().or(z.literal('')),
    })
    .superRefine((values, context) => {
      if (values.validTo && !values.validFrom) {
        context.addIssue({
          code: 'custom',
          path: ['validFrom'],
          message: t('form.validation.validFrom'),
        });
      } else if (values.validFrom && values.validTo && values.validTo <= values.validFrom) {
        context.addIssue({
          code: 'custom',
          path: ['validTo'],
          message: t('form.validation.validityOrder'),
        });
      }
    });
}

function getFieldErrors(error: z.ZodError): Partial<Record<RuleSetFormField, string>> {
  const fieldErrors: Partial<Record<RuleSetFormField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && Object.prototype.hasOwnProperty.call(EMPTY_VALUES, field)) {
      fieldErrors[field as RuleSetFormField] ??= issue.message;
    }
  }
  return fieldErrors;
}

/**
 * Charge le jeu existant en édition puis rend le formulaire contrôlé.
 *
 * @param props Mode, UUID et callbacks fournis par le registre d’overlay.
 * @returns Formulaire, état de chargement ou erreur explicite de lecture.
 */
export function TaxRuleSetForm({ mode, id, onSuccess, onCancel }: ResourceFormProps) {
  const t = useTranslations('admin.tax.ruleSets');
  const detail = useTaxRuleSet(id ?? '', {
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

  if (mode === 'edit' && detail.data && detail.data.status !== 'draft') {
    return <ErrorState error={t('form.draftOnly')} retryable={false} />;
  }

  return (
    <RuleSetFormBody
      key={mode === 'edit' ? detail.data?.id : 'create'}
      initial={mode === 'edit' ? detail.data : undefined}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

interface RuleSetFormBodyProps {
  /** Version chargée en édition; absente lors de la création. */
  initial?: RuleSetResponse;
  /** Ferme l’overlay après une mutation réussie. */
  onSuccess: () => void;
  /** Ferme l’overlay sans enregistrer. */
  onCancel: () => void;
}

/** Gère la validation locale, les références et les mutations du formulaire. */
function RuleSetFormBody({ initial, onSuccess, onCancel }: RuleSetFormBodyProps) {
  const t = useTranslations('admin.tax.ruleSets');
  const locale = useLocale();
  const countries = useEnabledCountries();
  const create = useCreateTaxRuleSet();
  const update = useUpdateTaxRuleSet();
  const schema = useMemo(() => createRuleSetSchema((key) => t(key)), [t]);
  const [values, setValues] = useState<RuleSetFormValues>(() =>
    initial
      ? {
          code: initial.code,
          version: String(initial.version),
          name: initial.name,
          countryCode: initial.countryCode,
          authorityId: initial.authorityId ?? '',
          isDemonstration: initial.isDemonstration,
          sourceReference: initial.sourceReference ?? '',
          sourceUrl: initial.sourceUrl ?? '',
          publishedOn: initial.publishedOn ?? '',
          validFrom: initial.validDuring?.from ?? '',
          validTo: initial.validDuring?.to ?? '',
        }
      : EMPTY_VALUES,
  );
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RuleSetFormField, string>>>({});
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const isPending = create.isPending || update.isPending;
  const authorities = useTaxAuthoritiesByCountry(values.countryCode, {
    enabled: Boolean(values.countryCode),
  });
  const countriesList = countries.data ?? [];
  const countryByCode = Object.fromEntries(countriesList.map((country) => [country.code, country]));
  const selectedCountry = countriesList.find((country) => country.code === values.countryCode);
  const authorityList = authorities.data ?? [];
  const selectedAuthorityQuery = useTaxAuthority(values.authorityId, {
    enabled:
      Boolean(values.authorityId) &&
      !authorityList.some((authority) => authority.id === values.authorityId),
  });

  const setField = <K extends RuleSetFormField>(field: K, value: RuleSetFormValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setValidationMessage(null);
    setSubmitError(null);
  };

  const handleCountryChange = (countryCode: string) => {
    setValues((current) => ({ ...current, countryCode, authorityId: '' }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.countryCode;
      delete next.authorityId;
      return next;
    });
    setValidationMessage(null);
    setSubmitError(null);
  };

  const selectedAuthority =
    authorityList.find((authority) => authority.id === values.authorityId) ??
    selectedAuthorityQuery.data ??
    null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(getFieldErrors(parsed.error));
      setValidationMessage(t('form.invalidForm'));
      return;
    }

    setFieldErrors({});
    setValidationMessage(null);
    const data = parsed.data;
    const validDuring = data.validFrom ? { from: data.validFrom, to: data.validTo || null } : null;

    try {
      if (initial) {
        const body: PlatformRuleSetsControllerUpdateBody = {
          name: data.name,
          authorityId: data.authorityId || null,
          sourceReference: data.sourceReference || null,
          sourceUrl: data.sourceUrl || null,
          publishedOn: data.publishedOn || null,
          validDuring,
        };
        await update.mutateAsync({ id: initial.id, body });
      } else {
        const body: PlatformRuleSetsControllerCreateBody = {
          code: data.code,
          version: Number(data.version),
          name: data.name,
          countryCode: data.countryCode,
          authorityId: data.authorityId || null,
          isDemonstration: data.isDemonstration,
          sourceReference: data.sourceReference || null,
          sourceUrl: data.sourceUrl || null,
          publishedOn: data.publishedOn || null,
          validDuring,
        };
        await create.mutateAsync({ body });
      }
      onSuccess();
    } catch (error) {
      setSubmitError(error instanceof Error ? error : new Error(t('form.saveError')));
    }
  };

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
      {values.countryCode && authorities.isError && (
        <ErrorState
          error={authorities.error}
          onRetry={() => void authorities.refetch()}
          isPending={authorities.isFetching}
          retryLabel={t('actions.retry')}
          variant="compact"
        />
      )}
      {selectedAuthorityQuery.isError && (
        <ErrorState error={selectedAuthorityQuery.error} retryable={false} variant="compact" />
      )}
      {countries.isPending && (
        <p className="text-muted-foreground text-sm" role="status">
          {t('form.loadingCountries')}
        </p>
      )}

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.identity')}
        </h3>
        <FormField
          id="rule-set-code"
          label={t('form.code')}
          description={t('form.help.code')}
          help={<FormHelpDialogText title={t('form.code')} description={t('form.help.code')} />}
          error={fieldErrors.code}
          required={!initial}
          variant="underline"
        >
          <Input
            id="rule-set-code"
            value={values.code}
            onChange={(event) => setField('code', event.target.value)}
            maxLength={120}
            disabled={isPending || Boolean(initial)}
            aria-invalid={Boolean(fieldErrors.code)}
            autoComplete="off"
            className="h-12 font-mono"
          />
        </FormField>
        <FormField
          id="rule-set-version"
          label={t('form.version')}
          description={t('form.help.version')}
          help={
            <FormHelpDialogText title={t('form.version')} description={t('form.help.version')} />
          }
          error={fieldErrors.version}
          required={!initial}
          variant="underline"
        >
          <Input
            id="rule-set-version"
            type="number"
            min={1}
            max={2_147_483_647}
            step={1}
            value={values.version}
            onChange={(event) => setField('version', event.target.value)}
            disabled={isPending || Boolean(initial)}
            aria-invalid={Boolean(fieldErrors.version)}
            className="h-12"
          />
        </FormField>
        <FormField
          id="rule-set-name"
          label={t('form.name')}
          description={t('form.help.name')}
          help={<FormHelpDialogText title={t('form.name')} description={t('form.help.name')} />}
          error={fieldErrors.name}
          required
          variant="underline"
        >
          <Input
            id="rule-set-name"
            value={values.name}
            onChange={(event) => setField('name', event.target.value)}
            maxLength={255}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.name)}
            className="h-12"
          />
        </FormField>
        <FormField
          id="rule-set-country"
          label={t('form.country')}
          description={t('form.help.country')}
          help={
            <FormHelpDialogText title={t('form.country')} description={t('form.help.country')} />
          }
          error={fieldErrors.countryCode}
          required={!initial}
          variant="underline"
        >
          {initial ? (
            <div className="border-input flex h-12 items-center rounded-md border px-3">
              <CountryCodeDisplay
                code={initial.countryCode}
                countryByCode={countryByCode}
                displayLocale={locale}
                globalLabel={t('values.global')}
              />
            </div>
          ) : (
            <Select
              value={values.countryCode}
              onValueChange={(value) => {
                if (value) handleCountryChange(value);
              }}
              disabled={isPending || countries.isPending || countries.isError}
            >
              <SelectTrigger
                id="rule-set-country"
                className="h-12 w-full"
                aria-invalid={Boolean(fieldErrors.countryCode)}
              >
                <SelectValue placeholder={t('form.selectCountry')}>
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
                {countriesList.map((country) => (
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
          )}
        </FormField>
        <FormField
          id="rule-set-authority"
          label={t('form.authority')}
          description={t('form.help.authority')}
          help={
            <FormHelpDialogText
              title={t('form.authority')}
              description={t('form.help.authority')}
            />
          }
          error={fieldErrors.authorityId}
          variant="underline"
        >
          <Select
            value={values.authorityId || '__none__'}
            onValueChange={(value) =>
              setField('authorityId', !value || value === '__none__' ? '' : value)
            }
            disabled={
              isPending || !values.countryCode || authorities.isPending || !authorityList.length
            }
          >
            <SelectTrigger
              id="rule-set-authority"
              className="h-12 w-full"
              aria-invalid={Boolean(fieldErrors.authorityId)}
            >
              <SelectValue placeholder={t('form.selectAuthority')}>
                {selectedAuthority ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <TaxAuthorityLogo
                      src={selectedAuthority.logoUrl}
                      alt=""
                      className="h-7 max-w-24"
                      layout="intrinsic"
                      fallback={
                        <span className="text-[0.6rem]">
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
              {authorityList.map((authority) => (
                <SelectItem key={authority.id} value={authority.id}>
                  <span className="flex min-w-0 items-center gap-2">
                    <TaxAuthorityLogo
                      src={authority.logoUrl}
                      alt=""
                      className="h-7 max-w-24"
                      layout="intrinsic"
                      fallback={
                        <span className="text-[0.6rem]">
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
          {values.countryCode &&
            !authorities.isPending &&
            !authorities.isError &&
            !authorityList.length && (
              <p className="text-muted-foreground mt-2 text-xs">
                {t('form.noAuthoritiesForCountry')}
              </p>
            )}
        </FormField>
        <BooleanSetting
          id="rule-set-demonstration"
          label={t('form.isDemonstration')}
          description={t('form.help.isDemonstration')}
          help={
            <FormHelpDialogText
              title={t('form.isDemonstration')}
              description={t('form.help.isDemonstration')}
            />
          }
          checked={values.isDemonstration}
          onCheckedChange={(checked) => setField('isDemonstration', checked)}
          disabled={isPending || Boolean(initial)}
        />
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.source')}
        </h3>
        <FormField
          id="rule-set-source-reference"
          label={t('form.sourceReference')}
          description={t('form.help.sourceReference')}
          help={
            <FormHelpDialogText
              title={t('form.sourceReference')}
              description={t('form.help.sourceReference')}
            />
          }
          error={fieldErrors.sourceReference}
          variant="underline"
        >
          <Textarea
            id="rule-set-source-reference"
            value={values.sourceReference}
            onChange={(event) => setField('sourceReference', event.target.value)}
            maxLength={1000}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.sourceReference)}
            rows={3}
          />
        </FormField>
        <FormField
          id="rule-set-source-url"
          label={t('form.sourceUrl')}
          description={t('form.help.sourceUrl')}
          help={
            <FormHelpDialogText
              title={t('form.sourceUrl')}
              description={t('form.help.sourceUrl')}
            />
          }
          error={fieldErrors.sourceUrl}
          variant="underline"
        >
          <UrlInput
            id="rule-set-source-url"
            value={values.sourceUrl}
            onChange={(value) => setField('sourceUrl', value)}
            placeholder="https://"
            autoComplete="url"
            disabled={isPending}
            error={fieldErrors.sourceUrl}
            className="h-12"
          />
        </FormField>
        <FormField
          id="rule-set-published-on"
          label={t('form.publishedOn')}
          description={t('form.help.publishedOn')}
          help={
            <FormHelpDialogText
              title={t('form.publishedOn')}
              description={t('form.help.publishedOn')}
            />
          }
          error={fieldErrors.publishedOn}
          variant="underline"
        >
          <Input
            id="rule-set-published-on"
            type="date"
            value={values.publishedOn}
            onChange={(event) => setField('publishedOn', event.target.value)}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.publishedOn)}
            className="h-12"
          />
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.validity')}
        </h3>
        <div className="grid gap-4 sm:grid-cols-1">
          <FormField
            id="rule-set-valid-from"
            label={t('form.validFrom')}
            description={t('form.help.validFrom')}
            help={
              <FormHelpDialogText
                title={t('form.validFrom')}
                description={t('form.help.validFrom')}
              />
            }
            error={fieldErrors.validFrom}
            variant="underline"
          >
            <Input
              id="rule-set-valid-from"
              type="date"
              value={values.validFrom}
              onChange={(event) => setField('validFrom', event.target.value)}
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.validFrom)}
              className="h-12"
            />
          </FormField>
          <FormField
            id="rule-set-valid-to"
            label={t('form.validTo')}
            description={t('form.help.validTo')}
            help={
              <FormHelpDialogText title={t('form.validTo')} description={t('form.help.validTo')} />
            }
            error={fieldErrors.validTo}
            variant="underline"
          >
            <Input
              id="rule-set-valid-to"
              type="date"
              value={values.validTo}
              onChange={(event) => setField('validTo', event.target.value)}
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.validTo)}
              className="h-12"
            />
          </FormField>
        </div>
      </section>

      {validationMessage && (
        <p role="alert" className="text-destructive text-sm">
          {validationMessage}
        </p>
      )}
      {submitError && <ErrorState error={submitError} retryable={false} variant="compact" />}

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex flex-col-reverse gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
          className="h-10 w-full gap-2 sm:w-auto"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isPending || countries.isError}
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

TaxRuleSetForm.displayName = 'TaxRuleSetForm';

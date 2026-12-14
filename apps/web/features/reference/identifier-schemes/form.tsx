'use client';

/**
 * Rôle : créer ou modifier un schéma d’identifiant utilisé par les pays.
 *
 * Fonctionnement :
 *   - charge le schéma par son code stable en mode édition; code et portée
 *     géographique deviennent alors immuables;
 *   - propose les pays avec leur drapeau et leur nom traduit, ainsi qu’une
 *     portée globale explicite;
 *   - vérifie l’expression régulière et exige sa confirmation officielle
 *     avant de la transmettre avec le schéma;
 *   - rend les erreurs de chaque contrôle accessibles et conserve les
 *     actions au bas de l’overlay.
 *
 * États : la lecture initiale et le chargement des pays ont des états
 * distincts; la liste des pays peut être relancée sans perdre le formulaire.
 *
 * Dépend de : Zod, des hooks de schémas et de pays, `FormField`,
 * `FormHelpDialogText`, `Select`, `Switch`, `ErrorState` et `LoadingState`.
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';
import type {
  CreateIdentifierSchemeRequest,
  IdentifierSchemeResponse,
  UpdateIdentifierSchemeRequest,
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
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { ReferenceImageInput } from '@/features/reference/assets/reference-image-input';
import { deleteReferenceAsset, referenceAssetIdFromUrl } from '@/features/reference/assets/api';
import { toast } from '@workspace/ui/components/toast';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import {
  useCreateIdentifierScheme,
  useEnabledCountries,
  useIdentifierScheme,
  useCountry,
  useTaxAuthoritiesByCountry,
  useUpdateIdentifierScheme,
} from '@/features/reference/hooks';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { IDENTIFIER_SCHEME_KINDS } from './table/types';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';

/**
 * Vérifie qu'une chaîne est une URL `https://` valide OU vide.
 *
 * ⚠️ **Refuse `http://`** — le backend `CreateOrganizationSchema` impose
 *    `ORG_HTTPS_URL_REGEX` (https strict). Un `http://` en clair serait
 *    rejeté 400 côté API.
 *
 * ⚠️ **Accepte l'absence de scheme** — `guc.cm` est validé comme
 *    `https://guc.cm` (normalisation appliquée par le flow AVANT
 *    soumission).
 */
function isOptionalHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^http:\/\//i.test(trimmed)) return false;

  try {
    const url = new URL(/^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return url.protocol === 'https:' && !!url.hostname;
  } catch {
    return false;
  }
}

/** Propriétés du formulaire de schéma fournies par l’overlay de ressource. */
export type IdentifierSchemesFormProps = ResourceFormProps;

const formSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]{2,40}$/),
    countryCode: z.string(),
    authorityId: z.string(),
    logoUrl: z.string().refine(isOptionalHttpsUrl, 'logoUrl'),
    label: z.string().trim().min(1).max(150),
    kind: z.enum(IDENTIFIER_SCHEME_KINDS),
    exampleValue: z.string().max(200, 'exampleValue'),
    formatRegex: z.string(),
    formatConfirmed: z.boolean(),
    isEnabled: z.boolean(),
  })
  .superRefine((values, context) => {
    const formatRegex = values.formatRegex.trim();
    if (formatRegex && !values.formatConfirmed) {
      context.addIssue({
        code: 'custom',
        path: ['formatConfirmed'],
        message: 'confirmation',
      });
    }

    if (formatRegex) {
      try {
        new RegExp(formatRegex);
      } catch {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['formatRegex'],
          message: 'regex',
        });
      }
    }
    if (values.countryCode && !/^[A-Z]{2}$/.test(values.countryCode)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['countryCode'],
        message: 'country',
      });
    }
  });

type FormValues = z.input<typeof formSchema>;
type FormFieldKey = keyof FormValues;
type IdentifierSchemeFormProps = ResourceFormProps;

/**
 * Charge un schéma existant avant de monter le formulaire contrôlé.
 *
 * @param props Mode, code du schéma et callbacks de l’overlay.
 * @returns Formulaire ou état initial de chargement/erreur.
 */
export function IdentifierSchemesForm(props: IdentifierSchemesFormProps) {
  const tOverlay = useTranslations('admin.reference.overlay');
  const id = props.id ?? '';
  const query = useIdentifierScheme(id, {
    enabled: props.mode === 'edit' && Boolean(id),
  });

  if (props.mode === 'create') return <IdentifierSchemeFormBody {...props} />;
  if (!id) {
    return <ErrorState error={tOverlay('details.loadError')} retryable={false} variant="compact" />;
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
  return <IdentifierSchemeFormBody key={query.data.code} {...props} initial={query.data} />;
}

/**
 * Formulaire contrôlé de schéma après chargement de la ressource.
 *
 * @param props Callbacks et schéma existant en mode édition.
 * @returns Formulaire validé avec sélecteurs localisés.
 */
function IdentifierSchemeFormBody(
  props: IdentifierSchemeFormProps & { initial?: IdentifierSchemeResponse },
) {
  const t = useTranslations('admin.reference.identifierSchemes');
  const tOverlay = useTranslations('admin.reference.overlay');
  const locale = useLocale();
  const countries = useEnabledCountries();
  const create = useCreateIdentifierScheme();
  const update = useUpdateIdentifierScheme();
  const initial = props.initial;
  const uploadCommitRef = useRef<(() => void) | null>(null);
  const [values, setValues] = useState<FormValues>(() => ({
    code: initial?.code ?? '',
    countryCode: initial?.countryCode ?? props.parentId ?? '',
    authorityId: initial?.authorityId ?? '',
    logoUrl: initial?.logoUrl ?? '',
    label: initial?.label ?? '',
    kind: initial?.kind ?? 'tax_id',
    exampleValue: initial?.exampleValue ?? '',
    formatRegex: initial?.formatRegex ?? '',
    formatConfirmed: initial?.formatConfirmed ?? false,
    isEnabled: initial?.isEnabled ?? true,
  }));
  const selectedCountryOption = countries.data?.find(
    (country) => country.code === values.countryCode,
  );
  const selectedCountryQuery = useCountry(values.countryCode, {
    enabled: Boolean(values.countryCode) && !countries.isPending && !selectedCountryOption,
  });
  const selectedCountry = selectedCountryOption ?? selectedCountryQuery.data;
  const countryOptions = useMemo(() => {
    const enabledCountries = countries.data ?? [];
    if (
      !selectedCountry ||
      enabledCountries.some((country) => country.code === selectedCountry.code)
    ) {
      return enabledCountries;
    }
    return [selectedCountry, ...enabledCountries];
  }, [countries.data, selectedCountry]);
  const authorities = useTaxAuthoritiesByCountry(values.countryCode, {
    enabled: Boolean(values.countryCode),
  });
  const selectedAuthority = authorities.data?.find(
    (authority) => authority.id === values.authorityId,
  );
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FormFieldKey, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isLogoUploading, setIsLogoUploading] = useState(false);
  const hasAttemptedSubmit = useRef(false);
  const isPending = create.isPending || update.isPending;

  const getFieldErrors = (nextValues: FormValues) => {
    const parsed = formSchema.safeParse(nextValues);
    const nextErrors: Partial<Record<FormFieldKey, string>> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && field in nextValues) {
          nextErrors[field as FormFieldKey] =
            issue.message === 'confirmation'
              ? t('overlayForm.validation.confirmation')
              : issue.message === 'exampleValue'
                ? t('overlayForm.validation.exampleValue')
                : issue.message === 'regex'
                  ? t('overlayForm.validation.regex')
                  : issue.message === 'country'
                    ? t('overlayForm.validation.country')
                    : issue.message === 'logoUrl'
                      ? t('overlayForm.validation.logoUrl')
                      : issue.message === 'authorityId'
                        ? t('overlayForm.validation.authority')
                        : t('overlayForm.validation.label');
        }
      }
    }
    return nextErrors;
  };

  const setField = <K extends FormFieldKey>(field: K, value: FormValues[K]) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    setFieldErrors(
      hasAttemptedSubmit.current
        ? getFieldErrors(nextValues)
        : (current) => ({ ...current, [field]: undefined }),
    );
  };

  const setCountry = (countryCode: string) => {
    const nextValues = { ...values, countryCode, authorityId: '' };
    setValues(nextValues);
    setFieldErrors(
      hasAttemptedSubmit.current
        ? getFieldErrors(nextValues)
        : (current) => ({ ...current, countryCode: undefined, authorityId: undefined }),
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = formSchema.safeParse(values);
    if (!parsed.success) {
      hasAttemptedSubmit.current = true;
      setFieldErrors(getFieldErrors(values));
      return;
    }

    if (isLogoUploading) return;
    if (imageError) {
      setSubmitError(imageError);
      return;
    }

    setSubmitError(null);
    try {
      if (initial) {
        const body: UpdateIdentifierSchemeRequest = {
          label: parsed.data.label,
          kind: parsed.data.kind,
          authorityId: parsed.data.authorityId || null,
          logoUrl: parsed.data.logoUrl.trim() || null,
          exampleValue: parsed.data.exampleValue.trim() || null,
          formatRegex: parsed.data.formatRegex.trim() || null,
          formatConfirmed: parsed.data.formatConfirmed,
          isEnabled: parsed.data.isEnabled,
        };
        await update.mutateAsync({ code: initial.code, body });
      } else {
        const body: CreateIdentifierSchemeRequest = {
          code: parsed.data.code,
          countryCode: parsed.data.countryCode || null,
          authorityId: parsed.data.authorityId || null,
          logoUrl: parsed.data.logoUrl.trim() || null,
          label: parsed.data.label,
          kind: parsed.data.kind,
          exampleValue: parsed.data.exampleValue.trim() || null,
          formatRegex: parsed.data.formatRegex.trim() || null,
          formatConfirmed: parsed.data.formatConfirmed,
          isEnabled: parsed.data.isEnabled,
        };
        await create.mutateAsync(body);
      }
      uploadCommitRef.current?.();
      const previousLogoId = referenceAssetIdFromUrl('identifier-schemes', initial?.logoUrl);
      if (previousLogoId && initial?.logoUrl !== values.logoUrl) {
        try {
          await deleteReferenceAsset('identifier-schemes', previousLogoId);
        } catch {
          toast.add({
            type: 'warning',
            description: tOverlay('image.cleanupWarning'),
          });
        }
      }
      props.onSuccess();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t('overlayForm.submitError'));
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full min-w-0 flex-col gap-6 overflow-x-hidden"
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
      {selectedCountryQuery.isError && (
        <ErrorState
          error={selectedCountryQuery.error}
          onRetry={() => void selectedCountryQuery.refetch()}
          isPending={selectedCountryQuery.isFetching}
          retryLabel={t('actions.retry')}
          variant="compact"
        />
      )}

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('overlayForm.sections.identity')}
        </h3>
        <FormField
          id="identifier-scheme-code"
          label={t('table.code')}
          description={t('overlayForm.help.code')}
          error={fieldErrors.code}
          help={
            <FormHelpDialogText title={t('table.code')} description={t('overlayForm.help.code')} />
          }
          variant="underline"
        >
          <Input
            id="identifier-scheme-code"
            value={values.code}
            autoComplete="off"
            maxLength={40}
            className="font-mono"
            disabled={Boolean(initial) || isPending}
            onChange={(event) => setField('code', event.target.value.toLowerCase())}
          />
        </FormField>
        <FormField
          id="identifier-scheme-country"
          label={t('table.country')}
          description={t('overlayForm.help.country')}
          error={fieldErrors.countryCode}
          help={
            <FormHelpDialogText
              title={t('table.country')}
              description={t('overlayForm.help.country')}
            />
          }
          variant="underline"
        >
          <Select
            value={values.countryCode || 'global'}
            disabled={Boolean(initial) || countries.isPending || isPending}
            onValueChange={(value) => setCountry(!value || value === 'global' ? '' : value)}
          >
            <SelectTrigger id="identifier-scheme-country" className="w-full">
              <SelectValue placeholder={t('overlayForm.globalScope')}>
                {values.countryCode ? (
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <CountryLogo logoUrl={selectedCountry?.logoUrl} className="size-5" />
                    <span className="truncate">
                      {getLocalizedCountryName(
                        values.countryCode,
                        locale,
                        selectedCountry
                          ? locale.startsWith('fr')
                            ? selectedCountry.nameFr
                            : selectedCountry.nameEn
                          : values.countryCode,
                      )}
                    </span>
                  </span>
                ) : (
                  t('overlayForm.globalScope')
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="global">{t('overlayForm.globalScope')}</SelectItem>
              {countryOptions.map((country) => (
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
          id="identifier-scheme-authority"
          label={t('form.authority')}
          description={t('overlayForm.help.authority')}
          error={fieldErrors.authorityId}
          help={
            <FormHelpDialogText
              title={t('form.authority')}
              description={t('overlayForm.help.authority')}
            />
          }
          variant="underline"
        >
          <Select
            value={values.authorityId || '__none__'}
            onValueChange={(authorityId) =>
              setField('authorityId', !authorityId || authorityId === '__none__' ? '' : authorityId)
            }
            disabled={isPending || !values.countryCode || authorities.isPending}
          >
            <SelectTrigger id="identifier-scheme-authority" className="w-full">
              <SelectValue placeholder={t('form.selectAuthority')}>
                {selectedAuthority ? (
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <TaxAuthorityLogo
                      src={selectedAuthority.logoUrl}
                      alt=""
                      className="h-6 max-w-20"
                      layout="intrinsic"
                      fallback={<span className="text-[0.6rem] font-semibold">—</span>}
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
              {(authorities.data ?? []).map((authority) => (
                <SelectItem key={authority.id} value={authority.id}>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <TaxAuthorityLogo
                      src={authority.logoUrl}
                      alt=""
                      className="h-7 max-w-20"
                      layout="intrinsic"
                      fallback={<span className="text-[0.6rem] font-semibold">—</span>}
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{authority.name}</span>
                      <code className="text-muted-foreground block font-mono text-xs">
                        {authority.code}
                      </code>
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {authorities.isError && values.countryCode && (
          <ErrorState
            error={authorities.error}
            onRetry={() => void authorities.refetch()}
            isPending={authorities.isFetching}
            retryLabel={t('actions.retry')}
            variant="compact"
          />
        )}
        <FormField
          id="identifier-scheme-logo"
          label={t('form.logoUrl')}
          description={t('overlayForm.help.logoUrl')}
          error={fieldErrors.logoUrl}
          help={
            <FormHelpDialogText
              title={t('form.logoUrl')}
              description={t('overlayForm.help.logoUrl')}
            />
          }
          variant="underline"
        >
          <div className="space-y-3">
            <ReferenceImageInput
              id="identifier-scheme-logo"
              resource="identifier-schemes"
              imageUrl={values.logoUrl}
              onImageUrlChange={(logoUrl) => setField('logoUrl', logoUrl)}
              uploadCommitRef={uploadCommitRef}
              variant="default"
              aspect="wide"
              objectFit="contain"
              previewBackgroundClassName="bg-white"
              disabled={isPending}
              error={imageError ?? fieldErrors.logoUrl}
              onError={setImageError}
              onUploadStateChange={setIsLogoUploading}
              labels={{
                upload: tOverlay('image.upload'),
                remove: tOverlay('image.remove'),
                replace: tOverlay('image.replace'),
                retry: tOverlay('image.retry'),
                cancel: tOverlay('image.cancel'),
              }}
            />
            {!values.logoUrl && selectedAuthority?.logoUrl && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-xs">
                  {t('form.authorityLogoFallback')}
                </span>
                <TaxAuthorityLogo
                  src={selectedAuthority.logoUrl}
                  alt={selectedAuthority.name}
                  className="h-8 max-w-28"
                  layout="intrinsic"
                  fallback={<span className="text-xs font-semibold">—</span>}
                />
              </div>
            )}
          </div>
        </FormField>
        <FormField
          id="identifier-scheme-label"
          label={t('form.label')}
          description={t('overlayForm.help.label')}
          error={fieldErrors.label}
          help={
            <FormHelpDialogText title={t('form.label')} description={t('overlayForm.help.label')} />
          }
          variant="underline"
        >
          <Input
            id="identifier-scheme-label"
            value={values.label}
            maxLength={150}
            disabled={isPending || isLogoUploading}
            onChange={(event) => setField('label', event.target.value)}
          />
        </FormField>
        <FormField
          id="identifier-scheme-kind"
          label={t('form.kind')}
          description={t('overlayForm.help.kind')}
          error={fieldErrors.kind}
          help={
            <FormHelpDialogText title={t('form.kind')} description={t('overlayForm.help.kind')} />
          }
          variant="underline"
        >
          <Select
            value={values.kind}
            disabled={isPending}
            onValueChange={(value) => {
              if (!value) return;
              const kind = IDENTIFIER_SCHEME_KINDS.find((candidate) => candidate === value);
              if (kind) setField('kind', kind);
            }}
          >
            <SelectTrigger id="identifier-scheme-kind" className="w-full">
              <SelectValue>{t(`kinds.${values.kind}`)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {IDENTIFIER_SCHEME_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(`kinds.${kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('overlayForm.sections.validation')}
        </h3>
        <FormField
          id="identifier-scheme-example-value"
          label={t('form.exampleValue')}
          description={t('overlayForm.help.exampleValue')}
          help={
            <FormHelpDialogText
              title={t('form.exampleValue')}
              description={t('overlayForm.help.exampleValue')}
            />
          }
          variant="underline"
        >
          <Input
            id="identifier-scheme-example-value"
            value={values.exampleValue}
            autoComplete="off"
            maxLength={200}
            className="font-mono"
            disabled={isPending}
            onChange={(event) => setField('exampleValue', event.target.value)}
          />
        </FormField>
        <FormField
          id="identifier-scheme-format"
          label={t('form.formatRegex')}
          description={t('overlayForm.help.formatRegex')}
          error={fieldErrors.formatRegex}
          help={
            <FormHelpDialogText
              title={t('form.formatRegex')}
              description={t('overlayForm.help.formatRegex')}
            />
          }
          variant="underline"
        >
          <Input
            id="identifier-scheme-format"
            value={values.formatRegex}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            disabled={isPending}
            onChange={(event) => setField('formatRegex', event.target.value)}
          />
        </FormField>
        <BooleanSetting
          id="identifier-scheme-format-confirmed"
          label={t('form.formatConfirmed')}
          description={t('overlayForm.help.formatConfirmed')}
          error={fieldErrors.formatConfirmed}
          help={
            <FormHelpDialogText
              title={t('form.formatConfirmed')}
              description={t('overlayForm.help.formatConfirmed')}
            />
          }
          checked={values.formatConfirmed}
          disabled={isPending}
          onCheckedChange={(checked) => {
            const nextValues = {
              ...values,
              formatConfirmed: checked,
              ...(checked ? {} : { formatRegex: '' }),
            };
            setValues(nextValues);
            setFieldErrors(
              hasAttemptedSubmit.current
                ? getFieldErrors(nextValues)
                : (current) => ({
                    ...current,
                    formatConfirmed: undefined,
                    ...(!checked ? { formatRegex: undefined } : {}),
                  }),
            );
          }}
        />
        <BooleanSetting
          id="identifier-scheme-enabled"
          label={t('form.enabled')}
          description={t('overlayForm.help.enabled')}
          help={
            <FormHelpDialogText
              title={t('form.enabled')}
              description={t('overlayForm.help.enabled')}
            />
          }
          checked={values.isEnabled}
          disabled={isPending}
          onCheckedChange={(checked) => setField('isEnabled', checked)}
        />
      </section>

      {submitError && (
        <p role="alert" className="text-destructive text-sm">
          {submitError}
        </p>
      )}

      <div className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex justify-end gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button
          type="button"
          variant="outline"
          onClick={props.onCancel}
          disabled={isPending}
          className="h-10"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isPending}
          aria-busy={isPending || undefined}
          className="h-10 min-w-28 gap-2"
        >
          {isPending ? (
            <Spinner size="sm" ariaLabel={t('form.saving')} />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden="true" />
          )}
          {isPending ? t('form.saving') : t('form.save')}
        </Button>
      </div>
    </form>
  );
}

/**
 * Aide contextuelle propre aux schémas d’identifiant.
 *
 * @param props Libellé du champ et explication métier traduite.
 * @returns Bouton ouvrant une aide accessible.
 */

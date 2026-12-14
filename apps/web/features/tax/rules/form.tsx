'use client';

/**
 * Formulaire contrôlé de création et de modification d’une règle fiscale.
 *
 * Les choix de création sont limités aux jeux en brouillon et aux types
 * d’obligations connus. La formule est validée comme objet JSON et
 * l’applicabilité/l’échéance correspondent strictement aux schémas API.
 *
 * @module features/tax/rules/form
 */
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { z } from 'zod';
import { BankIcon, Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  PlatformRulesControllerCreateBody,
  PlatformRulesControllerUpdateBody,
  RuleResponse,
  RuleSetResponse,
  TaxObligationTypeResponse,
} from '@workspace/contracts';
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

import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { JsonValueEditorDialog } from '@/components/common/json-value-editor-dialog';
import { toJsonPreviewValue } from '@/components/common/json-value-preview';
import type { JsonPreviewValue } from '@/components/common/json-value-preview';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormHelpDialogText } from '@/components/form/form-help';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useEnabledCountries } from '@/features/reference/hooks';
import {
  useCreateTaxRule,
  useAllTaxObligationTypes,
  useAllTaxRuleSets,
  useTaxRule,
  useTaxRuleSet,
  useUpdateTaxRule,
} from '@/features/tax/hooks';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { getTaxRuleDueDateDay } from './presentation';
import { TaxRuleApplicabilityBadges } from './rule-badges';
import { TaxRuleSetReference } from './rule-set-reference';
import { TaxJsonValuePreview } from '../tax-json-value-preview';

type ValidationKey =
  | 'form.validation.authorityRequired'
  | 'form.validation.ruleSetRequired'
  | 'form.validation.obligationTypeRequired'
  | 'form.validation.dueDateDay';

const NO_AUTHORITY = 'none';

/** Construit les validateurs du formulaire avec des messages localisés. */
function createSchema(t: (key: ValidationKey) => string, requireAuthority: boolean) {
  return z
    .object({
      authorityId: z.string(),
      ruleSetId: z.string().min(1, t('form.validation.ruleSetRequired')),
      obligationTypeId: z.string().min(1, t('form.validation.obligationTypeRequired')),
      dueDateDay: z
        .string()
        .regex(/^(?:[1-9]|1\d|2[0-8])$/, t('form.validation.dueDateDay'))
        .transform(Number),
    })
    .superRefine((values, context) => {
      if (requireAuthority && !values.authorityId) {
        context.addIssue({
          code: 'custom',
          path: ['authorityId'],
          message: t('form.validation.authorityRequired'),
        });
      }
    });
}

type FormSchema = ReturnType<typeof createSchema>;
type FormValues = z.input<FormSchema>;
type FormFieldName = keyof FormValues;

/** Formate une règle existante dans les contrôles du formulaire. */
function getInitialValues(initial?: RuleResponse, parentAuthorityId?: string | null): FormValues {
  if (!initial) {
    return {
      authorityId: '',
      ruleSetId: '',
      obligationTypeId: '',
      dueDateDay: '1',
    };
  }
  return {
    authorityId: parentAuthorityId ?? '',
    ruleSetId: initial.ruleSetId,
    obligationTypeId: initial.obligationTypeId,
    dueDateDay: String(getTaxRuleDueDateDay(initial.dueDateRule) ?? 1),
  };
}

/** Valide le type racine attendu par les expressions API Tax. */
function getInitialJsonObject(value: unknown): Record<string, JsonPreviewValue> {
  const parsed = toJsonPreviewValue(value);
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new TypeError('Tax rule expression must be a JSON object.');
  }
  return parsed;
}

/** Associe chaque erreur Zod à un champ de formulaire accessible. */
function getFieldErrors(error: z.ZodError): Partial<Record<FormFieldName, string>> {
  const errors: Partial<Record<FormFieldName, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      field === 'authorityId' ||
      field === 'ruleSetId' ||
      field === 'obligationTypeId' ||
      field === 'dueDateDay'
    ) {
      errors[field] ??= issue.message;
    }
  }
  return errors;
}

/**
 * Charge les données nécessaires au formulaire d’overlay puis protège
 * l’édition des règles dont le jeu parent n’est plus un brouillon.
 *
 * @param props Mode, identifiant éventuel et callbacks du cycle overlay.
 * @returns Formulaire contrôlé ou état contextualisé de chargement/erreur.
 */
export function TaxRuleForm({ mode, id, onSuccess, onCancel }: ResourceFormProps) {
  const t = useTranslations('admin.tax.rules');
  const detail = useTaxRule(id ?? '', { enabled: mode === 'edit' && Boolean(id) });
  const initial = detail.data;
  const parent = useTaxRuleSet(initial?.ruleSetId ?? '', {
    enabled: mode === 'edit' && Boolean(initial?.ruleSetId),
  });
  const ruleSetsQuery = useAllTaxRuleSets({ status: 'draft' }, { enabled: mode === 'create' });
  const obligationTypesQuery = useAllTaxObligationTypes(
    { isActive: 'true' },
    { enabled: mode === 'create' },
  );
  const countriesQuery = useEnabledCountries();

  if (mode === 'edit' && !id) {
    return <ErrorState error={t('detail.notFound')} retryable={false} />;
  }
  if (mode === 'edit' && detail.isPending) {
    return <LoadingState variant="centered" label={t('form.loading')} />;
  }
  if (mode === 'edit' && (detail.isError || !initial)) {
    return (
      <ErrorState
        error={detail.error ?? t('detail.notFound')}
        onRetry={() => void detail.refetch()}
        isPending={detail.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }
  if (mode === 'edit' && parent.isPending) {
    return <LoadingState variant="centered" label={t('form.loadingParent')} />;
  }
  if (mode === 'edit' && (parent.isError || parent.data?.status !== 'draft')) {
    return (
      <ErrorState
        error={parent.error ?? t('form.draftOnly')}
        title={t('form.draftOnly')}
        onRetry={() => void parent.refetch()}
        isPending={parent.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }
  if (mode === 'create' && (ruleSetsQuery.isPending || obligationTypesQuery.isPending)) {
    return (
      <LoadingState
        variant="centered"
        label={t('form.loadingReferences')}
        description={t('form.loadingReferencesDescription')}
      />
    );
  }
  if (mode === 'create' && ruleSetsQuery.isError) {
    return (
      <ErrorState
        error={ruleSetsQuery.error}
        title={t('form.ruleSetsError')}
        onRetry={() => void ruleSetsQuery.refetch()}
        isPending={ruleSetsQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }
  if (mode === 'create' && obligationTypesQuery.isError) {
    return (
      <ErrorState
        error={obligationTypesQuery.error}
        title={t('form.obligationTypesError')}
        onRetry={() => void obligationTypesQuery.refetch()}
        isPending={obligationTypesQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }
  if (mode === 'create' && countriesQuery.isError) {
    return (
      <ErrorState
        error={countriesQuery.error}
        title={t('form.countriesError')}
        onRetry={() => void countriesQuery.refetch()}
        isPending={countriesQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  return (
    <TaxRuleFormBody
      key={mode === 'edit' ? initial?.id : 'create'}
      initial={mode === 'edit' ? initial : undefined}
      parent={mode === 'edit' ? parent.data : undefined}
      ruleSets={
        mode === 'create'
          ? (ruleSetsQuery.data ?? []).filter((ruleSet) => ruleSet.status === 'draft')
          : []
      }
      obligationTypes={mode === 'create' ? (obligationTypesQuery.data ?? []) : []}
      countries={countriesQuery.data ?? []}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

interface TaxRuleFormBodyProps {
  /** Règle initiale en mode édition; absente en création. */
  initial?: RuleResponse;
  /** Jeu parent chargé et vérifié en brouillon lors d’une édition. */
  parent?: RuleSetResponse;
  /** Jeux proposés, filtrés aux brouillons lors de leur sélection. */
  ruleSets: RuleSetResponse[];
  /** Types d’obligations disponibles lors d’une création. */
  obligationTypes: TaxObligationTypeResponse[];
  /** Pays utilisés pour localiser les jeux et les administrations proposées. */
  countries: NonNullable<ReturnType<typeof useEnabledCountries>['data']>;
  /** Callback de succès qui ferme l’overlay et invalide ses données. */
  onSuccess: () => void;
  /** Callback d’annulation sans mutation. */
  onCancel: () => void;
}

/** Formulaire métier qui transforme ses champs en bodies OpenAPI stricts. */
function TaxRuleFormBody({
  initial,
  parent,
  ruleSets,
  obligationTypes,
  countries,
  onSuccess,
  onCancel,
}: TaxRuleFormBodyProps) {
  const t = useTranslations('admin.tax.rules');
  const locale = useLocale();
  const schema = useMemo(() => createSchema((key) => t(key), !initial), [initial, t]);
  const countryByCode = useMemo(
    () => Object.fromEntries(countries.map((country) => [country.code, country])),
    [countries],
  );
  const [values, setValues] = useState<FormValues>(() =>
    getInitialValues(initial, parent?.authorityId),
  );
  const [applicability, setApplicability] = useState<Record<string, JsonPreviewValue>>(() => {
    const current = getInitialJsonObject(initial?.applicability ?? {});
    if (parent) current.country_code = parent.countryCode;
    return current;
  });
  const [formula, setFormula] = useState<Record<string, JsonPreviewValue>>(() =>
    getInitialJsonObject(initial?.formula ?? {}),
  );
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FormFieldName, string>>>({});
  const [formError, setFormError] = useState<Error | null>(null);
  const authorityById = useMemo(() => {
    const authorities = new Map<string, NonNullable<TaxObligationTypeResponse['authority']>>();
    for (const obligationType of obligationTypes) {
      if (obligationType.isActive && obligationType.authority) {
        authorities.set(obligationType.authority.id, obligationType.authority);
      }
    }
    return authorities;
  }, [obligationTypes]);
  const availableAuthorities = useMemo(
    () =>
      [...authorityById.values()]
        .filter((authority) => ruleSets.some((ruleSet) => ruleSet.authorityId === authority.id))
        .sort((left, right) => left.name.localeCompare(right.name, locale)),
    [authorityById, locale, ruleSets],
  );
  const hasUnassignedReferences =
    ruleSets.some((ruleSet) => !ruleSet.authorityId) &&
    obligationTypes.some((type) => type.isActive && !type.authority);
  const availableRuleSets = useMemo(
    () =>
      ruleSets.filter((ruleSet) =>
        values.authorityId === NO_AUTHORITY
          ? !ruleSet.authorityId
          : Boolean(values.authorityId) && ruleSet.authorityId === values.authorityId,
      ),
    [ruleSets, values.authorityId],
  );
  const availableObligationTypes = useMemo(
    () =>
      obligationTypes.filter(
        (type) =>
          type.isActive &&
          (values.authorityId === NO_AUTHORITY
            ? !type.authority
            : Boolean(values.authorityId) && type.authority?.id === values.authorityId),
      ),
    [obligationTypes, values.authorityId],
  );
  const create = useCreateTaxRule();
  const update = useUpdateTaxRule();
  const isPending = create.isPending || update.isPending;
  const selectedRuleSet =
    availableRuleSets.find((ruleSet) => ruleSet.id === values.ruleSetId) ?? parent;
  const selectedType = obligationTypes.find((type) => type.id === values.obligationTypeId);
  const selectedAuthority = authorityById.get(values.authorityId);
  const selectedCountry = selectedRuleSet ? countryByCode[selectedRuleSet.countryCode] : undefined;
  const lockedCountryCode = selectedRuleSet?.countryCode;

  const setField = <K extends FormFieldName>(field: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  };

  const selectAuthority = (authorityId: string) => {
    setValues((current) => ({
      ...current,
      authorityId,
      ruleSetId: '',
      obligationTypeId: '',
    }));
    setApplicability((current) => {
      const next = { ...current };
      delete next.country_code;
      return next;
    });
    setFieldErrors({});
    setFormError(null);
  };

  const selectRuleSet = (ruleSetId: string) => {
    setField('ruleSetId', ruleSetId);
    const nextRuleSet = availableRuleSets.find((ruleSet) => ruleSet.id === ruleSetId);
    setApplicability((current) => {
      const next = { ...current };
      if (nextRuleSet) next.country_code = nextRuleSet.countryCode;
      else delete next.country_code;
      return next;
    });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = schema.safeParse(values);
    if (!result.success) {
      setFieldErrors(getFieldErrors(result.error));
      setFormError(new Error(t('form.invalidForm')));
      return;
    }

    const dueDateRule = {
      type: 'day_of_next_month',
      day: result.data.dueDateDay,
    };
    setFieldErrors({});
    setFormError(null);

    try {
      if (initial) {
        const body: PlatformRulesControllerUpdateBody = {
          applicability,
          formula,
          dueDateRule,
        };
        await update.mutateAsync({
          id: initial.id,
          body,
          idempotencyKey: crypto.randomUUID(),
        });
      } else {
        const body: PlatformRulesControllerCreateBody = {
          ruleSetId: result.data.ruleSetId,
          obligationTypeId: result.data.obligationTypeId,
          applicability,
          formula,
          dueDateRule,
        };
        await create.mutateAsync({ body, idempotencyKey: crypto.randomUUID() });
      }
      onSuccess();
    } catch (error) {
      setFormError(error instanceof Error ? error : new Error(t('form.saveError')));
    }
  };

  const mutationError = create.isError ? create.error : update.error;

  return (
    <form className="flex min-h-full min-w-0 flex-col gap-6" onSubmit={submit} noValidate>
      {(formError || mutationError) && (
        <ErrorState
          error={formError ?? mutationError ?? t('form.saveError')}
          retryable={false}
          variant="inline"
          className="max-w-none"
        />
      )}

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.references')}
        </h3>
        <p className="text-muted-foreground text-sm">{t('form.sections.referencesDescription')}</p>
        {initial ? (
          <>
            <FormField id="ruleSetId" label={t('form.ruleSet')}>
              <TaxRuleSetReference id={initial.ruleSetId} record={parent} countries={countries} />
            </FormField>
            <FormField id="obligationTypeId" label={t('form.obligationType')}>
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{initial.obligationLabel}</span>
                <code className="text-muted-foreground font-mono text-xs">
                  {initial.obligationCode}
                </code>
              </span>
            </FormField>
          </>
        ) : (
          <>
            <FormField
              id="authorityId"
              label={t('form.authority')}
              required
              error={fieldErrors.authorityId}
              help={
                <FormHelpDialogText
                  title={t('form.authority')}
                  description={t('form.help.authority')}
                />
              }
              variant="underline"
            >
              <Select
                value={values.authorityId}
                onValueChange={(value) => selectAuthority(value ?? '')}
                disabled={isPending || (!availableAuthorities.length && !hasUnassignedReferences)}
              >
                <SelectTrigger
                  id="authorityId"
                  className="h-12"
                  aria-invalid={Boolean(fieldErrors.authorityId)}
                >
                  <SelectValue placeholder={t('form.selectAuthority')}>
                    {values.authorityId === NO_AUTHORITY ? (
                      t('form.noAuthority')
                    ) : selectedAuthority ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <TaxAuthorityLogo
                          src={selectedAuthority.logoUrl}
                          fallbackSrcs={[countryByCode[selectedAuthority.countryCode]?.logoUrl]}
                          alt=""
                          className="h-7 max-w-12"
                          layout="intrinsic"
                          fallback={
                            <HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />
                          }
                        />
                        <span className="min-w-0 truncate">{selectedAuthority.name}</span>
                      </span>
                    ) : null}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {availableAuthorities.map((authority) => {
                    const country = countryByCode[authority.countryCode];
                    return (
                      <SelectItem key={authority.id} value={authority.id}>
                        <span className="flex min-w-0 items-center gap-2">
                          <TaxAuthorityLogo
                            src={authority.logoUrl}
                            fallbackSrcs={[country?.logoUrl]}
                            alt=""
                            className="size-7"
                            fallback={
                              <HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />
                            }
                          />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate">{authority.name}</span>
                            <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                              <code className="font-mono">{authority.code}</code>
                              <CountryCodeDisplay
                                code={authority.countryCode}
                                countryByCode={countryByCode}
                                displayLocale={locale}
                                globalLabel={t('values.supranational')}
                              />
                            </span>
                          </span>
                        </span>
                      </SelectItem>
                    );
                  })}
                  {hasUnassignedReferences && (
                    <SelectItem value={NO_AUTHORITY}>{t('form.noAuthority')}</SelectItem>
                  )}
                </SelectContent>
              </Select>
              {!availableAuthorities.length && !hasUnassignedReferences && (
                <p className="text-muted-foreground text-sm">{t('form.noCompatibleAuthorities')}</p>
              )}
            </FormField>

            <FormField
              id="ruleSetId"
              label={t('form.ruleSet')}
              required
              error={fieldErrors.ruleSetId}
              help={
                <FormHelpDialogText
                  title={t('form.ruleSet')}
                  description={t('form.help.ruleSet')}
                />
              }
              variant="underline"
            >
              <Select
                value={values.ruleSetId}
                onValueChange={(value) => selectRuleSet(value ?? '')}
                disabled={isPending || !values.authorityId || availableRuleSets.length === 0}
              >
                <SelectTrigger
                  id="ruleSetId"
                  className="h-12"
                  aria-invalid={Boolean(fieldErrors.ruleSetId)}
                >
                  <SelectValue placeholder={t('form.selectRuleSet')}>
                    {selectedRuleSet ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <TaxAuthorityLogo
                          src={selectedAuthority?.logoUrl}
                          fallbackSrcs={[selectedCountry?.logoUrl]}
                          alt=""
                          className="h-7 max-w-12"
                          layout="intrinsic"
                          fallback={
                            <HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />
                          }
                        />
                        <span className="min-w-0 truncate">{selectedRuleSet.name}</span>
                      </span>
                    ) : null}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {availableRuleSets.map((ruleSet) => {
                    const authority = authorityById.get(ruleSet.authorityId ?? '');
                    const country = countryByCode[ruleSet.countryCode];
                    return (
                      <SelectItem key={ruleSet.id} value={ruleSet.id}>
                        <span className="flex min-w-0 items-center gap-2">
                          <TaxAuthorityLogo
                            src={authority?.logoUrl}
                            fallbackSrcs={[country?.logoUrl]}
                            alt=""
                            className="size-7"
                            fallback={
                              <HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />
                            }
                          />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate">{ruleSet.name}</span>
                            <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                              <code className="font-mono">
                                {ruleSet.code} · v{ruleSet.version}
                              </code>
                              <CountryCodeDisplay
                                code={ruleSet.countryCode}
                                countryByCode={countryByCode}
                                displayLocale={locale}
                                globalLabel={t('values.supranational')}
                              />
                            </span>
                          </span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {values.authorityId && availableRuleSets.length === 0 && (
                <p className="text-muted-foreground text-sm">{t('form.noRuleSetsForAuthority')}</p>
              )}
            </FormField>

            <FormField
              id="obligationTypeId"
              label={t('form.obligationType')}
              required
              error={fieldErrors.obligationTypeId}
              help={
                <FormHelpDialogText
                  title={t('form.obligationType')}
                  description={t('form.help.obligationType')}
                />
              }
              variant="underline"
            >
              <Select
                value={values.obligationTypeId}
                onValueChange={(value) => setField('obligationTypeId', value ?? '')}
                disabled={isPending || !values.authorityId || availableObligationTypes.length === 0}
              >
                <SelectTrigger
                  id="obligationTypeId"
                  className="h-12"
                  aria-invalid={Boolean(fieldErrors.obligationTypeId)}
                >
                  <SelectValue placeholder={t('form.selectObligationType')}>
                    {selectedType ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <TaxAuthorityLogo
                          src={selectedType.logoUrl}
                          fallbackSrcs={[selectedType.authority?.logoUrl, selectedCountry?.logoUrl]}
                          alt=""
                          className="h-7 max-w-12"
                          layout="intrinsic"
                          fallback={
                            <HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />
                          }
                        />
                        <span className="min-w-0 truncate">{selectedType.label}</span>
                      </span>
                    ) : null}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {availableObligationTypes.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      <span className="flex min-w-0 items-center gap-2">
                        <TaxAuthorityLogo
                          src={type.logoUrl}
                          fallbackSrcs={[
                            type.authority?.logoUrl,
                            countryByCode[
                              type.countryCode ??
                                type.authority?.countryCode ??
                                selectedRuleSet?.countryCode ??
                                ''
                            ]?.logoUrl,
                          ]}
                          alt=""
                          className="size-7"
                          fallback={
                            <HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />
                          }
                        />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{type.label}</span>
                          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                            <code className="font-mono">{type.code}</code>
                            <Badge variant="secondary">{t('values.active')}</Badge>
                          </span>
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {values.authorityId && availableObligationTypes.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  {t('form.noObligationTypesForAuthority')}
                </p>
              )}
            </FormField>
          </>
        )}
        {selectedRuleSet && (
          <p className="text-muted-foreground text-sm">
            {t('form.selectedRuleSet', {
              name: selectedRuleSet.name,
              country: selectedCountry
                ? getLocalizedCountryName(
                    selectedRuleSet.countryCode,
                    locale,
                    locale.startsWith('fr') ? selectedCountry.nameFr : selectedCountry.nameEn,
                  )
                : selectedRuleSet.countryCode,
            })}
          </p>
        )}
        {selectedType && (
          <p className="text-muted-foreground text-sm">
            {t('form.selectedObligationType', {
              name: selectedType.label,
              code: selectedType.code,
            })}
          </p>
        )}
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.applicability')}
        </h3>
        <p className="text-muted-foreground text-sm">
          {t('form.sections.applicabilityDescription')}
        </p>
        <FormField
          id="applicability"
          label={t('form.applicability')}
          help={
            <FormHelpDialogText
              title={t('form.applicability')}
              description={t('form.help.applicability')}
            />
          }
        >
          <div className="space-y-3">
            <JsonValueEditorDialog
              label={t('form.applicability')}
              value={applicability}
              onChange={setApplicability}
              lockedKeys={lockedCountryCode ? ['country_code'] : []}
              disabled={isPending}
              triggerLabel={t('form.editApplicability')}
            />
            {lockedCountryCode && selectedCountry && (
              <p className="text-muted-foreground text-sm">
                {t('form.countryFromRuleSet', {
                  country: getLocalizedCountryName(
                    lockedCountryCode,
                    locale,
                    locale.startsWith('fr') ? selectedCountry.nameFr : selectedCountry.nameEn,
                  ),
                })}
              </p>
            )}
            <TaxRuleApplicabilityBadges applicability={applicability} countries={countries} />
            {Object.keys(applicability).length > 0 && (
              <TaxJsonValuePreview
                label={t('form.applicability')}
                value={applicability}
                currencyCode={selectedCountry?.defaultCurrency}
                countries={countries}
                className="rounded-sm"
              />
            )}
          </div>
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.calculation')}
        </h3>
        <p className="text-muted-foreground text-sm">{t('form.sections.calculationDescription')}</p>
        <FormField
          id="formula"
          label={t('form.formula')}
          help={
            <FormHelpDialogText title={t('form.formula')} description={t('form.help.formula')} />
          }
        >
          <div className="space-y-3">
            <JsonValueEditorDialog
              label={t('form.formula')}
              value={formula}
              onChange={setFormula}
              disabled={isPending}
              triggerLabel={t('form.editFormula')}
            />
            {Object.keys(formula).length > 0 && (
              <TaxJsonValuePreview
                label={t('form.formula')}
                value={formula}
                currencyCode={selectedCountry?.defaultCurrency}
                countries={countries}
              />
            )}
          </div>
        </FormField>
        <FormField
          id="dueDateDay"
          label={t('form.dueDateDay')}
          required
          error={fieldErrors.dueDateDay}
          description={t('form.dueDateDescription')}
          help={
            <FormHelpDialogText
              title={t('form.dueDateDay')}
              description={t('form.help.dueDateDay')}
            />
          }
          variant="underline"
        >
          <Input
            id="dueDateDay"
            type="number"
            min={1}
            max={28}
            step={1}
            value={values.dueDateDay}
            onChange={(event) => setField('dueDateDay', event.target.value)}
            aria-invalid={Boolean(fieldErrors.dueDateDay)}
            disabled={isPending}
            className="h-12"
          />
        </FormField>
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
        <Button type="submit" disabled={isPending} className="h-10 w-full gap-2 sm:w-auto">
          {isPending ? (
            <Spinner className="size-4" />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />
          )}
          {isPending ? t('actions.saving') : t('actions.save')}
        </Button>
      </footer>
    </form>
  );
}

TaxRuleForm.displayName = 'TaxRuleForm';

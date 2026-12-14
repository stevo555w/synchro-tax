'use client';

/**
 * Formulaire contrôlé de création et de modification d’un scénario de test.
 *
 * Les champs numériques sont déduits de la formule sélectionnée; les sorties
 * attendues proviennent exclusivement d'une prévisualisation serveur.
 *
 * @module features/tax/rule-test-cases/form
 */
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { z } from 'zod';
import { Cancel01Icon, File02Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type {
  CountryResponse,
  PlatformRuleTestCasesControllerCreateBody,
  PlatformRuleTestCasesControllerUpdateBody,
  RuleResponse,
  RuleSetResponse,
  TaxObligationTypeResponse,
  RuleTestCaseResponse,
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
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import type { JsonPreviewValue } from '@/components/common/json-value-preview';
import { toJsonPreviewValue } from '@/components/common/json-value-preview';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { LoadingState } from '@/components/layout/loading-state';
import { Spinner } from '@/components/common/loading';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { useDebounce } from '@/hooks/use-debounce';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { useEnabledCountries } from '@/features/reference/hooks';
import {
  useCreateTaxRuleTestCase,
  useAllTaxObligationTypes,
  useAllTaxRuleSets,
  useAllTaxRules,
  usePreviewTaxRuleTestCase,
  useTaxRule,
  useTaxRuleSet,
  useTaxRuleTestCase,
  useUpdateTaxRuleTestCase,
} from '@/features/tax/hooks';

import { TaxRuleTestCaseRuleReference } from './rule-reference';
import { getExpectedTaxAmount, getTaxFormulaInputKeys } from './presentation';
import { TaxRuleTestCaseRunForm } from './run-form';
import { TaxJsonKeyLabel, TaxJsonValuePreview } from '../tax-json-value-preview';

type ValidationKey =
  'form.validation.nameRequired' | 'form.validation.nameLimit' | 'form.validation.ruleRequired';

type JsonObject = Record<string, JsonPreviewValue>;

/** Construit les validateurs du formulaire avec des messages localisés. */
function createSchema(t: (key: ValidationKey) => string) {
  return z.object({
    ruleId: z.string().min(1, t('form.validation.ruleRequired')),
    name: z
      .string()
      .trim()
      .min(1, t('form.validation.nameRequired'))
      .max(120, t('form.validation.nameLimit')),
  });
}

type FormSchema = ReturnType<typeof createSchema>;
type FormValues = Pick<z.input<FormSchema>, 'ruleId' | 'name'>;
type FormFieldName = 'ruleId' | 'name';

/** Valeurs affichées pour un nouveau scénario. */
function getInitialValues(initial?: RuleTestCaseResponse): FormValues {
  return {
    ruleId: initial?.ruleId ?? '',
    name: initial?.name ?? '',
  };
}

/** Valide l'objet JSON initial avant de le projeter vers les champs du formulaire. */
function getInitialJsonObject(value: unknown): JsonObject {
  const parsed = toJsonPreviewValue(value);
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new TypeError('Tax test-case values must be JSON objects.');
  }
  return parsed;
}

function getFormulaInputs(
  formula: Record<string, unknown>,
  countryCode: string | undefined,
  current: JsonObject = {},
): JsonObject {
  const inputs: JsonObject = {};
  if (countryCode && /^[A-Z]{2}$/.test(countryCode)) {
    inputs.country_code = countryCode;
  }
  for (const key of getTaxFormulaInputKeys(formula)) {
    const value = current[key];
    inputs[key] = typeof value === 'number' ? String(value) : (value ?? '');
  }
  return inputs;
}

function getPreviewInputs(
  formulaInputKeys: string[],
  inputs: JsonObject,
  countryCode: string | undefined,
): Record<string, string | number> {
  const previewInputs: Record<string, string | number> = {};
  if (countryCode && /^[A-Z]{2}$/.test(countryCode)) {
    previewInputs.country_code = countryCode;
  }
  for (const key of formulaInputKeys) {
    const value = inputs[key];
    previewInputs[key] = typeof value === 'string' || typeof value === 'number' ? value : '';
  }
  return previewInputs;
}

function hasValidFormulaInputs(inputKeys: string[], inputs: Record<string, string | number>) {
  return inputKeys.every((key) => {
    const value = inputs[key];
    return (
      (typeof value === 'number' && Number.isFinite(value)) ||
      (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value))
    );
  });
}

/** Associe chaque erreur Zod à un champ accessible du formulaire. */
function getFieldErrors(error: z.ZodError): Partial<Record<FormFieldName, string>> {
  const errors: Partial<Record<FormFieldName, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === 'ruleId' || field === 'name') {
      errors[field] ??= issue.message;
    }
  }
  return errors;
}

/**
 * Sélectionne le formulaire d'exécution ou le formulaire de gestion selon
 * `formView`, sans mélanger leurs règles d'accès et leurs mutations.
 *
 * @param props Mode, sous-vue, identifiant éventuel et callbacks de l’overlay.
 * @returns Sous-formulaire de test en lecture seule ou formulaire de gestion.
 */
export function TaxRuleTestCaseForm(props: ResourceFormProps) {
  if (props.formView === 'test') {
    return <TaxRuleTestCaseRunForm id={props.id} onCancel={props.onCancel} />;
  }

  return <TaxRuleTestCaseEditorForm {...props} />;
}

/**
 * Charge les références et protège l’édition contre les jeux non brouillons.
 *
 * @param props Mode, identifiant éventuel et callbacks de l’overlay.
 * @returns Formulaire contrôlé ou état contextualisé de chargement/erreur.
 */
function TaxRuleTestCaseEditorForm({ mode, id, onSuccess, onCancel }: ResourceFormProps) {
  const t = useTranslations('admin.tax.ruleTestCases');
  const detail = useTaxRuleTestCase(id ?? '', { enabled: mode === 'edit' && Boolean(id) });
  const initial = detail.data;
  const parent = useTaxRuleSet(initial?.ruleSetId ?? '', {
    enabled: mode === 'edit' && Boolean(initial?.ruleSetId),
  });
  const ruleSetsQuery = useAllTaxRuleSets({}, { enabled: mode === 'create' });
  const rulesQuery = useAllTaxRules({}, { enabled: mode === 'create' });
  const obligationTypesQuery = useAllTaxObligationTypes({}, { enabled: mode === 'create' });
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
  if (
    mode === 'create' &&
    (ruleSetsQuery.isPending || rulesQuery.isPending || obligationTypesQuery.isPending)
  ) {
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
  if (mode === 'create' && rulesQuery.isError) {
    return (
      <ErrorState
        error={rulesQuery.error}
        title={t('form.rulesError')}
        onRetry={() => void rulesQuery.refetch()}
        isPending={rulesQuery.isFetching}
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
  if (countriesQuery.isError) {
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
    <TaxRuleTestCaseFormBody
      key={mode === 'edit' ? initial?.id : 'create'}
      initial={mode === 'edit' ? initial : undefined}
      ruleSet={mode === 'edit' ? parent.data : undefined}
      ruleSets={mode === 'create' ? (ruleSetsQuery.data ?? []) : []}
      rules={mode === 'create' ? (rulesQuery.data ?? []) : []}
      obligationTypes={mode === 'create' ? (obligationTypesQuery.data ?? []) : []}
      countries={countriesQuery.data ?? []}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}

interface TaxRuleTestCaseFormBodyProps {
  /** Scénario initial lorsque le formulaire édite une entrée existante. */
  initial?: RuleTestCaseResponse;
  /** Jeu parent vérifié en brouillon en mode édition. */
  ruleSet?: RuleSetResponse;
  /** Jeux pouvant contenir des règles modifiables. */
  ruleSets: RuleSetResponse[];
  /** Règles candidates à la création d’un scénario. */
  rules: RuleResponse[];
  /** Types d’obligation fournissant le logo de chaque règle. */
  obligationTypes: TaxObligationTypeResponse[];
  /** Référentiel pays utilisé dans la sélection des règles. */
  countries: CountryResponse[];
  /** Callback succès qui ferme l’overlay et invalide ses données. */
  onSuccess: () => void;
  /** Callback d’annulation sans mutation. */
  onCancel: () => void;
}

/** Transforme les champs éditables en bodies strictement typés OpenAPI. */
function TaxRuleTestCaseFormBody({
  initial,
  ruleSet,
  ruleSets,
  rules,
  obligationTypes,
  countries,
  onSuccess,
  onCancel,
}: TaxRuleTestCaseFormBodyProps) {
  const t = useTranslations('admin.tax.ruleTestCases');
  const schema = useMemo(() => createSchema((key) => t(key)), [t]);
  const initialRuleQuery = useTaxRule(initial?.ruleId ?? '', {
    enabled: Boolean(initial?.ruleId),
  });
  const ruleSetsById = useMemo(
    () => new Map(ruleSets.map((candidate) => [candidate.id, candidate])),
    [ruleSets],
  );
  const countriesByCode = useMemo(
    () => Object.fromEntries(countries.map((country) => [country.code, country])),
    [countries],
  );
  const obligationTypesById = useMemo(
    () => new Map(obligationTypes.map((obligationType) => [obligationType.id, obligationType])),
    [obligationTypes],
  );
  const draftRules = useMemo(
    () => rules.filter((rule) => ruleSetsById.get(rule.ruleSetId)?.status === 'draft'),
    [ruleSetsById, rules],
  );
  const create = useCreateTaxRuleTestCase();
  const update = useUpdateTaxRuleTestCase();
  const [values, setValues] = useState<FormValues>(() => getInitialValues(initial));
  const [inputValues, setInputValues] = useState<JsonObject>(() =>
    getInitialJsonObject(initial?.inputs ?? {}),
  );
  const [inputsChanged, setInputsChanged] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FormFieldName, string>>>({});
  const [formError, setFormError] = useState<Error | null>(null);
  const isSaving = create.isPending || update.isPending;
  const selectedRule =
    draftRules.find((candidate) => candidate.id === values.ruleId) ?? initialRuleQuery.data;
  const selectedObligationType = selectedRule
    ? obligationTypesById.get(selectedRule.obligationTypeId)
    : undefined;
  const selectedRuleSet =
    (selectedRule ? ruleSetsById.get(selectedRule.ruleSetId) : undefined) ?? ruleSet;
  const inputs = useMemo(
    () =>
      selectedRule
        ? getFormulaInputs(selectedRule.formula, selectedRuleSet?.countryCode, inputValues)
        : inputValues,
    [inputValues, selectedRule, selectedRuleSet?.countryCode],
  );
  const formulaInputKeys = useMemo(
    () => (selectedRule ? getTaxFormulaInputKeys(selectedRule.formula) : []),
    [selectedRule],
  );
  const previewInputs = useMemo(
    () => getPreviewInputs(formulaInputKeys, inputs, selectedRuleSet?.countryCode),
    [formulaInputKeys, inputs, selectedRuleSet?.countryCode],
  );
  const debouncedPreviewInputs = useDebounce(previewInputs, 350);
  const previewInputsSettled =
    JSON.stringify(previewInputs) === JSON.stringify(debouncedPreviewInputs);
  const previewRequired = !initial || inputsChanged;
  const previewInputsValid = hasValidFormulaInputs(formulaInputKeys, previewInputs);
  const preview = usePreviewTaxRuleTestCase(selectedRule?.id ?? '', debouncedPreviewInputs, {
    enabled: Boolean(selectedRule) && previewRequired && previewInputsValid && previewInputsSettled,
  });
  const expected = useMemo(
    () =>
      initial && !inputsChanged
        ? getInitialJsonObject(initial.expected)
        : getInitialJsonObject(
            previewInputsSettled && !preview.isFetching && !preview.isError
              ? (preview.data?.expected ?? {})
              : {},
          ),
    [
      initial,
      inputsChanged,
      preview.data,
      preview.isError,
      preview.isFetching,
      previewInputsSettled,
    ],
  );
  const previewReady =
    !previewRequired ||
    (previewInputsSettled && !preview.isFetching && !preview.isError && Boolean(preview.data));
  const canSave =
    !isSaving && previewReady && (!previewRequired || getExpectedTaxAmount(expected) !== null);

  if (initial && initialRuleQuery.isPending) {
    return <LoadingState variant="centered" label={t('form.loadingRule')} />;
  }
  if (initial && (initialRuleQuery.isError || !initialRuleQuery.data)) {
    return (
      <ErrorState
        error={initialRuleQuery.error ?? t('values.ruleUnavailable')}
        onRetry={() => void initialRuleQuery.refetch()}
        isPending={initialRuleQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const setField = <K extends keyof FormValues>(field: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  };

  const setInputField = (field: string, value: string) => {
    setInputValues((current) => ({ ...current, [field]: value }));
    setInputsChanged(true);
    setFormError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = schema.safeParse(values);
    if (!result.success) {
      setFieldErrors(getFieldErrors(result.error));
      setFormError(new Error(t('form.invalidForm')));
      return;
    }
    if (!selectedRule || (previewRequired && !previewReady)) {
      setFormError(new Error(t('form.previewRequired')));
      return;
    }
    if (getExpectedTaxAmount(expected) === null) {
      setFormError(new Error(t('form.validation.expectedAmount')));
      return;
    }

    setFieldErrors({});
    setFormError(null);
    try {
      if (initial) {
        const body: PlatformRuleTestCasesControllerUpdateBody = {
          name: result.data.name,
        };
        if (inputsChanged) {
          body.inputs = previewInputs;
          body.expected = expected;
        }
        await update.mutateAsync({
          id: initial.id,
          body,
          idempotencyKey: crypto.randomUUID(),
        });
      } else {
        const body: PlatformRuleTestCasesControllerCreateBody = {
          ruleId: result.data.ruleId,
          name: result.data.name,
          inputs: previewInputs,
          expected,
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
          {t('form.sections.identity')}
        </h3>
        {initial ? (
          <FormField id="ruleId" label={t('form.rule')}>
            <TaxRuleTestCaseRuleReference
              id={initial.ruleId}
              ruleSetRecord={ruleSet}
              countries={countries}
            />
          </FormField>
        ) : (
          <>
            <FormField
              id="ruleId"
              label={t('form.rule')}
              required
              error={fieldErrors.ruleId}
              help={<FormHelpDialogText title={t('form.rule')} description={t('form.help.rule')} />}
              variant="underline"
            >
              <Select
                value={values.ruleId}
                onValueChange={(value) => {
                  const ruleId = value ?? '';
                  const candidate = draftRules.find((rule) => rule.id === ruleId);
                  const candidateRuleSet = candidate
                    ? ruleSetsById.get(candidate.ruleSetId)
                    : undefined;
                  setField('ruleId', ruleId);
                  setInputValues(
                    candidate
                      ? getFormulaInputs(candidate.formula, candidateRuleSet?.countryCode)
                      : {},
                  );
                  setInputsChanged(true);
                }}
                disabled={isSaving || draftRules.length === 0}
              >
                <SelectTrigger
                  id="ruleId"
                  className="h-12"
                  aria-invalid={Boolean(fieldErrors.ruleId)}
                >
                  <SelectValue placeholder={t('form.selectRule')}>
                    {selectedRule ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <TaxAuthorityLogo
                          src={selectedObligationType?.logoUrl}
                          fallbackSrcs={[
                            selectedObligationType?.authority?.logoUrl,
                            selectedRuleSet
                              ? countriesByCode[selectedRuleSet.countryCode]?.logoUrl
                              : undefined,
                          ]}
                          alt=""
                          className="size-7"
                          fallback={
                            <HugeiconsIcon icon={File02Icon} className="size-4" aria-hidden />
                          }
                        />
                        <span className="min-w-0 truncate">
                          {selectedRule.obligationLabel}
                          <span className="text-muted-foreground ms-2 font-mono text-xs">
                            {selectedRule.obligationCode}
                          </span>
                        </span>
                      </span>
                    ) : null}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {draftRules.map((candidate) => {
                    const candidateRuleSet = ruleSetsById.get(candidate.ruleSetId);
                    const obligationType = obligationTypesById.get(candidate.obligationTypeId);
                    return (
                      <SelectItem key={candidate.id} value={candidate.id}>
                        <span className="flex min-w-0 items-center gap-2">
                          <TaxAuthorityLogo
                            src={obligationType?.logoUrl}
                            fallbackSrcs={[
                              obligationType?.authority?.logoUrl,
                              candidateRuleSet
                                ? countriesByCode[candidateRuleSet.countryCode]?.logoUrl
                                : undefined,
                            ]}
                            alt=""
                            className="size-7"
                            fallback={
                              <HugeiconsIcon icon={File02Icon} className="size-4" aria-hidden />
                            }
                          />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate">{candidate.obligationLabel}</span>
                            <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
                              <code className="font-mono">{candidate.obligationCode}</code>
                            </span>
                          </span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {draftRules.length === 0 && (
                <p className="text-muted-foreground text-sm">{t('form.noDraftRules')}</p>
              )}
            </FormField>
          </>
        )}

        <FormField
          id="name"
          label={t('form.name')}
          required
          error={fieldErrors.name}
          help={<FormHelpDialogText title={t('form.name')} description={t('form.help.name')} />}
          variant="underline"
        >
          <Input
            id="name"
            value={values.name}
            maxLength={120}
            aria-invalid={Boolean(fieldErrors.name)}
            onChange={(event) => setField('name', event.target.value)}
            disabled={isSaving}
            className="h-12"
          />
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.inputs')}
        </h3>
        <FormField
          id="inputs"
          label={t('form.inputs')}
          help={<FormHelpDialogText title={t('form.inputs')} description={t('form.help.inputs')} />}
          variant="underline"
        >
          <div className="space-y-4">
            {selectedRule && (
              <div className="grid gap-4 sm:grid-cols-2">
                {selectedRuleSet?.countryCode && /^[A-Z]{2}$/.test(selectedRuleSet.countryCode) && (
                  <div className="space-y-2">
                    <span className="text-foreground text-sm font-medium">
                      <TaxJsonKeyLabel name="country_code" />
                    </span>
                    <div className="border-input bg-background flex h-11 items-center gap-2 rounded-md border px-3">
                      <CountryLogo
                        countryCode={selectedRuleSet.countryCode}
                        logoUrl={countriesByCode[selectedRuleSet.countryCode]?.logoUrl}
                        className="size-5"
                      />
                      <code className="font-mono text-sm">{selectedRuleSet.countryCode}</code>
                    </div>
                  </div>
                )}
                {formulaInputKeys.map((key) => (
                  <div key={key} className="space-y-2">
                    <label
                      htmlFor={`formula-input-${key}`}
                      className="text-foreground text-sm font-medium"
                    >
                      <TaxJsonKeyLabel name={key} />
                    </label>
                    <Input
                      id={`formula-input-${key}`}
                      type="number"
                      step="any"
                      value={
                        typeof inputs[key] === 'string' || typeof inputs[key] === 'number'
                          ? String(inputs[key])
                          : ''
                      }
                      onChange={(event) => setInputField(key, event.target.value)}
                      disabled={isSaving}
                      required
                      className="h-11"
                    />
                  </div>
                ))}
              </div>
            )}
            {selectedRule && formulaInputKeys.length === 0 && (
              <p className="text-muted-foreground text-sm">{t('form.noFormulaInputs')}</p>
            )}
            {!selectedRule && (
              <p className="text-muted-foreground text-sm">{t('form.selectRuleFirst')}</p>
            )}
            {(selectedRule || Object.keys(inputs).length > 0) && (
              <div className="grid gap-3 lg:grid-cols-2">
                <TaxJsonValuePreview
                  label={t('form.calculationResources')}
                  value={inputs}
                  valueTone="input"
                  currencyCode={
                    typeof selectedRule?.formula.currency === 'string'
                      ? selectedRule.formula.currency
                      : selectedRuleSet
                        ? countriesByCode[selectedRuleSet.countryCode]?.defaultCurrency
                        : undefined
                  }
                  countries={countries}
                  className="h-full"
                />
                {selectedRule && (
                  <TaxJsonValuePreview
                    label={t('form.ruleFormula')}
                    value={toJsonPreviewValue(selectedRule.formula)}
                    valueTone="formula"
                    currencyCode={
                      typeof selectedRule.formula.currency === 'string'
                        ? selectedRule.formula.currency
                        : selectedRuleSet
                          ? countriesByCode[selectedRuleSet.countryCode]?.defaultCurrency
                          : undefined
                    }
                    countries={countries}
                    className="h-full"
                  />
                )}
              </div>
            )}
          </div>
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.expected')}
        </h3>
        <FormField
          id="expected"
          label={t('form.expected')}
          required
          help={
            <FormHelpDialogText title={t('form.expected')} description={t('form.help.expected')} />
          }
          variant="underline"
        >
          <div className="space-y-3">
            <p className="text-muted-foreground text-sm">{t('form.expectedIsCalculated')}</p>
            {previewRequired &&
              previewInputsValid &&
              (!previewInputsSettled || preview.isFetching) && (
                <div
                  className="text-muted-foreground flex items-center gap-2 text-sm"
                  role="status"
                >
                  <Spinner className="size-4" />
                  {t('form.previewLoading')}
                </div>
              )}
            {previewRequired && previewInputsSettled && preview.isError && (
              <ErrorState
                error={preview.error}
                title={t('form.previewError')}
                onRetry={() => void preview.refetch()}
                isPending={preview.isFetching}
                retryLabel={t('actions.retry')}
                variant="inline"
                className="max-w-none"
              />
            )}
            {Object.keys(expected).length > 0 && (
              <TaxJsonValuePreview
                label={t('table.expected')}
                value={expected}
                valueTone="expected"
                currencyCode={
                  typeof selectedRule?.formula.currency === 'string'
                    ? selectedRule.formula.currency
                    : selectedRuleSet
                      ? countriesByCode[selectedRuleSet.countryCode]?.defaultCurrency
                      : undefined
                }
                countries={countries}
              />
            )}
            {previewRequired &&
              previewInputsSettled &&
              !preview.isFetching &&
              !preview.isError &&
              !preview.data &&
              !previewInputsValid && (
                <p className="text-muted-foreground text-sm">{t('form.enterInputs')}</p>
              )}
          </div>
        </FormField>
      </section>

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex flex-col-reverse gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSaving}
          className="h-10 w-full sm:w-auto"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {t('actions.cancel')}
        </Button>
        <Button type="submit" disabled={!canSave} className="h-10 w-full gap-2 sm:w-auto">
          {isSaving ? (
            <Spinner className="size-4" />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />
          )}
          {isSaving ? t('actions.saving') : t('actions.save')}
        </Button>
      </footer>
    </form>
  );
}

TaxRuleTestCaseForm.displayName = 'TaxRuleTestCaseForm';

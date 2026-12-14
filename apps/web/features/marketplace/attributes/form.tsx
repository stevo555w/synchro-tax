'use client';

/**
 * Formulaire responsive create/edit d'une définition d'attribut globale.
 *
 * Il fonctionne dans le ResourceOverlay Marketplace ou dans l'overlay
 * transversal ouvert depuis la gestion d'un type. Le parent est rechargé pour
 * afficher son contexte; la définition créée lui est associée avant succès.
 */

import { useMemo, useState, type FormEvent } from 'react';
import {
  Add01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import type {
  AttributeDefinitionResponse,
  CreateAttributeDefinitionRequest,
  ProductTypeResponseScope,
  UpdateAttributeDefinitionRequest,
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
import { Switch } from '@workspace/ui/components/switch';

import { FormActions } from '@/components/form/form-actions';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormSection } from '@/components/form/form-section';
import { NumberInput } from '@/components/form/number-input';
import { SelectField } from '@/components/form/select-field';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import {
  ATTRIBUTE_SCOPE_PRESENTATION,
  ATTRIBUTE_VALUE_TYPES,
  isProductTypeScope,
  parseAttributeDefinitionOverlayId,
} from '@/features/marketplace/attributes/presentation';
import {
  useCreateProductTypeAttributeDefinition,
  usePlatformProductTypeAttributeDefinition,
  useProductType,
  useSetPlatformProductTypeAttributeLink,
  useUpdateProductTypeAttributeDefinition,
} from '@/features/marketplace/hooks';
import { PRODUCT_TYPE_SCOPES } from '@/features/marketplace/product-types/scopes';
import { getErrorMessage, toApiError } from '@/lib/api/errors';

/** Champs contrôlés par le formulaire et normalisés avant l'appel API. */
interface AttributeDefinitionFormValues {
  code: string;
  name: string;
  valueType: AttributeDefinitionResponse['valueType'];
  possibleValues: string[];
  sortOrder: number;
  isRequired: boolean;
  isActive: boolean;
}

/** Clés de champ pouvant recevoir une erreur de validation inline. */
const ATTRIBUTE_FORM_FIELDS = [
  'code',
  'name',
  'valueType',
  'possibleValues',
  'sortOrder',
  'isRequired',
  'isActive',
] as const satisfies readonly (keyof AttributeDefinitionFormValues)[];

/** Clés de traduction de validation utilisées par le schéma runtime. */
type AttributeValidationKey =
  | 'form.invalidCode'
  | 'form.nameRequired'
  | 'form.nameTooLong'
  | 'form.invalidSortOrder'
  | 'form.possibleValuesRequired'
  | 'form.invalidPossibleValues';

/**
 * Crée le schéma Zod avec les messages localisés du formulaire.
 *
 * @param t Traducteur limité aux messages de validation de la ressource.
 * @returns Schéma des champs contrôlés, y compris les règles de choix.
 */
function createAttributeDefinitionSchema(t: (key: AttributeValidationKey) => string) {
  return z
    .object({
      code: z
        .string()
        .trim()
        .max(40, t('form.invalidCode'))
        .regex(/^[a-z][a-z0-9_]{1,39}$/, t('form.invalidCode')),
      name: z.string().trim().min(1, t('form.nameRequired')).max(60, t('form.nameTooLong')),
      valueType: z.enum(ATTRIBUTE_VALUE_TYPES),
      possibleValues: z.array(z.string().trim()),
      sortOrder: z
        .number()
        .min(0, t('form.invalidSortOrder'))
        .max(32767, t('form.invalidSortOrder'))
        .refine(Number.isInteger, t('form.invalidSortOrder')),
      isRequired: z.boolean(),
      isActive: z.boolean(),
    })
    .superRefine((values, context) => {
      if (values.valueType !== 'select' && values.valueType !== 'multiselect') return;

      if (values.possibleValues.length === 0 || values.possibleValues.every((value) => !value)) {
        context.addIssue({
          code: 'custom',
          path: ['possibleValues'],
          message: t('form.possibleValuesRequired'),
        });
        return;
      }

      if (
        values.possibleValues.some((value) => !value || value.length > 100) ||
        values.possibleValues.length > 50 ||
        new Set(values.possibleValues).size !== values.possibleValues.length
      ) {
        context.addIssue({
          code: 'custom',
          path: ['possibleValues'],
          message: t('form.invalidPossibleValues'),
        });
      }
    });
}

/**
 * Charge l'initialisation edit et sélectionne le corps create/edit approprié.
 * En création contextuelle, `parentId` identifie le type auquel associer la
 * définition après sa création.
 *
 * @param props Mode et identifiant overlay avec callbacks de succès/annulation.
 * @returns Formulaire ou état de chargement/erreur explicite.
 */
export function AttributeDefinitionForm({
  mode,
  id,
  parentId,
  formView,
  onSuccess,
  onCancel,
}: ResourceFormProps) {
  const t = useTranslations('marketplace.attributes');
  const isEdit = mode === 'edit';
  const parsedId = isEdit && id ? parseAttributeDefinitionOverlayId(id) : null;
  const createScope = isProductTypeScope(formView) ? formView : PRODUCT_TYPE_SCOPES[0];
  const parentProductTypeQuery = useProductType(parentId ?? '', {
    enabled: !isEdit && Boolean(parentId),
  });
  const definitionQuery = usePlatformProductTypeAttributeDefinition(
    parsedId?.productTypeScope ?? createScope,
    parsedId?.id ?? '',
    { enabled: Boolean(parsedId) },
  );

  if (isEdit && !parsedId) {
    return <FormAlert alert={t('detail.notFound')} variant="error" />;
  }

  if (!isEdit && parentId) {
    if (parentProductTypeQuery.isPending) {
      return (
        <LoadingState
          variant="centered"
          label={t('detail.loading')}
          description={t('detail.loadingDescription')}
        />
      );
    }

    if (parentProductTypeQuery.isError || !parentProductTypeQuery.data) {
      return (
        <FormAlert
          alert={getErrorMessage(parentProductTypeQuery.error, t('form.loadError'))}
          variant="error"
        />
      );
    }
  }

  const parentProductType = !isEdit ? parentProductTypeQuery.data : undefined;

  if (parsedId) {
    if (definitionQuery.isPending) {
      return (
        <LoadingState
          variant="centered"
          label={t('detail.loading')}
          description={t('detail.loadingDescription')}
        />
      );
    }

    if (definitionQuery.isError || !definitionQuery.data) {
      return (
        <FormAlert
          alert={getErrorMessage(definitionQuery.error, t('form.loadError'))}
          variant="error"
        />
      );
    }

    return (
      <AttributeDefinitionFormBody
        key={definitionQuery.data.id}
        mode="edit"
        scope={definitionQuery.data.productTypeScope}
        initial={definitionQuery.data}
        parentProductTypeCode={undefined}
        parentProductTypeLabel={undefined}
        onCancel={onCancel}
        onSuccess={onSuccess}
      />
    );
  }

  return (
    <AttributeDefinitionFormBody
      key={`create-${createScope}`}
      mode="create"
      scope={parentProductType?.scope ?? createScope}
      initial={null}
      parentProductTypeCode={parentProductType?.code ?? parentId}
      parentProductTypeLabel={parentProductType?.label}
      onCancel={onCancel}
      onSuccess={onSuccess}
    />
  );
}

interface AttributeDefinitionFormBodyProps {
  /** Création ou modification de la définition. */
  mode: 'create' | 'edit';
  /** Domaine initial, verrouillé en modification et avec un type parent. */
  scope: ProductTypeResponseScope;
  /** Définition existante ou `null` en création. */
  initial: AttributeDefinitionResponse | null;
  /** Code du type à associer après la création contextuelle. */
  parentProductTypeCode: string | undefined;
  /** Libellé du type parent chargé par le formulaire de ressource étrangère. */
  parentProductTypeLabel: string | undefined;
  /** Ferme l'overlay sans enregistrer. */
  onCancel: () => void;
  /** Ferme l'overlay après confirmation de l'API. */
  onSuccess: () => void;
}

/**
 * Corps contrôlé des formulaires d'attributs.
 *
 * @param props Mode, scope, valeurs initiales et callbacks de l'overlay.
 * @returns Formulaire avec validation inline et mutations explicites.
 */
function AttributeDefinitionFormBody({
  mode,
  scope,
  initial,
  parentProductTypeCode,
  parentProductTypeLabel,
  onCancel,
  onSuccess,
}: AttributeDefinitionFormBodyProps) {
  const t = useTranslations('marketplace.attributes');
  const commonT = useTranslations('common');
  const productTypeT = useTranslations('marketplace.productTypes');
  const schema = useMemo(() => createAttributeDefinitionSchema(t), [t]);
  const createDefinition = useCreateProductTypeAttributeDefinition();
  const updateDefinition = useUpdateProductTypeAttributeDefinition();
  const setAttributeLink = useSetPlatformProductTypeAttributeLink();
  const [selectedScope, setSelectedScope] = useState(scope);
  const [createdDefinitionForAssociation, setCreatedDefinitionForAssociation] =
    useState<AttributeDefinitionResponse | null>(null);
  const [values, setValues] = useState<AttributeDefinitionFormValues>(() => ({
    code: initial?.code ?? '',
    name: initial?.name ?? '',
    valueType: initial?.valueType ?? 'text',
    possibleValues: initial?.possibleValues ?? [],
    sortOrder: initial?.sortOrder ?? 0,
    isRequired: initial?.isRequired ?? false,
    isActive: initial?.isActive ?? true,
  }));
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof AttributeDefinitionFormValues, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const isPending =
    createDefinition.isPending || updateDefinition.isPending || setAttributeLink.isPending;
  const isAssociationRecovery = Boolean(createdDefinitionForAssociation);
  const usesChoices = values.valueType === 'select' || values.valueType === 'multiselect';

  const updateValue = <K extends keyof AttributeDefinitionFormValues>(
    key: K,
    value: AttributeDefinitionFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const valueTypeOptions = useMemo(
    () =>
      ATTRIBUTE_VALUE_TYPES.map((valueType) => ({
        value: valueType,
        label: t(`valueTypes.${valueType}`),
      })),
    [t],
  );
  const selectedScopePresentation = ATTRIBUTE_SCOPE_PRESENTATION[selectedScope];

  const saveValues = async (submittedValues: AttributeDefinitionFormValues) => {
    setSubmitError(null);
    createDefinition.reset();
    updateDefinition.reset();
    setAttributeLink.reset();

    const possibleValues =
      submittedValues.valueType === 'select' || submittedValues.valueType === 'multiselect'
        ? submittedValues.possibleValues
        : null;

    try {
      if (mode === 'edit' && initial) {
        const body: UpdateAttributeDefinitionRequest = {
          name: submittedValues.name.trim(),
          possibleValues,
          isRequired: submittedValues.isRequired,
          isActive: submittedValues.isActive,
          sortOrder: submittedValues.sortOrder,
        };
        await updateDefinition.mutateAsync({
          productTypeScope: selectedScope,
          id: initial.id,
          body,
        });
      } else {
        const definition =
          createdDefinitionForAssociation ??
          (await createDefinition.mutateAsync({
            productTypeScope: selectedScope,
            body: {
              code: submittedValues.code.trim(),
              name: submittedValues.name.trim(),
              valueType: submittedValues.valueType,
              possibleValues,
              isRequired: submittedValues.isRequired,
              isActive: submittedValues.isActive,
              sortOrder: submittedValues.sortOrder,
            } satisfies CreateAttributeDefinitionRequest,
          }));

        if (parentProductTypeCode) {
          setCreatedDefinitionForAssociation(definition);
          await setAttributeLink.mutateAsync({
            productTypeCode: parentProductTypeCode,
            definitionId: definition.id,
            body: {},
          });
        }
      }

      onSuccess();
    } catch (error) {
      setSubmitError(getErrorMessage(toApiError(error), t('form.submitError')));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const errors: Partial<Record<keyof AttributeDefinitionFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = ATTRIBUTE_FORM_FIELDS.find((candidate) => candidate === issue.path[0]);
        if (field) errors[field] = issue.message;
      }
      setFieldErrors(errors);
      return;
    }

    await saveValues(parsed.data);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-full min-w-0 flex-col gap-7 overflow-x-hidden"
      noValidate
    >
      {submitError && <FormAlert alert={submitError} variant="error" />}
      <div className="border-border/70 bg-muted/30 flex min-w-0 items-center gap-3 rounded-lg border p-3">
        <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
          <HugeiconsIcon icon={Tag01Icon} className="size-4" aria-hidden />
        </span>
        <p className="text-muted-foreground min-w-0 text-sm leading-5">
          {t('form.description', { scope: productTypeT(`scopes.${selectedScope}`) })}
          {parentProductTypeLabel && (
            <span className="text-foreground mt-1 block font-medium">
              {parentProductTypeLabel}
              {parentProductTypeCode && (
                <code className="text-muted-foreground ms-2 font-mono text-xs font-normal">
                  {parentProductTypeCode}
                </code>
              )}
            </span>
          )}
        </p>
      </div>

      <FormSection
        title={t('form.sections.identity')}
        description={t('form.sections.identityDescription')}
        divided={false}
      >
        {mode === 'create' && (
          <FormField
            id="attribute-definition-scope"
            label={productTypeT('typeForm.fields.scope')}
            description={productTypeT('typeForm.help.scope')}
            required
            variant="underline"
          >
            <Select
              value={selectedScope}
              onValueChange={(value) => {
                if (isProductTypeScope(value)) setSelectedScope(value);
              }}
              disabled={Boolean(parentProductTypeCode) || isPending || isAssociationRecovery}
            >
              <SelectTrigger id="attribute-definition-scope" className="h-10 w-full">
                <SelectValue>
                  <span className="flex min-w-0 items-center gap-2">
                    <HugeiconsIcon
                      icon={selectedScopePresentation.icon}
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden
                    />
                    <Badge variant="outline" className={selectedScopePresentation.badgeClassName}>
                      {productTypeT(`scopes.${selectedScope}`)}
                    </Badge>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_TYPE_SCOPES.map((productTypeScope) => {
                  const presentation = ATTRIBUTE_SCOPE_PRESENTATION[productTypeScope];
                  return (
                    <SelectItem key={productTypeScope} value={productTypeScope} className="gap-2">
                      <HugeiconsIcon
                        icon={presentation.icon}
                        className="text-muted-foreground size-4 shrink-0"
                        aria-hidden
                      />
                      <Badge variant="outline" className={presentation.badgeClassName}>
                        {productTypeT(`scopes.${productTypeScope}`)}
                      </Badge>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </FormField>
        )}
        <FormField
          id="attribute-definition-code"
          label={t('form.code')}
          description={t('form.codeDescription')}
          required
          error={fieldErrors.code}
          variant="underline"
        >
          <Input
            id="attribute-definition-code"
            value={values.code}
            onChange={(event) => updateValue('code', event.target.value)}
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            disabled={mode === 'edit' || isPending || isAssociationRecovery}
            readOnly={mode === 'edit'}
            className="h-10 font-mono lowercase"
            aria-invalid={Boolean(fieldErrors.code)}
            required
          />
        </FormField>
        <FormField
          id="attribute-definition-name"
          label={t('form.name')}
          required
          error={fieldErrors.name}
          variant="underline"
        >
          <Input
            id="attribute-definition-name"
            value={values.name}
            onChange={(event) => updateValue('name', event.target.value)}
            maxLength={60}
            disabled={isPending || isAssociationRecovery}
            className="h-10"
            aria-invalid={Boolean(fieldErrors.name)}
            required
          />
        </FormField>
      </FormSection>

      <FormSection
        title={t('form.sections.value')}
        description={t('form.sections.valueDescription')}
      >
        <FormField
          id="attribute-definition-type"
          label={t('form.valueType')}
          description={t('form.valueTypeDescription')}
          required
          error={fieldErrors.valueType}
          variant="underline"
        >
          <SelectField
            id="attribute-definition-type"
            value={[values.valueType]}
            onChange={(selected) => {
              const nextValueType = ATTRIBUTE_VALUE_TYPES.find(
                (candidate) => candidate === selected[0],
              );
              if (nextValueType) updateValue('valueType', nextValueType);
            }}
            options={valueTypeOptions}
            multiple={false}
            placeholder={t('form.valueType')}
            searchPlaceholder={t('form.valueType')}
            emptyMessage={t('form.valueType')}
            disabled={mode === 'edit' || isPending || isAssociationRecovery}
            error={fieldErrors.valueType}
          />
        </FormField>
        {usesChoices && (
          <FormField
            id="attribute-definition-values"
            label={t('form.possibleValues')}
            description={t('form.possibleValuesDescription')}
            error={fieldErrors.possibleValues}
            variant="underline"
          >
            <div className="overflow-hidden rounded-lg border">
              {values.possibleValues.length > 0 ? (
                <ol className="divide-border/70 divide-y">
                  {values.possibleValues.map((value, index) => (
                    <li
                      key={`${index}-${value}`}
                      className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-2 p-2 sm:gap-3 sm:p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Badge
                          variant="outline"
                          className="size-7 shrink-0 justify-center rounded-md font-mono tabular-nums"
                        >
                          {index + 1}
                        </Badge>
                        <Input
                          id={`attribute-definition-value-${index}`}
                          value={value}
                          onChange={(event) => {
                            const nextValues = [...values.possibleValues];
                            nextValues[index] = event.target.value;
                            updateValue('possibleValues', nextValues);
                          }}
                          placeholder={t('form.possibleValuesPlaceholder')}
                          maxLength={100}
                          disabled={isPending || isAssociationRecovery}
                          aria-label={`${t('form.possibleValues')} ${index + 1}`}
                          aria-invalid={Boolean(fieldErrors.possibleValues)}
                          className="h-10 min-w-0"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive size-9 shrink-0"
                        aria-label={commonT('jsonValuePreview.removeValue', {
                          index: index + 1,
                          label: t('form.possibleValues'),
                        })}
                        disabled={isPending || isAssociationRecovery}
                        onClick={() =>
                          updateValue(
                            'possibleValues',
                            values.possibleValues.filter((_, valueIndex) => valueIndex !== index),
                          )
                        }
                      >
                        <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-muted-foreground px-3 py-4 text-center text-sm">
                  {t('form.possibleValuesEmpty')}
                </p>
              )}
              <div className="bg-muted/20 border-border/70 flex items-center justify-between gap-3 border-t p-2">
                <span className="text-muted-foreground text-xs tabular-nums">
                  {values.possibleValues.length}/50
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1.5"
                  disabled={
                    isPending || isAssociationRecovery || values.possibleValues.length >= 50
                  }
                  onClick={() => updateValue('possibleValues', [...values.possibleValues, ''])}
                >
                  <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                  {t('form.addAllowedValue')}
                </Button>
              </div>
            </div>
          </FormField>
        )}
      </FormSection>

      <FormSection
        title={t('form.sections.behavior')}
        description={t('form.sections.behaviorDescription')}
      >
        <FormField
          id="attribute-definition-sort-order"
          label={t('form.sortOrder')}
          error={fieldErrors.sortOrder}
          variant="underline"
        >
          <NumberInput
            id="attribute-definition-sort-order"
            value={values.sortOrder}
            onChange={(value) => updateValue('sortOrder', value ?? 0)}
            min={0}
            max={32767}
            disabled={isPending || isAssociationRecovery}
            className="h-10"
          />
        </FormField>
        <FormField
          id="attribute-definition-required"
          label={t('form.required')}
          description={t('form.requiredDescription')}
          variant="underline"
        >
          <Switch
            id="attribute-definition-required"
            checked={values.isRequired}
            onCheckedChange={(checked) => updateValue('isRequired', checked)}
            disabled={isPending || isAssociationRecovery}
          />
        </FormField>
        <FormField
          id="attribute-definition-active"
          label={t('form.active')}
          description={t('form.activeDescription')}
          variant="underline"
        >
          <Switch
            id="attribute-definition-active"
            checked={values.isActive}
            onCheckedChange={(checked) => updateValue('isActive', checked)}
            disabled={isPending || isAssociationRecovery}
          />
        </FormField>
      </FormSection>

      <FormActions
        submitLabel={t(mode === 'edit' || isAssociationRecovery ? 'form.save' : 'actions.create')}
        pendingLabel={t('form.saving')}
        isPending={isPending}
        onCancel={onCancel}
        cancelLabel={t('actions.cancel')}
        cancelIcon={Cancel01Icon}
        submitIcon={CheckmarkCircle02Icon}
        submitClassName="h-11 gap-2 px-4"
        cancelClassName="h-11 gap-2 px-4"
        className="border-border bg-background sticky bottom-0 isolate z-20 -mx-5 mt-auto shrink-0 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 md:-mx-3"
      />
    </form>
  );
}

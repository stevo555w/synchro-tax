'use client';

/**
 * Formulaire de création et de modification d'un type de produit global.
 *
 * Le code, clé étrangère des articles, n'est éditable qu'à la création.
 * Les changements de scope retirent les associations d'attributs devenues
 * incompatibles; le formulaire l'explique avant confirmation.
 *
 * Dépend de :
 *   - composants partagés `FormField`, `FormSection`, `SelectField`,
 *     `NumberInput`, `FormAlert` et `FormActions` ;
 *   - hooks CRUD de types produits du module Marketplace ;
 *   - `ResourceFormProps` du système d'overlay.
 *
 * Utilisé par :
 *   - `features/marketplace/overlay/registry.tsx`.
 */

import { useMemo, useState, type FormEvent } from 'react';
import { Cancel01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import type { ProductTypeResponse } from '@workspace/contracts';
import { Input } from '@workspace/ui/components/input';
import { Switch } from '@workspace/ui/components/switch';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { FormActions } from '@/components/form/form-actions';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormHelpDialogText } from '@/components/form/form-help';
import { NumberInput } from '@/components/form/number-input';
import { FormSection } from '@/components/form/form-section';
import { SelectField } from '@/components/form/select-field';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import {
  useCreateProductType,
  useProductType,
  useUpdateProductType,
} from '@/features/marketplace/hooks';
import { ProductTypeAttributeLinksForm } from '@/features/marketplace/product-types/attribute-links-form';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { PRODUCT_TYPE_SCOPES } from '@/features/marketplace/product-types/scopes';

/** Champs contrôlés par ce formulaire. */
interface ProductTypeFormValues {
  code: string;
  label: string;
  scope: ProductTypeResponse['scope'];
  iconName: string;
  sortOrder: number;
  isActive: boolean;
}

/** Clés de traduction utilisées par la validation localisée. */
type ProductTypeValidationKey =
  | 'typeForm.validation.codeRequired'
  | 'typeForm.validation.codeFormat'
  | 'typeForm.validation.labelRequired'
  | 'typeForm.validation.labelTooLong'
  | 'typeForm.validation.iconNameTooLong'
  | 'typeForm.validation.sortOrderInteger'
  | 'typeForm.validation.sortOrderRange';

/**
 * Crée le schéma runtime avec des messages localisés.
 *
 * @param t Traducteur limité aux messages de validation.
 * @returns Schéma de validation avant appel API.
 */
function createProductTypeSchema(t: (key: ProductTypeValidationKey) => string) {
  return z.object({
    code: z
      .string()
      .trim()
      .min(1, t('typeForm.validation.codeRequired'))
      .max(40, t('typeForm.validation.codeFormat'))
      .regex(/^[a-z][a-z0-9_]{1,39}$/, t('typeForm.validation.codeFormat')),
    label: z
      .string()
      .trim()
      .min(1, t('typeForm.validation.labelRequired'))
      .max(60, t('typeForm.validation.labelTooLong')),
    scope: z.enum(PRODUCT_TYPE_SCOPES),
    iconName: z.string().trim().max(60, t('typeForm.validation.iconNameTooLong')),
    sortOrder: z
      .number()
      .min(0, t('typeForm.validation.sortOrderRange'))
      .max(32767, t('typeForm.validation.sortOrderRange'))
      .refine(Number.isInteger, t('typeForm.validation.sortOrderInteger')),
    isActive: z.boolean(),
  });
}

/**
 * Charge les valeurs initiales et sélectionne le corps create/edit approprié.
 *
 * @param props Mode, code de la ressource et callbacks de l'overlay.
 * @returns Formulaire ou état de chargement/erreur.
 */
export function ProductTypeForm({ mode, id, formView, onSuccess, onCancel }: ResourceFormProps) {
  const t = useTranslations('marketplace.productTypes');
  const isEdit = mode === 'edit';
  const productType = useProductType(id ?? '', { enabled: isEdit });

  if (isEdit) {
    if (productType.isPending) {
      return (
        <LoadingState
          variant="centered"
          label={t('typeForm.loading')}
          description={t('typeForm.loadingDescription')}
        />
      );
    }

    if (productType.isError || !productType.data) {
      return (
        <FormAlert
          alert={getErrorMessage(productType.error, t('typeForm.loadError'))}
          variant="error"
        />
      );
    }

    if (formView === 'attributes') {
      return (
        <ProductTypeAttributeLinksForm
          key={`${productType.data.code}-attributes`}
          productType={productType.data}
          onCancel={onCancel}
        />
      );
    }

    return (
      <ProductTypeFormBody
        key={productType.data.code}
        mode="edit"
        initial={productType.data}
        onCancel={onCancel}
        onSuccess={onSuccess}
      />
    );
  }

  return (
    <ProductTypeFormBody
      key="create-product-type"
      mode="create"
      initial={null}
      onCancel={onCancel}
      onSuccess={onSuccess}
    />
  );
}

interface ProductTypeFormBodyProps {
  /** Création ou modification; le code est immuable en modification. */
  mode: 'create' | 'edit';
  /** Type existant à modifier, ou `null` en création. */
  initial: ProductTypeResponse | null;
  /** Ferme l'overlay sans enregistrer. */
  onCancel: () => void;
  /** Ferme l'overlay après succès de l'API. */
  onSuccess: () => void;
}

/**
 * Corps contrôlé des formulaires create/edit.
 *
 * @param props Mode, valeurs persistées et callbacks de l'overlay.
 * @returns Formulaire avec validation, retours d'erreur et mutations CRUD.
 */
function ProductTypeFormBody({ mode, initial, onCancel, onSuccess }: ProductTypeFormBodyProps) {
  const t = useTranslations('marketplace.productTypes');
  const schema = useMemo(() => createProductTypeSchema(t), [t]);
  const createProductType = useCreateProductType();
  const updateProductType = useUpdateProductType();
  const [values, setValues] = useState<ProductTypeFormValues>(() => ({
    code: initial?.code ?? '',
    label: initial?.label ?? '',
    scope: initial?.scope ?? 'other',
    iconName: initial?.iconName ?? '',
    sortOrder: initial?.sortOrder ?? 0,
    isActive: initial?.isActive ?? true,
  }));
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof ProductTypeFormValues, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [scopeChangeConfirmationOpen, setScopeChangeConfirmationOpen] = useState(false);
  const [pendingValues, setPendingValues] = useState<ProductTypeFormValues | null>(null);

  const isPending = createProductType.isPending || updateProductType.isPending;
  const updateValue = <K extends keyof ProductTypeFormValues>(
    key: K,
    value: ProductTypeFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const scopeOptions = useMemo(
    () =>
      PRODUCT_TYPE_SCOPES.map((scope) => ({
        value: scope,
        label: t(`scopes.${scope}`),
      })),
    [t],
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const errors: Partial<Record<keyof ProductTypeFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && key in values) {
          errors[key as keyof ProductTypeFormValues] = issue.message;
        }
      }
      setFieldErrors(errors);
      return;
    }

    if (mode === 'edit' && initial && parsed.data.scope !== initial.scope) {
      setPendingValues(parsed.data);
      setScopeChangeConfirmationOpen(true);
      return;
    }

    await saveValues(parsed.data);
  };

  const saveValues = async (submittedValues: ProductTypeFormValues) => {
    setSubmitError(null);
    createProductType.reset();
    updateProductType.reset();

    try {
      const body = {
        label: submittedValues.label,
        scope: submittedValues.scope,
        iconName: submittedValues.iconName || null,
        sortOrder: submittedValues.sortOrder,
        isActive: submittedValues.isActive,
      };

      if (mode === 'edit' && initial) {
        await updateProductType.mutateAsync({ code: initial.code, body });
      } else {
        await createProductType.mutateAsync({ code: submittedValues.code, ...body });
      }

      setScopeChangeConfirmationOpen(false);
      onSuccess();
    } catch (error) {
      setSubmitError(getErrorMessage(toApiError(error), t('typeForm.submitError')));
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-full flex-col gap-8 overflow-x-hidden"
      noValidate
    >
      {submitError && <FormAlert alert={submitError} variant="error" />}
      {mode === 'edit' &&
        initial &&
        values.scope !== initial.scope &&
        !scopeChangeConfirmationOpen && (
          <FormAlert
            alert={t('typeForm.scopeChangeWarning', {
              name: initial.label,
            })}
            variant="warning"
          />
        )}

      <FormSection
        title={t('typeForm.sections.identity')}
        description={t('typeForm.sections.identityDescription')}
        divided={false}
      >
        <FormField
          id="product-type-code"
          label={t('typeForm.fields.code')}
          description={t('typeForm.help.code')}
          help={
            <FormHelpDialogText
              title={t('typeForm.fields.code')}
              description={t('typeForm.help.code')}
              triggerLabel={t('typeForm.help.open')}
            />
          }
          required
          error={fieldErrors.code}
          variant="underline"
        >
          <Input
            id="product-type-code"
            value={values.code}
            onChange={(event) => updateValue('code', event.target.value)}
            placeholder={t('typeForm.placeholders.code')}
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            disabled={mode === 'edit' || isPending}
            readOnly={mode === 'edit'}
            className="h-10 font-mono lowercase"
            aria-invalid={Boolean(fieldErrors.code)}
            required
          />
        </FormField>

        <FormField
          id="product-type-label"
          label={t('typeForm.fields.label')}
          description={t('typeForm.help.label')}
          help={
            <FormHelpDialogText
              title={t('typeForm.fields.label')}
              description={t('typeForm.help.label')}
              triggerLabel={t('typeForm.help.open')}
            />
          }
          required
          error={fieldErrors.label}
          variant="underline"
        >
          <Input
            id="product-type-label"
            value={values.label}
            onChange={(event) => updateValue('label', event.target.value)}
            placeholder={t('typeForm.placeholders.label')}
            maxLength={60}
            disabled={isPending}
            className="h-10"
            aria-invalid={Boolean(fieldErrors.label)}
            required
          />
        </FormField>
      </FormSection>

      <FormSection
        title={t('typeForm.sections.presentation')}
        description={t('typeForm.sections.presentationDescription')}
      >
        <FormField
          id="product-type-scope"
          label={t('typeForm.fields.scope')}
          description={t('typeForm.help.scope')}
          help={
            <FormHelpDialogText
              title={t('typeForm.fields.scope')}
              description={t('typeForm.help.scope')}
              triggerLabel={t('typeForm.help.open')}
            />
          }
          required
          error={fieldErrors.scope}
          variant="underline"
        >
          <SelectField
            id="product-type-scope"
            value={[values.scope]}
            onChange={(selected) => {
              const nextScope = PRODUCT_TYPE_SCOPES.find((scope) => scope === selected[0]);
              if (nextScope) updateValue('scope', nextScope);
            }}
            options={scopeOptions}
            multiple={false}
            placeholder={t('typeForm.placeholders.scope')}
            searchPlaceholder={t('typeForm.searchScopes')}
            emptyMessage={t('typeForm.noScopes')}
            disabled={isPending}
            error={fieldErrors.scope}
          />
        </FormField>

        <FormField
          id="product-type-icon"
          label={t('typeForm.fields.iconName')}
          description={t('typeForm.help.iconName')}
          help={
            <FormHelpDialogText
              title={t('typeForm.fields.iconName')}
              description={t('typeForm.help.iconName')}
              triggerLabel={t('typeForm.help.open')}
            />
          }
          error={fieldErrors.iconName}
          variant="underline"
        >
          <Input
            id="product-type-icon"
            value={values.iconName}
            onChange={(event) => updateValue('iconName', event.target.value)}
            placeholder={t('typeForm.placeholders.iconName')}
            maxLength={60}
            disabled={isPending}
            className="h-10 font-mono"
            aria-invalid={Boolean(fieldErrors.iconName)}
          />
        </FormField>
      </FormSection>

      <FormSection
        title={t('typeForm.sections.display')}
        description={t('typeForm.sections.displayDescription')}
      >
        <FormField
          id="product-type-sort-order"
          label={t('typeForm.fields.sortOrder')}
          description={t('typeForm.help.sortOrder')}
          help={
            <FormHelpDialogText
              title={t('typeForm.fields.sortOrder')}
              description={t('typeForm.help.sortOrder')}
              triggerLabel={t('typeForm.help.open')}
            />
          }
          error={fieldErrors.sortOrder}
          variant="underline"
        >
          <NumberInput
            id="product-type-sort-order"
            value={values.sortOrder}
            onChange={(value) => updateValue('sortOrder', value ?? 0)}
            min={0}
            max={32767}
            disabled={isPending}
            className="h-10"
          />
        </FormField>

        <FormField
          id="product-type-active"
          label={t('typeForm.fields.isActive')}
          description={t('typeForm.help.isActive')}
          help={
            <FormHelpDialogText
              title={t('typeForm.fields.isActive')}
              description={t('typeForm.help.isActive')}
              triggerLabel={t('typeForm.help.open')}
            />
          }
          variant="underline"
        >
          <Switch
            id="product-type-active"
            checked={values.isActive}
            onCheckedChange={(checked) => updateValue('isActive', checked)}
            disabled={isPending}
          />
        </FormField>
      </FormSection>

      <FormActions
        submitLabel={t(mode === 'edit' ? 'actions.save' : 'actions.create')}
        pendingLabel={t('actions.saving')}
        isPending={isPending}
        onCancel={onCancel}
        cancelLabel={t('actions.cancel')}
        submitIcon={CheckmarkCircle02Icon}
        cancelIcon={Cancel01Icon}
        submitClassName="h-11 gap-2 px-4"
        cancelClassName="h-11 gap-2 px-4"
        className="border-border bg-background sticky bottom-0 isolate z-20 -mx-5 mt-auto shrink-0 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 md:-mx-3"
      />
      {initial && pendingValues && (
        <ConfirmDialog
          open={scopeChangeConfirmationOpen}
          onOpenChange={(open) => {
            setScopeChangeConfirmationOpen(open);
            if (!open) setPendingValues(null);
          }}
          onConfirm={() => saveValues(pendingValues)}
          isPending={updateProductType.isPending}
          title={t('typeConfirm.changeScopeTitle')}
          description={t('typeConfirm.changeScopeDescription', {
            name: initial.label,
            fromScope: t(`scopes.${initial.scope}`),
            toScope: t(`scopes.${pendingValues.scope}`),
          })}
          confirmLabel={t('typeForm.confirmScopeChange')}
          cancelLabel={t('actions.cancel')}
          variant="destructive"
        >
          {submitError && (
            <p role="alert" className="text-destructive text-sm">
              {submitError}
            </p>
          )}
        </ConfirmDialog>
      )}
    </form>
  );
}

'use client';

/**
 * Formulaire de création et de modification d'une catégorie globale
 * Marketplace, rendu exclusivement dans le `ResourceOverlay` admin.
 *
 * Le formulaire suit le pattern des ressources de référence : fetch interne
 * en édition, état local contrôlé, validation Zod, champs de formulaire
 * partagés, erreur API explicite et actions persistantes dans le panneau.
 * Le code reste immuable en édition. Le choix du parent exclut la catégorie
 * en cours et ses descendants; le backend reste l'autorité contre les cycles.
 *
 * L'image de couverture est téléversée dans le bucket Marketplace dédié;
 * son URL publique est enregistrée avec la catégorie après validation.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`CategoryNode`, `CategoryResponse`)
 *   - composants partagés `FormField`, `FormSection`, `SelectField`,
 *     `TextareaField`, `NumberInput`, `BooleanSetting`,
 *     `FormAlert` et `FormActions`
 *   - hooks catégorie globale du module Marketplace
 *   - `ResourceFormProps` du système d'overlay
 */

import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Cancel01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import type { CategoryNode, CategoryResponse } from '@workspace/contracts';
import { Input } from '@workspace/ui/components/input';
import { Switch } from '@workspace/ui/components/switch';

import { FormActions } from '@/components/form/form-actions';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormHelpDialogText } from '@/components/form/form-help';
import { NumberInput } from '@/components/form/number-input';
import { SelectField } from '@/components/form/select-field';
import { FormSection } from '@/components/form/form-section';
import { TextareaField } from '@/components/form/textarea-field';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { ReferenceImageInput } from '@/features/reference/assets/reference-image-input';
import { deleteReferenceAsset, referenceAssetIdFromUrl } from '@/features/reference/assets/api';
import {
  useCreateGlobalCategory,
  useGlobalCategory,
  useGlobalCategoryTree,
  useUpdateGlobalCategory,
} from '@/features/marketplace/hooks';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { toast } from '@workspace/ui/components/toast';

const ROOT_VALUE = '__root__';
const CODE_REGEX = /^[a-z0-9_]{1,40}$/;
const HTTPS_URL_REGEX = /^https:\/\//;

/**
 * État contrôlé des champs; les chaînes facultatives sont normalisées en
 * `null` avant l'envoi au contrat API.
 */
type CategoryFormValues = {
  code: string;
  name: string;
  parentId: string | null;
  description: string | null;
  imageUrl: string | null;
  iconName: string | null;
  sortOrder: number;
  isActive: boolean;
};

/** Clés de traduction effectivement utilisées par le schéma Zod localisé. */
type CategoryValidationKey =
  | 'form.validation.codeRequired'
  | 'form.validation.codeFormat'
  | 'form.validation.nameRequired'
  | 'form.validation.nameTooLong'
  | 'form.validation.descriptionTooLong'
  | 'form.validation.imageUrl'
  | 'form.validation.imageUrlTooLong'
  | 'form.validation.iconNameTooLong'
  | 'form.validation.sortOrderInteger'
  | 'form.validation.sortOrderRange';

/**
 * Produit un schéma local dont les messages sont localisés par le formulaire.
 *
 * @param t Traducteur limité aux messages de validation de cette ressource.
 * @returns Schéma Zod correspondant au payload de création/modification.
 */
function createCategorySchema(t: (key: CategoryValidationKey) => string) {
  return z.object({
    code: z
      .string()
      .trim()
      .min(1, t('form.validation.codeRequired'))
      .max(40, t('form.validation.codeFormat'))
      .regex(CODE_REGEX, t('form.validation.codeFormat')),
    name: z
      .string()
      .trim()
      .min(1, t('form.validation.nameRequired'))
      .max(100, t('form.validation.nameTooLong')),
    parentId: z.uuid().nullable(),
    description: z.string().trim().max(2000, t('form.validation.descriptionTooLong')).nullable(),
    imageUrl: z
      .string()
      .trim()
      .max(500, t('form.validation.imageUrlTooLong'))
      .refine((value) => value === '' || HTTPS_URL_REGEX.test(value), t('form.validation.imageUrl'))
      .transform((value) => value || null),
    iconName: z.string().trim().max(60, t('form.validation.iconNameTooLong')).nullable(),
    sortOrder: z
      .number()
      .min(0, t('form.validation.sortOrderRange'))
      .max(32767, t('form.validation.sortOrderRange'))
      .refine(Number.isInteger, t('form.validation.sortOrderInteger')),
    isActive: z.boolean(),
  });
}

/**
 * Charge les valeurs initiales et sélectionne le corps create/edit approprié.
 *
 * @param props Mode et identifiant d'overlay, parent initial, callbacks.
 * @returns Formulaire correspondant au mode ou état de chargement/erreur.
 */
export function CategoryForm({ mode, id, parentId, onSuccess, onCancel }: ResourceFormProps) {
  const t = useTranslations('marketplace.categories');
  const isEdit = mode === 'edit';
  const category = useGlobalCategory(id ?? '', { enabled: isEdit });

  if (isEdit) {
    if (category.isPending) {
      return (
        <LoadingState
          variant="centered"
          label={t('form.loading')}
          description={t('form.loadingDescription')}
        />
      );
    }

    if (category.isError || !category.data) {
      return (
        <FormAlert alert={getErrorMessage(category.error, t('form.loadError'))} variant="error" />
      );
    }

    return (
      <CategoryFormBody
        key={category.data.id}
        mode="edit"
        initial={category.data}
        initialParentId={category.data.parentId}
        onCancel={onCancel}
        onSuccess={onSuccess}
      />
    );
  }

  return (
    <CategoryFormBody
      key={`create:${parentId ?? 'root'}`}
      mode="create"
      initial={null}
      initialParentId={parentId ?? null}
      onCancel={onCancel}
      onSuccess={onSuccess}
    />
  );
}

interface CategoryFormBodyProps {
  /** Mode du formulaire; le code est éditable uniquement en création. */
  mode: 'create' | 'edit';
  /** Valeurs persistées en édition, null en création. */
  initial: CategoryResponse | null;
  /** Parent à préselectionner, notamment lors de la création d'un enfant. */
  initialParentId: string | null;
  /** Ferme l'overlay sans enregistrer. */
  onCancel: () => void;
  /** Ferme l'overlay après confirmation de la mutation. */
  onSuccess: () => void;
}

/**
 * Corps contrôlé des formulaires create/edit.
 *
 * @param props Mode, données initiales et callbacks du système d'overlay.
 * @returns Formulaire avec validation, aperçu, champs partagés et mutations.
 */
function CategoryFormBody({
  mode,
  initial,
  initialParentId,
  onCancel,
  onSuccess,
}: CategoryFormBodyProps) {
  const t = useTranslations('marketplace.categories');
  const tOverlay = useTranslations('admin.reference.overlay');
  const schema = useMemo(() => createCategorySchema(t), [t]);
  const tree = useGlobalCategoryTree({ includeInactive: 'true', maxDepth: 10 });
  const createCategory = useCreateGlobalCategory();
  const updateCategory = useUpdateGlobalCategory();
  const uploadCommitRef = useRef<(() => void) | null>(null);

  const [values, setValues] = useState<CategoryFormValues>(() => ({
    code: initial?.code ?? '',
    name: initial?.name ?? '',
    parentId: initialParentId,
    description: initial?.description ?? null,
    imageUrl: initial?.imageUrl ?? null,
    iconName: initial?.iconName ?? null,
    sortOrder: initial?.sortOrder ?? 0,
    isActive: initial?.isActive ?? true,
  }));
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof CategoryFormValues, string>>>(
    {},
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isImageUploading, setIsImageUploading] = useState(false);

  const parentOptions = useMemo(
    () => buildParentOptions(tree.data?.items ?? [], initial?.id ?? null),
    [initial?.id, tree.data],
  );
  const selectOptions = useMemo(
    () => [{ value: ROOT_VALUE, label: t('form.options.root') }, ...parentOptions],
    [parentOptions, t],
  );
  const isPending = createCategory.isPending || updateCategory.isPending;
  const isBusy = isPending || isImageUploading;

  const updateValue = <K extends keyof CategoryFormValues>(
    key: K,
    value: CategoryFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const parsed = schema.safeParse({
      ...values,
      imageUrl: values.imageUrl ?? '',
    });
    if (!parsed.success) {
      const errors: Partial<Record<keyof CategoryFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && key in values) {
          errors[key as keyof CategoryFormValues] = issue.message;
        }
      }
      setFieldErrors(errors);
      return;
    }

    createCategory.reset();
    updateCategory.reset();

    try {
      if (mode === 'edit' && initial) {
        await updateCategory.mutateAsync({
          id: initial.id,
          body: {
            name: parsed.data.name,
            parentId: parsed.data.parentId,
            description: parsed.data.description,
            imageUrl: parsed.data.imageUrl,
            iconName: parsed.data.iconName,
            sortOrder: parsed.data.sortOrder,
            isActive: parsed.data.isActive,
          },
        });
      } else {
        await createCategory.mutateAsync(parsed.data);
      }

      uploadCommitRef.current?.();
      const previousImageId = referenceAssetIdFromUrl('product-categories', initial?.imageUrl);
      if (previousImageId && initial?.imageUrl !== parsed.data.imageUrl) {
        try {
          await deleteReferenceAsset('product-categories', previousImageId);
        } catch {
          toast.add({
            type: 'warning',
            description: tOverlay('image.cleanupWarning'),
          });
        }
      }
      onSuccess();
    } catch (error) {
      setSubmitError(getErrorMessage(toApiError(error), t('form.submitError')));
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-full flex-col gap-8 overflow-x-hidden"
      noValidate
    >
      {submitError && <FormAlert alert={submitError} variant="error" />}
      {tree.isError && (
        <FormAlert
          alert={getErrorMessage(tree.error, t('form.loadParentsError'))}
          variant="warning"
        />
      )}

      <FormSection
        title={t('form.sections.identity')}
        description={t('form.sections.identityDescription')}
        divided={false}
      >
        <FormField
          id="category-code"
          label={t('form.fields.code')}
          description={t('form.help.code')}
          help={
            <FormHelpDialogText
              title={t('form.fields.code')}
              description={t('form.help.code')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          error={fieldErrors.code}
          variant="underline"
        >
          <Input
            id="category-code"
            value={values.code}
            onChange={(event) => updateValue('code', event.target.value)}
            placeholder={t('form.placeholders.code')}
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            disabled={mode === 'edit' || isBusy}
            readOnly={mode === 'edit'}
            className="h-10 font-mono lowercase"
            aria-invalid={Boolean(fieldErrors.code)}
            required
          />
        </FormField>

        <FormField
          id="category-name"
          label={t('form.fields.name')}
          description={t('form.help.name')}
          help={
            <FormHelpDialogText
              title={t('form.fields.name')}
              description={t('form.help.name')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          error={fieldErrors.name}
          variant="underline"
        >
          <Input
            id="category-name"
            value={values.name}
            onChange={(event) => updateValue('name', event.target.value)}
            placeholder={t('form.placeholders.name')}
            maxLength={100}
            disabled={isBusy}
            className="h-10"
            aria-invalid={Boolean(fieldErrors.name)}
            required
          />
        </FormField>

        <FormField
          id="category-parent"
          label={t('form.fields.parent')}
          description={t('form.help.parent')}
          help={
            <FormHelpDialogText
              title={t('form.fields.parent')}
              description={t('form.help.parent')}
              triggerLabel={t('form.help.open')}
            />
          }
          variant="underline"
        >
          <SelectField
            id="category-parent"
            value={[values.parentId ?? ROOT_VALUE]}
            onChange={(selected) => {
              const nextParent = selected[0];
              updateValue('parentId', !nextParent || nextParent === ROOT_VALUE ? null : nextParent);
            }}
            options={selectOptions}
            multiple={false}
            placeholder={t('form.options.root')}
            searchPlaceholder={t('form.searchParents')}
            emptyMessage={t('form.noParents')}
            disabled={isBusy || tree.isPending}
            error={fieldErrors.parentId}
          />
        </FormField>
      </FormSection>

      <FormSection
        title={t('form.sections.presentation')}
        description={t('form.sections.presentationDescription')}
      >
        <FormField
          id="category-description"
          label={t('form.fields.description')}
          description={t('form.help.description')}
          help={
            <FormHelpDialogText
              title={t('form.fields.description')}
              description={t('form.help.description')}
              triggerLabel={t('form.help.open')}
            />
          }
          variant="underline"
        >
          <TextareaField
            id="category-description"
            value={values.description ?? ''}
            onChange={(value) => updateValue('description', value.trim() ? value : null)}
            placeholder={t('form.placeholders.description')}
            maxLength={2000}
            autoResize
            disabled={isBusy}
          />
        </FormField>

        <FormField
          id="category-image"
          label={t('form.fields.imageUrl')}
          description={t('form.help.imageUrl')}
          help={
            <FormHelpDialogText
              title={t('form.fields.imageUrl')}
              description={t('form.help.imageUrl')}
              triggerLabel={t('form.help.open')}
            />
          }
          error={fieldErrors.imageUrl}
          variant="underline"
        >
          <ReferenceImageInput
            id="category-image"
            resource="product-categories"
            imageUrl={values.imageUrl ?? ''}
            onImageUrlChange={(imageUrl) => updateValue('imageUrl', imageUrl || null)}
            uploadCommitRef={uploadCommitRef}
            variant="default"
            aspect="video"
            objectFit="cover"
            disabled={isPending}
            error={imageError ?? fieldErrors.imageUrl}
            onUploadStateChange={setIsImageUploading}
            onError={setImageError}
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
          id="category-icon"
          label={t('form.fields.iconName')}
          description={t('form.help.iconName')}
          help={
            <FormHelpDialogText
              title={t('form.fields.iconName')}
              description={t('form.help.iconName')}
              triggerLabel={t('form.help.open')}
            />
          }
          error={fieldErrors.iconName}
          variant="underline"
        >
          <Input
            id="category-icon"
            value={values.iconName ?? ''}
            onChange={(event) =>
              updateValue('iconName', event.target.value.trim() ? event.target.value : null)
            }
            placeholder={t('form.placeholders.iconName')}
            maxLength={60}
            disabled={isBusy}
            className="h-10 font-mono"
            aria-invalid={Boolean(fieldErrors.iconName)}
          />
        </FormField>
      </FormSection>

      <FormSection
        title={t('form.sections.display')}
        description={t('form.sections.displayDescription')}
      >
        <FormField
          id="category-sort-order"
          label={t('form.fields.sortOrder')}
          description={t('form.help.sortOrder')}
          help={
            <FormHelpDialogText
              title={t('form.fields.sortOrder')}
              description={t('form.help.sortOrder')}
              triggerLabel={t('form.help.open')}
            />
          }
          error={fieldErrors.sortOrder}
          variant="underline"
        >
          <NumberInput
            id="category-sort-order"
            value={values.sortOrder}
            onChange={(value) => updateValue('sortOrder', value ?? 0)}
            min={0}
            max={32767}
            disabled={isBusy}
            className="h-10"
          />
        </FormField>

        <FormField
          id="category-active"
          label={t('form.fields.isActive')}
          description={t('form.help.isActive')}
          help={
            <FormHelpDialogText
              title={t('form.fields.isActive')}
              description={t('form.help.isActive')}
              triggerLabel={t('form.help.open')}
            />
          }
          variant="underline"
        >
          <Switch
            id="category-active"
            checked={values.isActive}
            onCheckedChange={(checked) => updateValue('isActive', checked)}
            disabled={isBusy}
          />
        </FormField>
      </FormSection>

      <FormActions
        submitLabel={mode === 'edit' ? t('form.actions.save') : t('form.actions.create')}
        pendingLabel={t('form.actions.saving')}
        isPending={isBusy}
        onCancel={onCancel}
        cancelLabel={t('form.actions.cancel')}
        submitIcon={CheckmarkCircle02Icon}
        cancelIcon={Cancel01Icon}
        submitClassName="h-11 gap-2 px-4"
        cancelClassName="h-11 gap-2 px-4"
        className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md"
      />
    </form>
  );
}

/**
 * Construit les choix hiérarchisés en excluant la catégorie éditée et ses
 * descendants afin de rendre impossible un cycle côté formulaire.
 *
 * @param roots Racines de l'arbre global chargé par le hook.
 * @param currentId Identifiant de la catégorie éditée, absent en création.
 * @returns Options avec indentation et code pour différencier les niveaux.
 */
function buildParentOptions(
  roots: CategoryNode[],
  currentId: string | null,
): Array<{ value: string; label: string }> {
  const excluded = new Set<string>();

  const collectDescendants = (node: CategoryNode) => {
    excluded.add(node.id);
    for (const child of node.children) collectDescendants(child);
  };

  const findCurrent = (nodes: CategoryNode[]): boolean => {
    for (const node of nodes) {
      if (node.id === currentId) {
        collectDescendants(node);
        return true;
      }
      if (findCurrent(node.children)) return true;
    }
    return false;
  };

  if (currentId) findCurrent(roots);

  const options: Array<{ value: string; label: string }> = [];
  const visit = (nodes: CategoryNode[], depth: number) => {
    for (const node of nodes) {
      if (!excluded.has(node.id)) {
        options.push({
          value: node.id,
          label: `${'— '.repeat(depth)}${node.name} (${node.code})`,
        });
        visit(node.children, depth + 1);
      }
    }
  };

  visit(roots, 0);
  return options;
}

CategoryForm.displayName = 'CategoryForm';

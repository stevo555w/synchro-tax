'use client';

/**
 * Rôle : créer ou modifier un centre fiscal lié à une administration.
 *
 * Fonctionnement :
 *   - exige l’identifiant parent en création; en édition, charge le centre
 *     et utilise son rattachement immuable;
 *   - affiche l’administration chargée comme contexte lisible plutôt que
 *     de révéler son UUID;
 *   - valide les champs métier, puis crée ou met à jour le centre;
 *   - présente les champs en colonne unique avec des aides contextuelles
 *     et des actions fixes au bas du formulaire.
 *
 * États : les lectures du centre et de son administration ont chacune un
 * état de chargement, une erreur explicite et une possibilité de reprise.
 *
 * Dépend de : Zod, des hooks de centres et d’administrations, `FormField`,
 * `FormHelpDialogText`, `Switch`, `ErrorState` et `LoadingState`.
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useRef, useState, type FormEvent } from 'react';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import type { TaxCentreResponse, UpdateTaxCentreRequest } from '@workspace/contracts';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import {
  useCreateTaxCentre,
  useTaxAuthority,
  useTaxCentre,
  useUpdateTaxCentre,
} from '@/features/reference/hooks';

/** Propriétés de l’overlay, incluant la portée parent en création. */
export type TaxCentresFormProps = ResourceFormProps;

const taxCentreSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/),
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().max(100),
  city: z.string().trim().max(100),
  isActive: z.boolean(),
});

/**
 * Charge le centre en édition et vérifie la portée parente en création.
 *
 * @param props Mode, UUID du centre, identifiant parent et callbacks.
 * @returns Formulaire ou état initial de chargement/erreur.
 */
export function TaxCentresForm(props: TaxCentresFormProps) {
  const t = useTranslations('admin.reference.taxCentres');
  const tOverlay = useTranslations('admin.reference.overlay');
  const id = props.id ?? '';
  const query = useTaxCentre(id, {
    enabled: props.mode === 'edit' && Boolean(id),
  });

  if (props.mode === 'create') {
    if (!props.parentId) {
      return (
        <ErrorState error={t('overlayForm.missingAuthority')} retryable={false} variant="compact" />
      );
    }
    return <TaxCentreFormBody {...props} authorityId={props.parentId} />;
  }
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
  return (
    <TaxCentreFormBody
      key={query.data.id}
      {...props}
      initial={query.data}
      authorityId={query.data.authorityId}
    />
  );
}

/**
 * Formulaire contrôlé dès que le centre et son administration sont connus.
 *
 * @param props Administration parente, centre chargé et callbacks.
 * @returns Formulaire validé avec actions fixes au bas du panneau.
 */
function TaxCentreFormBody(
  props: TaxCentresFormProps & {
    authorityId: string;
    initial?: TaxCentreResponse;
  },
) {
  const t = useTranslations('admin.reference.taxCentres');
  const authorityQuery = useTaxAuthority(props.authorityId);
  const create = useCreateTaxCentre();
  const update = useUpdateTaxCentre();
  const initial = props.initial;
  const [values, setValues] = useState({
    code: initial?.code ?? '',
    name: initial?.name ?? '',
    category: initial?.category ?? '',
    city: initial?.city ?? '',
    isActive: initial?.isActive ?? true,
  });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const hasAttemptedSubmit = useRef(false);
  const isPending = create.isPending || update.isPending;

  const setField = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => {
    const nextValues = { ...values, [key]: value };
    setValues(nextValues);
    setValidationError(
      hasAttemptedSubmit.current && !taxCentreSchema.safeParse(nextValues).success
        ? t('overlayForm.validation.invalidForm')
        : null,
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    const parsed = taxCentreSchema.safeParse(values);
    if (!parsed.success) {
      hasAttemptedSubmit.current = true;
      setValidationError(t('overlayForm.validation.invalidForm'));
      return;
    }
    setSubmitError(null);

    try {
      if (initial) {
        const body: UpdateTaxCentreRequest = {
          name: parsed.data.name,
          category: parsed.data.category || null,
          city: parsed.data.city || null,
          isActive: parsed.data.isActive,
        };
        await update.mutateAsync({ id: initial.id, body });
      } else {
        await create.mutateAsync({
          authorityId: props.authorityId,
          code: parsed.data.code,
          name: parsed.data.name,
          category: parsed.data.category || null,
          city: parsed.data.city || null,
          isActive: parsed.data.isActive,
        });
      }
      props.onSuccess();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t('overlayForm.submitError'));
    }
  };

  if (authorityQuery.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('overlayForm.loadingAuthority')}
        description={t('overlayForm.loadingAuthorityDescription')}
      />
    );
  }
  if (authorityQuery.isError || !authorityQuery.data) {
    return (
      <ErrorState
        error={authorityQuery.error ?? t('overlayForm.authorityLoadError')}
        title={t('overlayForm.authorityLoadError')}
        onRetry={() => void authorityQuery.refetch()}
        isPending={authorityQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full min-w-0 flex-col gap-6 overflow-x-hidden"
    >
      <div className="bg-muted/30 rounded-lg border p-3">
        <p className="text-muted-foreground text-xs font-medium">
          {t('overlayForm.parentAuthority')}
        </p>
        <p className="mt-1 text-sm font-medium">{authorityQuery.data.name}</p>
      </div>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('overlayForm.sections.identity')}
        </h3>
        <FormField
          id="tax-centre-code"
          label={t('overlayForm.fields.code')}
          description={t('overlayForm.help.code')}
          help={
            <FormHelpDialogText
              title={t('overlayForm.fields.code')}
              description={t('overlayForm.help.code')}
            />
          }
          variant="underline"
        >
          <Input
            id="tax-centre-code"
            value={values.code}
            autoComplete="off"
            maxLength={40}
            className="font-mono"
            disabled={Boolean(initial) || isPending}
            onChange={(event) => setField('code', event.target.value.toLowerCase())}
          />
        </FormField>
        <FormField
          id="tax-centre-name"
          label={t('overlayForm.fields.name')}
          description={t('overlayForm.help.name')}
          help={
            <FormHelpDialogText
              title={t('overlayForm.fields.name')}
              description={t('overlayForm.help.name')}
            />
          }
          variant="underline"
        >
          <Input
            id="tax-centre-name"
            value={values.name}
            maxLength={200}
            disabled={isPending}
            onChange={(event) => setField('name', event.target.value)}
          />
        </FormField>
        <FormField
          id="tax-centre-category"
          label={t('overlayForm.fields.category')}
          description={t('overlayForm.help.category')}
          help={
            <FormHelpDialogText
              title={t('overlayForm.fields.category')}
              description={t('overlayForm.help.category')}
            />
          }
          variant="underline"
        >
          <Input
            id="tax-centre-category"
            value={values.category}
            maxLength={100}
            disabled={isPending}
            onChange={(event) => setField('category', event.target.value)}
          />
        </FormField>
        <FormField
          id="tax-centre-city"
          label={t('overlayForm.fields.city')}
          description={t('overlayForm.help.city')}
          help={
            <FormHelpDialogText
              title={t('overlayForm.fields.city')}
              description={t('overlayForm.help.city')}
            />
          }
          variant="underline"
        >
          <Input
            id="tax-centre-city"
            value={values.city}
            maxLength={100}
            disabled={isPending}
            onChange={(event) => setField('city', event.target.value)}
          />
        </FormField>
      </section>

      <BooleanSetting
        id="tax-centre-active"
        label={t('overlayForm.fields.isActive')}
        description={t('overlayForm.help.isActive')}
        help={
          <FormHelpDialogText
            title={t('overlayForm.fields.isActive')}
            description={t('overlayForm.help.isActive')}
          />
        }
        checked={values.isActive}
        disabled={isPending}
        onCheckedChange={(checked) => setField('isActive', checked)}
      />

      {(validationError || submitError) && (
        <p role="alert" className="text-destructive text-sm">
          {validationError ?? submitError}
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
            <Spinner size="sm" ariaLabel={t('overlayForm.saving')} />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden="true" />
          )}
          {isPending ? t('overlayForm.saving') : t('overlayForm.save')}
        </Button>
      </div>
    </form>
  );
}

/**
 * Aide contextuelle propre aux champs d’un centre fiscal.
 *
 * @param props Libellé et description traduits du champ concerné.
 * @returns Bouton d’aide accessible ouvrant un dialogue ou tiroir.
 */

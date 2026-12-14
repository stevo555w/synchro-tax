'use client';

/**
 * Rôle : créer ou modifier une devise du référentiel.
 *
 * Fonctionnement :
 *   - charge en interne la devise à modifier; son code ISO reste immuable;
 *   - valide le code, le nom, la précision décimale et la disponibilité;
 *   - envoie une création complète ou une mise à jour des seuls champs
 *     modifiables;
 *   - garde les actions visibles en bas du formulaire.
 *
 * États et erreurs : l’écran affiche une attente et une erreur récupérable
 * pendant le chargement d’une devise, puis expose les erreurs de validation
 * ou de mutation sans fermer le formulaire.
 *
 * Dépend de : Zod, des hooks de devises, `FormField`, `FormHelpDialogText`,
 * `Switch`, `ErrorState` et `LoadingState`.
 *
 * Ressource modifiée : `currencies` via les points d’accès de référentiel.
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useRef, useState, type FormEvent } from 'react';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import type { CreateCurrencyRequest, CurrencyResponse } from '@workspace/contracts';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { LoadingState } from '@/components/layout/loading-state';
import { useCreateCurrency, useCurrency, useUpdateCurrency } from '@/features/reference/hooks';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';

/** Public overlay props; create/edit state comes from the resource overlay. */
export type CurrenciesFormProps = ResourceFormProps;

const currencyFormSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/),
  name: z.string().trim().min(1).max(100),
  minorUnit: z.number().int().min(0).max(4),
  isEnabled: z.boolean(),
});

/**
 * Charge une devise en mode édition avant d’afficher les champs contrôlés.
 *
 * @param props Mode de l’overlay, code facultatif et callbacks.
 * @returns Formulaire ou état initial de chargement/erreur.
 */
export function CurrenciesForm(props: CurrenciesFormProps) {
  const tOverlay = useTranslations('admin.reference.overlay');
  const code = props.id ?? '';
  const query = useCurrency(code, {
    enabled: props.mode === 'edit' && Boolean(code),
  });

  if (props.mode === 'create') {
    return <CurrencyFormBody {...props} />;
  }
  if (!code) {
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

  return <CurrencyFormBody key={query.data.code} {...props} initial={query.data} />;
}

/**
 * Formulaire contrôlé partagé entre création et modification d’une devise.
 *
 * @param props Callbacks de l’overlay et devise chargée en édition.
 * @returns Formulaire validé avec actions fixes au bas de l’overlay.
 */
function CurrencyFormBody(props: CurrenciesFormProps & { initial?: CurrencyResponse }) {
  const t = useTranslations('admin.reference.currencies');
  const create = useCreateCurrency();
  const update = useUpdateCurrency();
  const initial = props.initial;
  const [values, setValues] = useState({
    code: initial?.code ?? '',
    name: initial?.name ?? '',
    minorUnit: String(initial?.minorUnit ?? 2),
    isEnabled: initial?.isEnabled ?? true,
  });
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const hasAttemptedSubmit = useRef(false);
  const isPending = create.isPending || update.isPending;

  const setField = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => {
    const nextValues = { ...values, [key]: value };
    setValues(nextValues);
    const parsed = currencyFormSchema.safeParse({
      ...nextValues,
      code: nextValues.code.toUpperCase(),
      minorUnit: Number(nextValues.minorUnit),
    });
    setFieldError(
      hasAttemptedSubmit.current && !parsed.success ? t('overlayForm.validation.invalid') : null,
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = currencyFormSchema.safeParse({
      ...values,
      code: values.code.toUpperCase(),
      minorUnit: Number(values.minorUnit),
    });
    if (!parsed.success) {
      hasAttemptedSubmit.current = true;
      setFieldError(t('overlayForm.validation.invalid'));
      return;
    }

    setFieldError(null);
    setSubmitError(null);
    try {
      if (initial) {
        await update.mutateAsync({
          code: initial.code,
          body: {
            name: parsed.data.name,
            minorUnit: parsed.data.minorUnit,
            isEnabled: parsed.data.isEnabled,
          },
        });
      } else {
        const request: CreateCurrencyRequest = parsed.data;
        await create.mutateAsync(request);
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
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('overlayForm.sections.identity')}
        </h3>
        <FormField
          id="currency-code"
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
            id="currency-code"
            value={values.code}
            maxLength={3}
            autoComplete="off"
            className="font-mono uppercase"
            disabled={Boolean(initial) || isPending}
            onChange={(event) => setField('code', event.target.value.toUpperCase())}
          />
        </FormField>
        <FormField
          id="currency-name"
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
            id="currency-name"
            value={values.name}
            maxLength={100}
            disabled={isPending}
            onChange={(event) => setField('name', event.target.value)}
          />
        </FormField>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('overlayForm.sections.configuration')}
        </h3>
        <FormField
          id="currency-minor-unit"
          label={t('overlayForm.fields.minorUnit')}
          description={t('overlayForm.help.minorUnit')}
          help={
            <FormHelpDialogText
              title={t('overlayForm.fields.minorUnit')}
              description={t('overlayForm.help.minorUnit')}
            />
          }
          variant="underline"
        >
          <Input
            id="currency-minor-unit"
            type="number"
            min={0}
            max={4}
            step={1}
            value={values.minorUnit}
            disabled={isPending}
            onChange={(event) => setField('minorUnit', event.target.value)}
          />
        </FormField>
        <BooleanSetting
          id="currency-enabled"
          label={t('overlayForm.fields.isEnabled')}
          description={t('overlayForm.help.isEnabled')}
          help={
            <FormHelpDialogText
              title={t('overlayForm.fields.isEnabled')}
              description={t('overlayForm.help.isEnabled')}
            />
          }
          checked={values.isEnabled}
          disabled={isPending}
          onCheckedChange={(checked) => setField('isEnabled', checked)}
        />
      </section>

      {(fieldError || submitError) && (
        <p role="alert" className="text-destructive text-sm">
          {fieldError ?? submitError}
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
 * Aide contextuelle de devise, affichée dans un panneau accessible.
 *
 * @param props Libellé du champ et explication propre à la devise.
 * @returns Bouton d’aide ouvrant un dialogue ou tiroir adapté à l’écran.
 */

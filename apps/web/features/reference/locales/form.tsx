'use client';

/**
 * Rôle : créer ou modifier une langue disponible sur la plateforme.
 *
 * Fonctionnement :
 *   - charge en interne la langue en mode édition; son code ISO est alors
 *     immuable;
 *   - valide code, nom, logo, direction d’écriture et disponibilité;
 *   - téléverse le logo dans le bucket dédié aux langues et envoie `null`
 *     lorsque le logo est retiré;
 *   - appelle le callback de succès avec la réponse de l’API.
 *
 * Cycle des images :
 *   - un nouvel asset est temporaire tant que la mutation de langue n’a pas
 *     réussi;
 *   - après réussite, l’asset courant est marqué comme conservé et l’ancien
 *     logo de la langue est supprimé;
 *   - toute fermeture sans sauvegarde déclenche le nettoyage du temporaire
 *     depuis `ReferenceImageInput`, y compris fermeture par le bouton, X ou
 *     backdrop de l’overlay.
 *
 * Validation et erreurs : les erreurs de saisie sont reliées aux contrôles;
 * les erreurs API restent affichées et empêchent la fermeture implicite.
 *
 * Dépend de : React, `next-intl`, Zod, les contrats de langues, les hooks
 * de référentiel, `FormField`, `FormHelpDialogText`, `ReferenceImageInput`,
 * `ErrorState` et `LoadingState`.
 *
 * Ressource modifiée : `locales` via les points d’accès de référentiel.
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import * as React from 'react';
import type { CreateLocaleRequest, LocaleResponse } from '@workspace/contracts';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { toast } from '@workspace/ui/components/toast';

import { ErrorState } from '@/components/common/error-state';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { Spinner } from '@/components/common/loading';
import { ReferenceImageInput } from '@/features/reference/assets/reference-image-input';
import { deleteReferenceAsset, referenceAssetIdFromUrl } from '@/features/reference/assets/api';
import { useCreateLocale, useLocale, useUpdateLocale } from '@/features/reference/hooks';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';

/**
 * État contrôlé des champs avant validation et normalisation API.
 *
 * Les champs textuels restent des chaînes pour permettre les valeurs
 * intermédiaires de saisie; les booléens représentent les cases à cocher.
 */
interface LocaleFormValues {
  code: string;
  name: string;
  logoUrl: string;
  isRtl: boolean;
  isEnabled: boolean;
}

/**
 * Props du formulaire partagé entre la création et l’édition.
 *
 * La présence de `initial` sélectionne le mode édition et verrouille le
 * code. Les callbacks sont optionnels pour permettre l’usage autonome.
 */
export interface LocalesFormProps {
  /** Mode overlay; absent only for legacy embedded consumers. */
  mode?: 'create' | 'edit';
  /** Locale code supplied by the overlay in edit mode. */
  id?: string;
  /** Langue initiale; absent lors de la création. */
  initial?: LocaleResponse;
  /** Appelé après la persistance réussie. */
  onSuccess?: (locale?: LocaleResponse) => void;
  /** Action du bouton d’annulation. */
  onCancel?: () => void;
}

/**
 * Validation de frontière côté client, alignée sur les contraintes API.
 *
 * @remarks Le format exact et l’unicité restent revalidés par le serveur.
 */
const localeFormSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-z]{2,3}$/),
  name: z.string().trim().min(1).max(100),
  logoUrl: z.union([z.literal(''), z.string().url().startsWith('https://')]),
  isRtl: z.boolean(),
  isEnabled: z.boolean(),
});

/**
 * Formulaire du référentiel des langues.
 *
 * @param props Langue initiale (mode édition) et callbacks de succès ou
 *   d’annulation.
 * @returns Formulaire accessible avec validation, état pending et erreurs.
 */
export function LocalesForm(
  props: LocalesFormProps & Partial<ResourceFormProps>,
): React.JSX.Element {
  const tOverlay = useTranslations('admin.reference.overlay');
  const localeCode = props.id ?? '';
  const query = useLocale(localeCode, {
    enabled: props.mode === 'edit' && Boolean(localeCode) && !props.initial,
  });

  if (props.mode === 'edit' && !props.initial) {
    if (!localeCode) {
      return (
        <ErrorState error={tOverlay('details.loadError')} retryable={false} variant="compact" />
      );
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
    return <LocalesFormBody key={query.data.code} {...props} initial={query.data} />;
  }

  return <LocalesFormBody {...props} initial={props.initial} />;
}

/**
 * Monte le formulaire contrôlé après la lecture éventuelle de la langue.
 *
 * @param props Langue de départ, callbacks et données chargées en édition.
 * @returns Formulaire spécialisé avec validation et suivi du logo temporaire.
 */
function LocalesFormBody({ initial, onSuccess, onCancel }: LocalesFormProps): React.JSX.Element {
  const t = useTranslations('admin.reference.locales');
  const tOverlay = useTranslations('admin.reference.overlay');
  const createLocale = useCreateLocale();
  const updateLocale = useUpdateLocale();
  const uploadCommitRef = React.useRef<(() => void) | null>(null);
  const [values, setValues] = React.useState<LocaleFormValues>(() => ({
    code: initial?.code ?? '',
    name: initial?.name ?? '',
    logoUrl: initial?.logoUrl ?? '',
    isRtl: initial?.isRtl ?? false,
    isEnabled: initial?.isEnabled ?? true,
  }));
  const [fieldErrors, setFieldErrors] = React.useState<
    Partial<Record<keyof LocaleFormValues, string>>
  >({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isLogoUploading, setIsLogoUploading] = React.useState(false);
  const [imageError, setImageError] = React.useState<string | null>(null);
  const hasAttemptedSubmit = React.useRef(false);
  const isPending = createLocale.isPending || updateLocale.isPending;

  /**
   * Met à jour un champ contrôlé et efface son erreur devenue obsolète.
   *
   * @param key Champ à remplacer.
   * @param value Nouvelle valeur correspondant au type du champ.
   */
  const setField = <K extends keyof LocaleFormValues>(key: K, value: LocaleFormValues[K]) => {
    const nextValues = { ...values, [key]: value };
    setValues(nextValues);
    if (hasAttemptedSubmit.current) {
      const parsed = localeFormSchema.safeParse(nextValues);
      const nextErrors: Partial<Record<keyof LocaleFormValues, string>> = {};
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const field = issue.path[0];
          if (field === 'code' || field === 'name' || field === 'logoUrl') {
            nextErrors[field] = t(`form.errors.${field}`);
          }
        }
      }
      setFieldErrors(nextErrors);
    } else {
      setFieldErrors((current) => ({ ...current, [key]: undefined }));
    }
  };

  /**
   * Valide puis persiste la langue dans le mode correspondant.
   *
   * @param event Événement natif de soumission du formulaire.
   */
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = localeFormSchema.safeParse(values);
    if (!parsed.success) {
      hasAttemptedSubmit.current = true;
      const nextErrors: Partial<Record<keyof LocaleFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'code' || field === 'name' || field === 'logoUrl') {
          nextErrors[field] = t(`form.errors.${field}`);
        }
      }
      setFieldErrors(nextErrors);
      return;
    }
    setSubmitError(null);

    const payload: CreateLocaleRequest = {
      code: parsed.data.code,
      name: parsed.data.name,
      logoUrl: parsed.data.logoUrl || null,
      isRtl: parsed.data.isRtl,
      isEnabled: parsed.data.isEnabled,
    };

    let locale: LocaleResponse;
    try {
      locale = initial
        ? await updateLocale.mutateAsync({
            code: initial.code,
            body: {
              name: payload.name,
              logoUrl: payload.logoUrl,
              isRtl: payload.isRtl,
              isEnabled: payload.isEnabled,
            },
          })
        : await createLocale.mutateAsync(payload);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t('form.submitError'));
      return;
    }

    uploadCommitRef.current?.();
    const previousLogoId = referenceAssetIdFromUrl('locales', initial?.logoUrl);
    if (previousLogoId && initial?.logoUrl !== values.logoUrl) {
      try {
        await deleteReferenceAsset('locales', previousLogoId);
      } catch {
        toast.add({
          type: 'warning',
          description: tOverlay('image.cleanupWarning'),
        });
      }
    }
    onSuccess?.(locale);
  };

  const isBusy = isPending || isLogoUploading;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full min-w-0 flex-col gap-5 overflow-x-hidden"
    >
      <div className="space-y-4">
        <FormField
          id="locale-code"
          label={t('form.fields.code')}
          description={t('overlayForm.help.code')}
          error={fieldErrors.code}
          help={
            <FormHelpDialogText
              title={t('form.fields.code')}
              description={t('overlayForm.help.code')}
            />
          }
          variant="underline"
        >
          <Input
            id="locale-code"
            autoComplete="off"
            maxLength={3}
            value={values.code}
            disabled={Boolean(initial)}
            aria-invalid={Boolean(fieldErrors.code)}
            aria-describedby={fieldErrors.code ? 'locale-code-error' : undefined}
            onChange={(event) => setField('code', event.target.value.toLowerCase())}
            className="font-mono lowercase"
          />
        </FormField>
        <FormField
          id="locale-name"
          label={t('form.fields.name')}
          description={t('overlayForm.help.name')}
          error={fieldErrors.name}
          help={
            <FormHelpDialogText
              title={t('form.fields.name')}
              description={t('overlayForm.help.name')}
            />
          }
          variant="underline"
        >
          <Input
            id="locale-name"
            autoComplete="off"
            maxLength={100}
            value={values.name}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? 'locale-name-error' : undefined}
            onChange={(event) => setField('name', event.target.value)}
          />
        </FormField>
        <FormField
          id="locale-logo"
          label={t('form.fields.logoUrl')}
          description={tOverlay('image.help')}
          error={imageError ?? fieldErrors.logoUrl}
          help={
            <FormHelpDialogText
              title={t('form.fields.logoUrl')}
              description={tOverlay('image.help')}
            />
          }
          variant="underline"
        >
          <ReferenceImageInput
            id="locale-logo"
            resource="locales"
            imageUrl={values.logoUrl}
            onImageUrlChange={(logoUrl) => setField('logoUrl', logoUrl)}
            uploadCommitRef={uploadCommitRef}
            initials={values.code.slice(0, 2).toUpperCase()}
            disabled={isBusy}
            error={imageError ?? fieldErrors.logoUrl}
            onUploadStateChange={setIsLogoUploading}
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
      </div>

      <fieldset className="space-y-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">{t('form.settings')}</legend>
        <BooleanSetting
          id="locale-is-rtl"
          label={t('form.fields.isRtl')}
          description={t('overlayForm.help.isRtl')}
          help={
            <FormHelpDialogText
              title={t('form.fields.isRtl')}
              description={t('overlayForm.help.isRtl')}
            />
          }
          checked={values.isRtl}
          disabled={isBusy}
          onCheckedChange={(checked) => setField('isRtl', checked)}
        />
        <BooleanSetting
          id="locale-is-enabled"
          label={t('form.fields.isEnabled')}
          description={t('overlayForm.help.isEnabled')}
          help={
            <FormHelpDialogText
              title={t('form.fields.isEnabled')}
              description={t('overlayForm.help.isEnabled')}
            />
          }
          checked={values.isEnabled}
          disabled={isBusy}
          onCheckedChange={(checked) => setField('isEnabled', checked)}
        />
      </fieldset>

      {submitError && (
        <ErrorState
          error={submitError}
          retryable={false}
          variant="compact"
          className="max-w-none"
        />
      )}

      <div className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex flex-wrap justify-end gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isBusy}
            className="h-10"
          >
            <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
            {t('actions.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={isBusy} className="h-10 gap-2">
          {isBusy && <Spinner size="sm" ariaLabel={t('actions.saving')} />}
          {!isBusy && <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden="true" />}
          {isBusy ? t('actions.saving') : t('actions.save')}
        </Button>
      </div>
    </form>
  );
}

/**
 * Aide contextuelle propre aux champs d’une langue.
 *
 * @param props Libellé et description localisés du champ.
 * @returns Déclencheur accessible vers le dialogue ou tiroir d’aide.
 */

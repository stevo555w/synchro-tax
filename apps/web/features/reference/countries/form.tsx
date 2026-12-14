'use client';

/**
 * @description **Formulaire de pays** — création ET édition, en mode
 * **underline** (aligné sur le flow de création d'organisation).
 *
 * **Mode `create`** — tous les champs éditables. Le `code` (ISO
 * alpha-2) est requis et participe au body `CreateCountryRequest`.
 *
 * **Mode `edit`** — fetch la ressource via `useCountry(id)`. Le
 * `code` est affiché en lecture seule (immuable — backend
 * `UpdateCountrySchema` l'exclut). Les autres champs sont éditables.
 * Le body envoyé est `UpdateCountryRequest` (sans `code`).
 *
 * **Style underline** — tous les champs utilisent
 * champs partagés, alignés sur desktop et empilés sur mobile, sans wrapper
 * redéfini dans cette ressource.
 * Les `<Input>` / `<Select>` / `<Checkbox>` enfants n'ont AUCUN
 * border/focus-ring — la ligne du bas porte l'affordance, la bordure
 * primaire apparaît au focus.
 *
 * **Sections** — 4 groupes visuels séparés par des `<h3>` :
 *   1. **Identité** — `code`, `nameFr`, `nameEn`, `phonePrefix`
 *   2. **Configuration** — `defaultCurrency`, `defaultLocale`,
 *      `timezone`
 *   3. **Médias** — `logoUrl`
 *   4. **Appartenances** — `isCemac`, `isOhada`, `isEnabled`
 *
 * **Fetch interne en edit** — `<CountriesForm>` fait le fetch initial
 * et bascule sur `<CountriesFormBody>` (avec `key=id`) une fois
 * `data` disponible. Évite les `useEffect` de synchronisation
 * (anti-pattern React 19).
 *
 * **Validation** — Zod par champ, en local. Le backend revalide tout
 * (`.strict()` + regex + CHECK DB). Les erreurs API sont rendues
 * dans `<FormAlert>` au-dessus du formulaire.
 *
 * **Référentiels externes** — `useEnabledCurrencies()` et
 * `useEnabledLocales()` chargés UNE FOIS au niveau du wrapper pour
 * alimenter les selects `defaultCurrency` / `defaultLocale`. TanStack
 * dédupe avec les caches déjà remplis par la page liste.
 *
 * ⚠️ **Props strictes — pas de `defaultValue`** — Le formulaire
 *    contrôle totalement ses inputs (`useState`). Les valeurs
 *    initiales sont passées à `<CountriesFormBody key={id}>` qui fait
 *    `useState(() => initial)`. Un remount (`key` change) réinitialise
 *    proprement.
 *
 * ⚠️ **Pas de `<StepForm>`** — 11 champs × 4 sections tiennent sur
 *    une seule colonne scrollable. Un wizard serait surchargé.
 *
 * ⚠️ **`onSuccess` — signature simplifiée** — Alignée sur
 *    `ResourceFormProps.onSuccess: () => void` du registry overlay.
 *    Le parent lit la ressource actualisée depuis TanStack Query
 *    (invalidation automatique par `useCreateCountry` /
 *    `useUpdateCountry`).
 *
 * ⚠️ **Mutation `reset()` sur mount** — `update.reset()` et
 *    `create.reset()` appelés AVANT la soumission pour éviter qu'une
 *    erreur d'une édition précédente s'affiche.
 *
 * ⚠️ **`phonePrefix` — regex backend** — `/^\+[0-9]{1,4}$/`.
 *    Champ texte simple (pas de PhoneInput complexe — un indicatif
 *    n'est pas un numéro complet).
 *
 * ⚠️ **`timezone` — pas de select** — IANA string trop variée pour
 *    une liste fiable. L'utilisateur saisit (ex. `Africa/Douala`),
 *    Zod valide via `Intl.DateTimeFormat` tenté en runtime.
 *
 * ⚠️ **`logoUrl` — avatar `ImageInput` ressource** — L’image est téléversée
 *    dans le bucket `guc-country-assets`; aucune route d'asset d'organisation
 *    n'est utilisée. L'ancien logo n'est supprimé qu'après sauvegarde réussie.
 *    Si l’overlay se ferme avant la sauvegarde, l’asset temporaire est
 *    supprimé par `ReferenceImageInput`, quel que soit le mode de fermeture.
 *
 * ⚠️ **`isCemac` / `isOhada` / `isEnabled`** — rendus par le composant
 *    partagé `BooleanSetting`, avec description et switch accessibles.
 *
 * ⚠️ **i18n — `admin.reference.countries.*`** — clés utilisées :
 *      - `form.createTitle`, `form.editTitle`
 *      - `form.createDescription`, `form.editDescription`
 *      - `form.fields.{code,nameFr,nameEn,phonePrefix,defaultCurrency,defaultLocale,timezone,logoUrl}`
 *      - `form.sections.{identity,configuration,media,memberships}`
 *      - `table.cemac`, `table.ohada`, `table.enabled`
 *      - `values.{member,notMember,enabled,disabled}`
 *      - `validation.{codeFormat,phonePrefixFormat,timezoneInvalid,urlInvalid,nameRequired}`
 *      - `actions.save`, `actions.cancel`, `actions.saving`
 *      - `form.loadingCurrencies`, `form.loadingLocales`
 *
 * Dépend de :
 *   - **react** : `useRef`, `useState`
 *   - **next-intl** : `useTranslations`
 *   - **@tanstack/react-query** : mutation states
 *   - **zod** : `z`
 *   - **@workspace/contracts** : `CountryResponse`,
 *     `CreateCountryRequest`, `UpdateCountryRequest`
 *   - **@workspace/ui/components/button** : `Button`
 *   - **@workspace/ui/components/checkbox** : `Checkbox`
 *   - **@workspace/ui/components/input** : `Input`
 *   - **@workspace/ui/components/label** : `Label`
 *   - **@workspace/ui/components/select** : `Select`, `SelectContent`,
 *     `SelectItem`, `SelectTrigger`, `SelectValue`
 *   - **@/components/common/error-state** : `ErrorState`
 *   - **@/components/form/form-alert** : `FormAlert`
 *   - **@/components/form/form-field** : `FormField` (shared)
 *   - **@/components/form/url-input** : `UrlInput`
 *   - **@/components/layout/route-loading-state** : `LoadingState`
 *   - **@/features/reference/hooks** : `useCountry`,
 *     `useCreateCountry`, `useUpdateCountry`,
 *     `useEnabledCurrencies`, `useEnabledLocales`
 *   - **@/lib/api/errors** : `toApiError`
 *
 * Utilisé par :
 *   - `features/reference/overlay/registry.tsx` (via `referenceRegistry`)
 *   - `app/[locale]/(app)/admin/reference/countries/page.tsx` (indirectement)
 */

import { useRef, useState } from 'react';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import type {
  CountryResponse,
  CreateCountryRequest,
  UpdateCountryRequest,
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
import { toast } from '@workspace/ui/components/toast';

import { ErrorState } from '@/components/common/error-state';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { Spinner } from '@/components/common/loading';
import { FormAlert } from '@/components/form/form-alert';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { LoadingState } from '@/components/layout/loading-state';
import { LocaleLabel } from '@/components/tables/factory';
import { ReferenceImageInput } from '@/features/reference/assets/reference-image-input';
import { deleteReferenceAsset, referenceAssetIdFromUrl } from '@/features/reference/assets/api';
import {
  useCountry,
  useCreateCountry,
  useEnabledCurrencies,
  useEnabledLocales,
  useUpdateCountry,
} from '@/features/reference/hooks';
import { toApiError } from '@/lib/api/errors';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du formulaire — alignées sur `ResourceFormProps` du registry.
 */
export interface CountriesFormProps {
  /** Mode `create` (aucun ID) ou `edit` (ID requis). */
  mode: 'create' | 'edit';
  /** Code ISO alpha-2 (uniquement en mode `edit`). */
  id?: string;
  /** Callback succès — appelé après création/édition réussie. */
  onSuccess: () => void;
  /** Callback annulation — ferme l'overlay sans sauvegarder. */
  onCancel: () => void;
}

// ════════════════════════════════════════════════════════════════════════════
// VALIDATION ZOD
// ════════════════════════════════════════════════════════════════════════════

const CODE_REGEX = /^[A-Z]{2}$/;
const PHONE_PREFIX_REGEX = /^\+[0-9]{1,4}$/;

function buildValidation(t: {
  codeFormat: string;
  nameRequired: string;
  phonePrefixFormat: string;
  timezoneInvalid: string;
  urlInvalid: string;
}) {
  return {
    code: z.string().trim().regex(CODE_REGEX, t.codeFormat),
    nameFr: z.string().trim().min(1, t.nameRequired).max(100),
    nameEn: z.string().trim().min(1, t.nameRequired).max(100),
    phonePrefix: z.string().trim().regex(PHONE_PREFIX_REGEX, t.phonePrefixFormat),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, t.timezoneInvalid),
    logoUrl: z
      .string()
      .trim()
      .refine((v) => !v || /^https:\/\//.test(v), t.urlInvalid)
      .nullable(),
  };
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT WRAPPER — fetch + état
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire de pays — wrapper qui gère le fetch initial (edit) et
 * délègue le rendu à `<CountriesFormBody>`.
 */
export function CountriesForm({ mode, id, onSuccess, onCancel }: CountriesFormProps) {
  const t = useTranslations('admin.reference.countries');
  const isEdit = mode === 'edit';

  const countryQuery = useCountry(id ?? '', { enabled: isEdit });

  if (isEdit) {
    if (countryQuery.isPending) {
      return (
        <LoadingState
          variant="centered"
          label={t('form.loadingCountry')}
          description={t('form.editDescription')}
        />
      );
    }
    if (countryQuery.isError) {
      return <ErrorState error={countryQuery.error} />;
    }
    return (
      <CountriesFormBody
        key={id}
        mode="edit"
        initial={countryQuery.data}
        onSuccess={onSuccess}
        onCancel={onCancel}
      />
    );
  }

  return <CountriesFormBody key="create" mode="create" onSuccess={onSuccess} onCancel={onCancel} />;
}

CountriesForm.displayName = 'CountriesForm';

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT BODY — formulaires create/edit
// ════════════════════════════════════════════════════════════════════════════

interface CountriesFormBodyProps {
  mode: 'create' | 'edit';
  initial?: CountryResponse;
  onSuccess: () => void;
  onCancel: () => void;
}

function CountriesFormBody({ mode, initial, onSuccess, onCancel }: CountriesFormBodyProps) {
  const t = useTranslations('admin.reference.countries');
  const tOverlay = useTranslations('admin.reference.overlay');
  const displayLocale = useLocale();
  const isEdit = mode === 'edit';

  // ── État du formulaire ────────────────────────────────────────────
  const [code, setCode] = useState(initial?.code ?? '');
  const [nameFr, setNameFr] = useState(initial?.nameFr ?? '');
  const [nameEn, setNameEn] = useState(initial?.nameEn ?? '');
  const [phonePrefix, setPhonePrefix] = useState(initial?.phonePrefix ?? '');
  const [defaultCurrency, setDefaultCurrency] = useState(initial?.defaultCurrency ?? 'XAF');
  const [defaultLocale, setDefaultLocale] = useState(initial?.defaultLocale ?? 'fr');
  const [timezone, setTimezone] = useState(initial?.timezone ?? 'Africa/Douala');
  const [logoUrl, setLogoUrl] = useState(initial?.logoUrl ?? '');
  const uploadCommitRef = useRef<(() => void) | null>(null);
  const [isLogoUploading, setIsLogoUploading] = useState(false);
  const [isCemac, setIsCemac] = useState(initial?.isCemac ?? true);
  const [isOhada, setIsOhada] = useState(initial?.isOhada ?? true);
  const [isEnabled, setIsEnabled] = useState(initial?.isEnabled ?? true);

  // ── Erreurs locales ───────────────────────────────────────────────
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [imageError, setImageError] = useState<string | null>(null);
  const hasAttemptedSubmit = useRef(false);

  // ── Référentiels ──────────────────────────────────────────────────
  const currencies = useEnabledCurrencies();
  const locales = useEnabledLocales();
  const selectedCurrency = currencies.data?.find((currency) => currency.code === defaultCurrency);

  // ── Mutations ─────────────────────────────────────────────────────
  const createMutation = useCreateCountry();
  const updateMutation = useUpdateCountry();
  const mutation = isEdit ? updateMutation : createMutation;

  const getFieldErrors = (values: {
    code: string;
    nameFr: string;
    nameEn: string;
    phonePrefix: string;
    timezone: string;
    logoUrl: string;
  }) => {
    const validators = buildValidation({
      codeFormat: t('form.validation.codeFormat'),
      nameRequired: t('form.validation.nameRequired'),
      phonePrefixFormat: t('form.validation.phonePrefixFormat'),
      timezoneInvalid: t('form.validation.timezoneInvalid'),
      urlInvalid: t('form.validation.urlInvalid'),
    });
    const nextErrors: Record<string, string> = {};
    if (!isEdit) {
      const result = validators.code.safeParse(values.code);
      if (!result.success) nextErrors.code = result.error.issues[0]?.message ?? '';
    }
    const nameFrResult = validators.nameFr.safeParse(values.nameFr);
    if (!nameFrResult.success) nextErrors.nameFr = nameFrResult.error.issues[0]?.message ?? '';
    const nameEnResult = validators.nameEn.safeParse(values.nameEn);
    if (!nameEnResult.success) nextErrors.nameEn = nameEnResult.error.issues[0]?.message ?? '';
    const phoneResult = validators.phonePrefix.safeParse(values.phonePrefix);
    if (!phoneResult.success) nextErrors.phonePrefix = phoneResult.error.issues[0]?.message ?? '';
    const tzResult = validators.timezone.safeParse(values.timezone);
    if (!tzResult.success) nextErrors.timezone = tzResult.error.issues[0]?.message ?? '';
    const logoResult = validators.logoUrl.safeParse(values.logoUrl.trim() || null);
    if (!logoResult.success) nextErrors.logoUrl = logoResult.error.issues[0]?.message ?? '';
    return nextErrors;
  };

  const updateValidatedField = <T extends string>(
    key: 'code' | 'nameFr' | 'nameEn' | 'phonePrefix' | 'timezone' | 'logoUrl',
    value: T,
    setValue: (value: T) => void,
  ) => {
    setValue(value);
    if (hasAttemptedSubmit.current) {
      setFieldErrors(
        getFieldErrors({
          code: key === 'code' ? value : code,
          nameFr: key === 'nameFr' ? value : nameFr,
          nameEn: key === 'nameEn' ? value : nameEn,
          phonePrefix: key === 'phonePrefix' ? value : phonePrefix,
          timezone: key === 'timezone' ? value : timezone,
          logoUrl: key === 'logoUrl' ? value : logoUrl,
        }),
      );
    }
  };

  // ── Validation + submit ───────────────────────────────────────────
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = getFieldErrors({ code, nameFr, nameEn, phonePrefix, timezone, logoUrl });

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      hasAttemptedSubmit.current = true;
      return;
    }

    mutation.reset();

    try {
      if (isEdit && initial) {
        const body: UpdateCountryRequest = {
          nameFr: nameFr.trim(),
          nameEn: nameEn.trim(),
          phonePrefix: phonePrefix.trim(),
          defaultCurrency,
          defaultLocale,
          timezone: timezone.trim(),
          logoUrl: logoUrl.trim() || null,
          isCemac,
          isOhada,
          isEnabled,
        };
        await updateMutation.mutateAsync({ code: initial.code, body });
      } else {
        const body: CreateCountryRequest = {
          code: code.trim().toUpperCase(),
          nameFr: nameFr.trim(),
          nameEn: nameEn.trim(),
          phonePrefix: phonePrefix.trim(),
          defaultCurrency,
          defaultLocale,
          timezone: timezone.trim(),
          logoUrl: logoUrl.trim() || null,
          isCemac,
          isOhada,
          isEnabled,
        };
        await createMutation.mutateAsync(body);
      }
    } catch {
      // Erreur API rendue par <FormAlert> via mutation.error.
      return;
    }

    uploadCommitRef.current?.();
    try {
      const previousLogoId = isEdit ? referenceAssetIdFromUrl('countries', initial?.logoUrl) : null;
      if (previousLogoId && initial?.logoUrl !== logoUrl) {
        await deleteReferenceAsset('countries', previousLogoId);
      }
    } catch {
      toast.add({
        type: 'warning',
        description: tOverlay('image.cleanupWarning'),
      });
    }
    onSuccess();
  };

  const isPending = mutation.isPending;
  const isBusy = isPending || isLogoUploading;
  const apiError = mutation.error ? toApiError(mutation.error) : null;

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-full flex-col gap-8 overflow-x-hidden"
      noValidate
    >
      {/* ── Erreur API ─────────────────────────────────────────────── */}
      {apiError && <FormAlert alert={apiError} onDismiss={() => mutation.reset()} />}

      {/* ═══ Section Identité ═══════════════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.identity')}
        </h3>

        <FormField
          id="country-code"
          label={t('form.fields.code')}
          description={t('form.help.code')}
          help={
            <FormHelpDialogText
              title={t('form.fields.code')}
              description={t('form.help.code')}
              triggerLabel={t('form.help.open')}
            />
          }
          required={!isEdit}
          error={fieldErrors.code}
          variant="underline"
        >
          <Input
            id="country-code"
            value={code}
            onChange={(e) => updateValidatedField('code', e.target.value.toUpperCase(), setCode)}
            placeholder="CM"
            maxLength={2}
            disabled={isEdit || isPending}
            readOnly={isEdit}
            className="h-10 font-mono uppercase"
            autoComplete="off"
            required={!isEdit}
          />
        </FormField>

        <FormField
          id="country-name-fr"
          label={t('form.fields.nameFr')}
          description={t('form.help.nameFr')}
          help={
            <FormHelpDialogText
              title={t('form.fields.nameFr')}
              description={t('form.help.nameFr')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          error={fieldErrors.nameFr}
          variant="underline"
        >
          <Input
            id="country-name-fr"
            value={nameFr}
            onChange={(e) => updateValidatedField('nameFr', e.target.value, setNameFr)}
            placeholder="Cameroun"
            maxLength={100}
            disabled={isPending}
            className="h-10"
            required
          />
        </FormField>

        <FormField
          id="country-name-en"
          label={t('form.fields.nameEn')}
          description={t('form.help.nameEn')}
          help={
            <FormHelpDialogText
              title={t('form.fields.nameEn')}
              description={t('form.help.nameEn')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          error={fieldErrors.nameEn}
          variant="underline"
        >
          <Input
            id="country-name-en"
            value={nameEn}
            onChange={(e) => updateValidatedField('nameEn', e.target.value, setNameEn)}
            placeholder="Cameroon"
            maxLength={100}
            disabled={isPending}
            className="h-10"
            required
          />
        </FormField>

        <FormField
          id="country-phone-prefix"
          label={t('form.fields.phonePrefix')}
          description={t('form.help.phonePrefix')}
          help={
            <FormHelpDialogText
              title={t('form.fields.phonePrefix')}
              description={t('form.help.phonePrefix')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          error={fieldErrors.phonePrefix}
          variant="underline"
        >
          <Input
            id="country-phone-prefix"
            value={phonePrefix}
            onChange={(e) => updateValidatedField('phonePrefix', e.target.value, setPhonePrefix)}
            placeholder="+237"
            maxLength={5}
            disabled={isPending}
            className="h-10 font-mono"
            required
          />
        </FormField>
      </section>

      {/* ═══ Section Configuration ══════════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.configuration')}
        </h3>

        <FormField
          id="country-default-currency"
          label={t('form.fields.defaultCurrency')}
          description={t('form.help.defaultCurrency')}
          help={
            <FormHelpDialogText
              title={t('form.fields.defaultCurrency')}
              description={t('form.help.defaultCurrency')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          variant="underline"
        >
          <Select
            value={defaultCurrency}
            onValueChange={(value) => setDefaultCurrency(value ?? '')}
            disabled={isPending || currencies.isPending}
          >
            <SelectTrigger
              id="country-default-currency"
              className="h-10 w-full min-w-0 overflow-hidden"
            >
              <SelectValue placeholder={t('form.loadingCurrencies')}>
                {selectedCurrency ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-mono">{defaultCurrency}</span>
                    <span className="truncate">{selectedCurrency.name}</span>
                  </span>
                ) : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="w-(--anchor-width) max-w-[calc(100vw-2rem)]">
              {(currencies.data ?? []).map((currency) => (
                <SelectItem key={currency.code} value={currency.code} className="min-w-0">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-mono">{currency.code}</span>
                    <span className="text-muted-foreground truncate">{currency.name}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField
          id="country-default-locale"
          label={t('form.fields.defaultLocale')}
          description={t('form.help.defaultLocale')}
          help={
            <FormHelpDialogText
              title={t('form.fields.defaultLocale')}
              description={t('form.help.defaultLocale')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          variant="underline"
        >
          <Select
            value={defaultLocale}
            onValueChange={(value) => setDefaultLocale(value ?? '')}
            disabled={isPending || locales.isPending}
          >
            <SelectTrigger
              id="country-default-locale"
              className="h-10 w-full min-w-0 overflow-hidden"
            >
              <SelectValue placeholder={t('form.loadingLocales')}>
                {locales.data?.some((locale) => locale.code === defaultLocale) ? (
                  <LocaleLabel
                    code={defaultLocale}
                    displayLocale={displayLocale}
                    locales={locales.data ?? []}
                  />
                ) : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="w-(--anchor-width) max-w-[calc(100vw-2rem)]">
              {(locales.data ?? []).map((locale) => (
                <SelectItem key={locale.code} value={locale.code} className="min-w-0">
                  <span className="flex min-w-0 items-center gap-2">
                    <LocaleLabel
                      code={locale.code}
                      displayLocale={displayLocale}
                      locales={locales.data ?? []}
                    />
                    <span className="text-muted-foreground shrink-0 font-mono">{locale.code}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField
          id="country-timezone"
          label={t('form.fields.timezone')}
          description={t('form.help.timezone')}
          help={
            <FormHelpDialogText
              title={t('form.fields.timezone')}
              description={t('form.help.timezone')}
              triggerLabel={t('form.help.open')}
            />
          }
          required
          error={fieldErrors.timezone}
          variant="underline"
        >
          <Input
            id="country-timezone"
            value={timezone}
            onChange={(e) => updateValidatedField('timezone', e.target.value, setTimezone)}
            placeholder="Africa/Douala"
            maxLength={64}
            disabled={isPending}
            className="h-10 font-mono"
            required
          />
        </FormField>
      </section>

      {/* ═══ Section Médias ═════════════════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.media')}
        </h3>

        <FormField
          id="country-logo"
          label={t('form.fields.logoUrl')}
          description={tOverlay('image.help')}
          help={
            <FormHelpDialogText
              title={t('form.fields.logoUrl')}
              description={tOverlay('image.help')}
              triggerLabel={t('form.help.open')}
            />
          }
          error={imageError ?? fieldErrors.logoUrl}
          variant="underline"
        >
          <ReferenceImageInput
            id="country-logo"
            resource="countries"
            imageUrl={logoUrl}
            onImageUrlChange={(value) => updateValidatedField('logoUrl', value, setLogoUrl)}
            variant="default"
            aspect="wide"
            objectFit="contain"
            uploadCommitRef={uploadCommitRef}
            initials={code || nameFr.slice(0, 2).toUpperCase()}
            disabled={isBusy}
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
        </FormField>
      </section>

      {/* ═══ Section Appartenances ══════════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.memberships')}
        </h3>

        <div className="space-y-3">
          <BooleanSetting
            id="country-is-cemac"
            label={t('table.cemac')}
            description={t('form.help.isCemac')}
            help={
              <FormHelpDialogText
                title={t('table.cemac')}
                description={t('form.help.isCemac')}
                triggerLabel={t('form.help.open')}
              />
            }
            checked={isCemac}
            onCheckedChange={setIsCemac}
            disabled={isPending}
          />
          <BooleanSetting
            id="country-is-ohada"
            label={t('table.ohada')}
            description={t('form.help.isOhada')}
            help={
              <FormHelpDialogText
                title={t('table.ohada')}
                description={t('form.help.isOhada')}
                triggerLabel={t('form.help.open')}
              />
            }
            checked={isOhada}
            onCheckedChange={setIsOhada}
            disabled={isPending}
          />
          <BooleanSetting
            id="country-is-enabled"
            label={t('table.enabled')}
            description={t('form.help.isEnabled')}
            help={
              <FormHelpDialogText
                title={t('table.enabled')}
                description={t('form.help.isEnabled')}
                triggerLabel={t('form.help.open')}
              />
            }
            checked={isEnabled}
            onCheckedChange={setIsEnabled}
            disabled={isPending}
          />
        </div>
      </section>

      {/* ═══ Actions ════════════════════════════════════════════════ */}
      <div className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex flex-wrap items-center justify-end gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={isBusy} className="h-10">
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isBusy}
          aria-busy={isBusy || undefined}
          className="h-10 min-w-28 gap-2"
        >
          {isBusy ? (
            <Spinner size="sm" ariaLabel={t('actions.saving')} />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden="true" />
          )}
          {isBusy ? t('actions.saving') : t('actions.save')}
        </Button>
      </div>
    </form>
  );
}

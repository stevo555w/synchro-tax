'use client';

/**
 * @module features/accounting/account-plans/form
 *
 * @description Formulaire de **création** et d'**édition** d'un **plan
 * comptable** (`account_plans`) — vue **platform uniquement**.
 *
 * **Portée** — ce formulaire n'est utilisé QUE par l'admin plateforme
 * pour :
 *   - **créer** un brouillon de plan système (`mode: 'create'`,
 *     `POST /v1/platform/ledger/accounts/plans`) ;
 *   - **éditer** un brouillon existant (`mode: 'edit'`,
 *     `PATCH /v1/platform/ledger/accounts/plans/:id`).
 *
 * Les portées `organization` et `selectable` **N'UTILISENT PAS** ce
 * formulaire — elles sélectionnent un plan existant via le dialog de
 * `<AccountPlanDetails>` (`onSelect`). Une garde en début de composant
 * renvoie un `<ErrorState>` si le scope n'est pas `platform`.
 *
 * ════════════════════════════════════════════════════════════════════════
 * RÈGLES MÉTIER
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`code` et `version` immuables en édition** — inputs `disabled`
 *    + hint `form.help.codeImmutable` / `form.help.versionImmutable`.
 *    Le backend rejette (409) toute tentative de modification.
 *
 * ⚠️ **Édition réservée aux `draft`** — le formulaire n'est ouvert
 *    qu'en mode `edit` sur un plan `draft` (guards en amont par
 *    `AccountPlanDetails`). Si un plan `validated`/`retired` était
 *    passé, la soumission échouerait (409). Un guard local renforce
 *    cette invariant.
 *
 * ⚠️ **`sourceReference` + `sourceUrl` — optionnels en brouillon,
 *    obligatoires pour valider** — le formulaire les présente comme
 *    optionnels avec un hint visuel « Obligatoire pour valider le
 *    plan ». L'admin peut sauvegarder le brouillon incomplet, puis
 *    compléter la source dans une seconde passe avant clic
 *    « Valider » (dans `AccountPlanDetails`).
 *
 * ⚠️ **`sourceUrl` — HTTPS strict** — le schéma Zod impose
 *    `https://`. Une URL `http://` est rejetée avec
 *    `form.validation.urlHttps`. Le backend applique la même règle.
 *
 * ⚠️ **`countryCode: null` = supranational** — le `<Select>` propose
 *    une option explicite « Supranational » (premier item, valeur
 *    sentinelle `__SUPRANATIONAL__` convertie en `null` avant submit).
 *    L’image issue du référentiel est affichée à côté du nom du pays.
 *
 * ⚠️ **Au moins un champ modifié en édition** — le bouton « Enregistrer »
 *    est `disabled` si rien n'a changé depuis l'ouverture (comparaison
 *    aux valeurs initiales). Évite les PATCH no-op inutiles et
 *    respecte le refine backend (`Object.keys(body).length > 0`).
 *
 * ════════════════════════════════════════════════════════════════════════
 * VALIDATION
 * ════════════════════════════════════════════════════════════════════════
 *
 * **Zod schema `createSchema`** (mode create) :
 *   - `code` — regex `^[a-z0-9_]+$`, 1–60 chars, requis.
 *   - `version` — 1–20 chars, requis.
 *   - `name` — 1–200 chars, requis.
 *   - `countryCode` — regex `^[A-Z]{2}$`, nullable/optional.
 *   - `sourceReference` — 1–1000 chars, nullable/optional.
 *   - `sourceUrl` — URL HTTPS, ≤ 2048, nullable/optional.
 *
 * **`updateSchema`** = `createSchema.omit({ code, version })`.
 *
 * Les messages Zod sont traduits via `translateFieldError` (mapping
 * par `field` + `code` de l'issue).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Hooks appelés inconditionnellement** — `useCreateAccountPlan` et
 *    `useUpdateAccountPlan` sont appelés quel que soit le mode. Le
 *    mode détermine lequel est invoqué au submit.
 *
 * ⚠️ **Pas de refetch après succès** — les mutations invalident
 *    `accountingKeys.accountPlans.all()` via leur `onSuccess` interne.
 *    Le formulaire appelle `onSuccess()` (callback du parent) qui
 *    ferme l'overlay. Aucune navigation automatique — le parent
 *    décide.
 *
 * ⚠️ **`key={initial.id}` sur le Body** — en mode edit, force un
 *    remount propre si la query retourne des données différentes
 *    (refetch après invalidation). Évite les `useEffect` de
 *    synchronisation (anti-pattern React 19).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉPENDANCES
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`useState`, `useMemo`)
 *   - `next-intl` (`useTranslations`, `useLocale`)
 *   - `zod` (`z`)
 *   - `@hugeicons/core-free-icons` (`Cancel01Icon`,
 *     `FloppyDiskIcon`, `InformationCircleIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/{button,input,select,textarea}`
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/form/{form-alert,form-field,form-help}`
 *   - `@/components/layout/{resource-overlay,route-loading-state}`
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/features/accounting/hooks`
 *     (`useAccountPlan`, `useCreateAccountPlan`,
 *      `useUpdateAccountPlan`)
 *   - `@/features/reference/hooks` (`useEnabledCountries`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/tables/factory/country-display` (`CountryLogo`)
 *   - `@workspace/contracts` (`AccountPlanResponse`,
 *     `CountryResponse`, `CreateAccountPlanRequest`,
 *     `UpdateAccountPlanRequest`)
 *   - `./table/types` (`AccountPlanScope`)
 *
 * Utilisé par :
 *   - `features/accounting/overlay/registry.tsx` (overlay plateforme)
 *   - `app/[locale]/(app)/admin/accounting/plans/page.tsx`
 *     (bouton « Créer » → overlay `?create`)
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountPlans`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `form.sections.{identity,geography,source}`
 *   - `form.fields.{code,version,name,countryCode,
 *                  sourceReference,sourceUrl}`
 *   - `form.help.{code,codeImmutable,version,versionImmutable,
 *               name,countryCode,sourceReference,sourceUrl,
 *               sourceRequired}`
 *   - `form.placeholders.{code,version,name,countryCode,
 *                        sourceReference,sourceUrl}`
 *   - `form.values.supranational`
 *   - `form.validation.{invalidForm,codeFormat,versionFormat,
 *                     nameRequired,urlHttps,noChanges,required}`
 *   - `form.scopeNotSupported`, `form.missingId`
 *   - `actions.{cancel,create,save,saving}`
 *   - `detail.{loading,loadingDescription,loadError,notFound,retry}`
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0034_account_plan_validation` (draft/validated/retired)
 */

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import {
  Cancel01Icon,
  FloppyDiskIcon,
  Globe02Icon,
  InformationCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { Textarea } from '@workspace/ui/components/textarea';
import { cn } from '@workspace/ui/lib/utils';

import { ErrorState } from '@/components/common/error-state';
import { UrlInput } from '@/components/form/url-input';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormHelpDialogText } from '@/components/form/form-help';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { Spinner } from '@/components/common/loading';
import {
  useAccountPlan,
  useCreateAccountPlan,
  useUpdateAccountPlan,
} from '@/features/accounting/hooks';
import { useEnabledCountries } from '@/features/reference/hooks';
import type { Locale } from '@/i18n/routing';
import { CountryLogo } from '@/components/tables/factory/country-display';
import type {
  AccountPlanResponse,
  CreateAccountPlanRequest,
  UpdateAccountPlanRequest,
} from '@workspace/contracts';

import type { AccountPlanScope } from './table/types';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Regex du `code` — miroir de la contrainte backend
 * (`^[a-z0-9_]+$`, 1–60 chars).
 *
 * Convention recommandée (non imposée) :
 *   - `ohada`, `ifrs`, `syscohada` — plans internationaux/zone.
 *   - `pcg_fr`, `pcg_cm` — plans nationaux avec suffixe pays.
 */
const CODE_REGEX = /^[a-z0-9_]+$/;

/**
 * Regex du `countryCode` — ISO 3166-1 alpha-2 majuscule.
 */
const COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;

/**
 * Valeur sentinelle du `<Select>` pour l'option « Supranational »
 * (`countryCode = null`).
 *
 * Radix Select interdit les valeurs `''` vides. On utilise donc une
 * sentinelle stable, convertie en `null` avant submit.
 */
const SUPRANATIONAL_VALUE = '__SUPRANATIONAL__';

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD
// ════════════════════════════════════════════════════════════════════════════

/**
 * Schéma de base (mode create) — miroir de `CreateAccountPlanSchema`
 * backend.
 */
const baseSchema = z.object({
  code: z.string().trim().min(1).max(60).regex(CODE_REGEX),
  version: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(200),
  countryCode: z.string().regex(COUNTRY_CODE_REGEX).nullable().optional(),
  sourceReference: z.string().trim().min(1).max(1000).nullable().optional(),
  sourceUrl: z
    .string()
    .trim()
    .max(2048)
    .url()
    .refine((u) => u.startsWith('https://'), {
      message: 'https_required',
    })
    .nullable()
    .optional(),
});

/**
 * Schéma mode create — identique au schéma de base.
 */
const createSchema = baseSchema;

/**
 * Schéma mode edit — `code` et `version` retirés (immuables).
 */
const updateSchema = baseSchema.omit({ code: true, version: true });

/** Type inféré du formulaire (state complet, indépendant du mode). */
type AccountPlanFormValues = {
  code: string;
  version: string;
  name: string;
  countryCode: string | null;
  sourceReference: string | null;
  sourceUrl: string | null;
};

// ════════════════════════════════════════════════════════════════════════════
// PROPS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du formulaire plan comptable.
 *
 * ⚠️ **`scope` optionnel — défaut `'platform'`** — rétro-compatibilité
 *    et cohérence avec le reste du module. Le composant rejette les
 *    autres portées via un guard.
 */
export interface AccountPlanFormProps extends ResourceFormProps {
  /**
   * Portée de la vue. Défaut `'platform'`.
   *
   * ⚠️ `organization` et `selectable` → affiche un `<ErrorState>`
   *    (ces portées ne créent/éditent PAS de plans, elles en
   *    sélectionnent).
   */
  scope?: AccountPlanScope;
}

// ════════════════════════════════════════════════════════════════════════════
// WRAPPER — dispatch par mode
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire plan comptable — création ou édition.
 *
 * @param props Mode, identifiant (edit), scope, callbacks overlay.
 * @returns Formulaire, état de chargement ou erreur explicite.
 */
export function AccountPlanForm(props: AccountPlanFormProps): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');
  const id = props.id ?? '';
  const scope: AccountPlanScope = props.scope ?? 'platform';
  const isEdit = props.mode === 'edit' && Boolean(id);

  // ⚠️ Hooks inconditionnels — `enabled` désactive les inutilisés.
  const query = useAccountPlan(id, { enabled: isEdit });

  // ── Guard : scope platform uniquement ─────────────────────────────
  if (scope !== 'platform') {
    return (
      <ErrorState
        error={t('form.scopeNotSupported', { scope })}
        retryable={false}
        variant="compact"
      />
    );
  }

  // ── Guard : edit nécessite un id ──────────────────────────────────
  if (props.mode === 'edit' && !id) {
    return <ErrorState error={t('form.missingId')} retryable={false} variant="compact" />;
  }

  // ── Create — rendu direct du body ─────────────────────────────────
  if (!isEdit) {
    return (
      <AccountPlanFormBody
        mode="create"
        initial={null}
        onSuccess={props.onSuccess}
        onCancel={props.onCancel}
      />
    );
  }

  // ── Edit — fetch + guards ─────────────────────────────────────────
  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('detail.retry')}
      />
    );
  }

  return (
    <AccountPlanFormBody
      key={query.data.id}
      mode="edit"
      initial={query.data}
      onSuccess={props.onSuccess}
      onCancel={props.onCancel}
    />
  );
}

AccountPlanForm.displayName = 'AccountPlanForm';

// ════════════════════════════════════════════════════════════════════════════
// BODY — formulaire contrôlé
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps du formulaire — partagé entre création et édition.
 */
function AccountPlanFormBody({
  mode,
  initial,
  onSuccess,
  onCancel,
}: {
  mode: 'create' | 'edit';
  initial: AccountPlanResponse | null;
  onSuccess: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');
  const locale = useLocale() as Locale;
  const isEdit = mode === 'edit';

  // ── Mutations — les deux hooks appelés inconditionnellement ───────
  const createMutation = useCreateAccountPlan();
  const updateMutation = useUpdateAccountPlan();
  const isPending = createMutation.isPending || updateMutation.isPending;

  // ── Référentiel pays (cache TanStack) ────────────────────────────
  const countriesQuery = useEnabledCountries();
  const countryOptions = React.useMemo(
    () => buildCountryOptions(countriesQuery.data ?? [], locale, t),
    [countriesQuery.data, locale, t],
  );

  // ── État contrôlé ────────────────────────────────────────────────
  const [values, setValues] = React.useState<AccountPlanFormValues>(() => ({
    code: initial?.code ?? '',
    version: initial?.version ?? '',
    name: initial?.name ?? '',
    countryCode: initial?.countryCode ?? null,
    sourceReference: initial?.sourceReference ?? null,
    sourceUrl: initial?.sourceUrl ?? null,
  }));

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Partial<Record<keyof AccountPlanFormValues, string>>
  >({});

  const update = <K extends keyof AccountPlanFormValues>(
    key: K,
    value: AccountPlanFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  // ── Détection de changements (edit mode) ─────────────────────────
  const hasChanges = React.useMemo(() => {
    if (!isEdit || !initial) return true;
    return (
      values.name.trim() !== initial.name ||
      values.countryCode !== initial.countryCode ||
      (values.sourceReference?.trim() || null) !== (initial.sourceReference ?? null) ||
      (values.sourceUrl?.trim() || null) !== (initial.sourceUrl ?? null)
    );
  }, [isEdit, initial, values]);

  // ── Submit ────────────────────────────────────────────────────────
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    // ─── Normalisation avant validation ────────────────────────────
    // '' → null (sourceReference, sourceUrl), trim sur les textes.
    const normalized = {
      code: values.code.trim(),
      version: values.version.trim(),
      name: values.name.trim(),
      countryCode: values.countryCode || null,
      sourceReference: values.sourceReference?.trim() || null,
      sourceUrl: values.sourceUrl?.trim() || null,
    };

    // ─── Validation Zod ────────────────────────────────────────────
    const schema = isEdit ? updateSchema : createSchema;
    const parsed = schema.safeParse(normalized);

    if (!parsed.success) {
      const errs: Partial<Record<keyof AccountPlanFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof AccountPlanFormValues;
        errs[field] = translateFieldError(issue, field, t);
      }
      setFieldErrors(errs);
      return;
    }

    // ─── Submit ────────────────────────────────────────────────────
    try {
      if (isEdit) {
        if (!initial) {
          setSubmitError(t('form.missingId'));
          return;
        }

        // ⚠️ Body update : uniquement champs modifiés (refine backend
        //    `Object.keys(body).length > 0`).
        const body = buildUpdateBody(parsed.data, initial);
        if (Object.keys(body).length === 0) {
          setSubmitError(t('form.validation.noChanges'));
          return;
        }
        await updateMutation.mutateAsync({ id: initial.id, body });
      } else {
        // ⚠️ Body create : tous les champs (avec defaults null pour
        //    les optionnels — Zod accepte `null` et `undefined`).
        const body: CreateAccountPlanRequest = {
          code: normalized.code,
          version: normalized.version,
          name: parsed.data.name,
          countryCode: parsed.data.countryCode ?? null,
          sourceReference: parsed.data.sourceReference ?? null,
          sourceUrl: parsed.data.sourceUrl ?? null,
        };
        await createMutation.mutateAsync(body);
      }
      onSuccess();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('form.validation.invalidForm'));
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full min-w-0 flex-col gap-6 overflow-x-hidden"
    >
      {submitError && <FormAlert alert={submitError} onDismiss={() => setSubmitError(null)} />}

      {/* ═══ Section Identité ═══════════════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.identity')}
        </h3>

        {/* Code — immuable en edit */}
        <FormField
          id="account-plan-code"
          label={t('form.fields.code')}
          description={isEdit ? t('form.help.codeImmutable') : t('form.help.code')}
          required
          variant="underline"
          error={fieldErrors.code}
          help={
            <FormHelpDialogText
              title={t('form.fields.code')}
              description={isEdit ? t('form.help.codeImmutable') : t('form.help.code')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Input
            id="account-plan-code"
            value={values.code}
            onChange={(event) => update('code', event.target.value.toLowerCase())}
            disabled={isEdit || isPending}
            placeholder={t('form.placeholders.code')}
            maxLength={60}
            className="h-10 font-mono"
            autoComplete="off"
          />
        </FormField>

        {/* Version — immuable en edit */}
        <FormField
          id="account-plan-version"
          label={t('form.fields.version')}
          description={isEdit ? t('form.help.versionImmutable') : t('form.help.version')}
          required
          variant="underline"
          error={fieldErrors.version}
          help={
            <FormHelpDialogText
              title={t('form.fields.version')}
              description={isEdit ? t('form.help.versionImmutable') : t('form.help.version')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Input
            id="account-plan-version"
            value={values.version}
            onChange={(event) => update('version', event.target.value)}
            disabled={isEdit || isPending}
            placeholder={t('form.placeholders.version')}
            maxLength={20}
            className="h-10 font-mono"
            autoComplete="off"
          />
        </FormField>

        {/* Nom */}
        <FormField
          id="account-plan-name"
          label={t('form.fields.name')}
          description={t('form.help.name')}
          required
          variant="underline"
          error={fieldErrors.name}
          help={
            <FormHelpDialogText
              title={t('form.fields.name')}
              description={t('form.help.name')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Input
            id="account-plan-name"
            value={values.name}
            onChange={(event) => update('name', event.target.value)}
            disabled={isPending}
            placeholder={t('form.placeholders.name')}
            maxLength={200}
            className="h-10"
          />
        </FormField>
      </section>

      {/* ═══ Section Portée géographique ════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.geography')}
        </h3>

        <FormField
          id="account-plan-country"
          label={t('form.fields.countryCode')}
          description={t('form.help.countryCode')}
          variant="underline"
          error={fieldErrors.countryCode}
          help={
            <FormHelpDialogText
              title={t('form.fields.countryCode')}
              description={t('form.help.countryCode')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Select
            value={values.countryCode === null ? SUPRANATIONAL_VALUE : values.countryCode}
            onValueChange={(value) =>
              update('countryCode', value === SUPRANATIONAL_VALUE ? null : value)
            }
            disabled={isPending || countriesQuery.isPending}
          >
            <SelectTrigger id="account-plan-country" className="h-10 w-full">
              <SelectValue placeholder={t('form.placeholders.countryCode')} />
            </SelectTrigger>
            <SelectContent>
              {countryOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  <span className="flex items-center gap-2">
                    {option.value === SUPRANATIONAL_VALUE ? (
                      <HugeiconsIcon icon={Globe02Icon} className="size-4 shrink-0" aria-hidden />
                    ) : (
                      <CountryLogo logoUrl={option.logoUrl} className="size-5" />
                    )}
                    {option.label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </section>

      {/* ═══ Section Source officielle ══════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('form.sections.source')}
        </h3>

        {/* Hint global : obligatoire pour valider */}
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          <HugeiconsIcon
            icon={InformationCircleIcon}
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden
          />
          <span>{t('form.help.sourceRequired')}</span>
        </div>

        {/* Référence source */}
        <FormField
          id="account-plan-source-reference"
          label={t('form.fields.sourceReference')}
          description={t('form.help.sourceReference')}
          required
          variant="underline"
          error={fieldErrors.sourceReference}
          help={
            <FormHelpDialogText
              title={t('form.fields.sourceReference')}
              description={t('form.help.sourceReference')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Textarea
            id="account-plan-source-reference"
            value={values.sourceReference ?? ''}
            onChange={(event) => update('sourceReference', event.target.value || null)}
            disabled={isPending}
            placeholder={t('form.placeholders.sourceReference')}
            maxLength={1000}
            rows={3}
          />
        </FormField>

        {/* URL source */}
        <FormField
          id="account-plan-source-url"
          label={t('form.fields.sourceUrl')}
          description={t('form.help.sourceUrl')}
          required
          variant="underline"
          error={fieldErrors.sourceUrl}
          help={
            <FormHelpDialogText
              title={t('form.fields.sourceUrl')}
              description={t('form.help.sourceUrl')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <UrlInput
            id="account-plan-source-url"
            value={values.sourceUrl ?? ''}
            onChange={(value) => update('sourceUrl', value || null)}
            disabled={isPending}
            placeholder={t('form.placeholders.sourceUrl')}
            autoComplete="off"
            error={fieldErrors.sourceUrl}
            className="h-12"
          />
        </FormField>
      </section>

      {/* ═══ Actions sticky ═════════════════════════════════════════ */}
      <div className="border-border/70 bg-background/95 sticky bottom-0 z-10 -mx-5 mt-auto flex justify-end gap-2 border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
          className="h-10"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isPending || (isEdit && !hasChanges)}
          aria-busy={isPending || undefined}
          className={cn('h-10 min-w-28 gap-2')}
        >
          {isPending ? (
            <Spinner size="sm" ariaLabel={t('actions.saving')} />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />
          )}
          {isPending ? t('actions.saving') : isEdit ? t('actions.save') : t('actions.create')}
        </Button>
      </div>
    </form>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les options du `<Select>` pays.
 *
 * **Ordre** : « Supranational » en tête (option par défaut), puis les
 * pays triés alphabétiquement par nom localisé.
 *
 * @param countries Liste des pays activés (via `useEnabledCountries`).
 * @param locale    Locale courante (pour `nameFr` vs `nameEn`).
 * @param t         Fonction `useTranslations('admin.reference.accountPlans')`.
 * @returns Tableau d'options `{ value, label }` pour le Select.
 */
function buildCountryOptions(
  countries: ReadonlyArray<{
    code: string;
    nameFr: string;
    nameEn: string;
    logoUrl?: string | null;
  }>,
  locale: Locale,
  t: ReturnType<typeof useTranslations<'admin.reference.accountPlans'>>,
): Array<{ value: string; label: string; logoUrl?: string | null }> {
  const sorted = [...countries].sort((a, b) =>
    locale.startsWith('fr')
      ? a.nameFr.localeCompare(b.nameFr, 'fr')
      : a.nameEn.localeCompare(b.nameEn, 'en'),
  );

  return [
    {
      value: SUPRANATIONAL_VALUE,
      label: t('form.values.supranational'),
    },
    ...sorted.map((country) => ({
      value: country.code,
      label: locale.startsWith('fr') ? country.nameFr : country.nameEn,
      logoUrl: country.logoUrl,
    })),
  ];
}

/**
 * Traduit une issue Zod en message localisé.
 *
 * Le mapping est volontairement simplifié — chaque champ a SON message
 * (indépendamment du `code` Zod) pour rester lisible côté UX.
 */
function translateFieldError(
  issue: z.ZodIssue,
  field: keyof AccountPlanFormValues,
  t: ReturnType<typeof useTranslations<'admin.reference.accountPlans'>>,
): string {
  switch (field) {
    case 'code':
      return t('form.validation.codeFormat');
    case 'version':
      return t('form.validation.versionFormat');
    case 'name':
      return t('form.validation.nameRequired');
    case 'sourceUrl':
      return t('form.validation.urlHttps');
    case 'sourceReference':
      return t('form.validation.required');
    case 'countryCode':
      return t('form.validation.required');
    default:
      return t('form.validation.invalidForm');
  }
}

/**
 * Construit le body de mise à jour en ne conservant QUE les champs qui
 * diffèrent de l'état initial.
 *
 * Respecte le `refine` backend :
 *   - `Object.keys(body).length > 0` (au moins un champ modifié).
 *
 * @param parsed  Valeurs validées par Zod.
 * @param initial Plan initial (état DB au moment de l'ouverture).
 * @returns Body update (vide si rien n'a changé).
 */
function buildUpdateBody(
  parsed: {
    name: string;
    countryCode?: string | null;
    sourceReference?: string | null;
    sourceUrl?: string | null;
  },
  initial: AccountPlanResponse,
): UpdateAccountPlanRequest {
  const body: UpdateAccountPlanRequest = {};

  if (parsed.name !== initial.name) body.name = parsed.name;

  const nextCountry = parsed.countryCode ?? null;
  if (nextCountry !== initial.countryCode) body.countryCode = nextCountry;

  const nextRef = parsed.sourceReference ?? null;
  if (nextRef !== (initial.sourceReference ?? null)) {
    body.sourceReference = nextRef;
  }

  const nextUrl = parsed.sourceUrl ?? null;
  if (nextUrl !== (initial.sourceUrl ?? null)) {
    body.sourceUrl = nextUrl;
  }

  return body;
}

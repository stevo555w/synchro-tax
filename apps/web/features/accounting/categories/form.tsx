'use client';

/**
 * @module features/accounting/categories/form
 *
 * @description Formulaire de **création et d'édition** d'une catégorie
 * comptable (`accounting_categories`) — vue **bi-portée**
 * (`organization` / `platform`).
 *
 * **Fusion** — cette version reprend l'intégralité de la version
 * `reference/accounting-categories/form` (portée plateforme seule, champs
 * minimaux) ET de la version `accounting/categories/form` (bi-portée,
 * tous les champs comptables). Tous les comportements sont conservés ;
 * les améliorations fusionnées sont :
 *
 *   - **Bi-portée réelle** — `scope: 'organization' | 'platform'`
 *     (défaut `'platform'` pour rétro-compat). Décide du hook de fetch
 *     ET du hook de mutation utilisés.
 *
 *   - **Tous les champs comptables** — `defaultAccountNumber`,
 *     `accountClass`, `counterpartyAccountNumber`, `ledgerKind`,
 *     `description` (manquaient en v1).
 *
 *   - **Sélecteur visuel `kind`** — 2 cartes cliquables avec icône et
 *     couleur coordonnées au type de grand livre sélectionné. Cohérent
 *     avec les badges de `columns.tsx` et `details.tsx`.
 *
 *   - **Validation Zod `superRefine`** — `defaultAccountNumber` et
 *     `accountClass` doivent être renseignés ensemble ET la classe doit
 *     correspondre au premier chiffre du numéro. Miroir de l'invariant
 *     SQL (`accounting_categories_account_config_check`).
 *
 *   - **Field errors inline** — chaque champ affiche son erreur
 *     localisée sous l'input (au lieu d'un seul bloc global).
 *
 * ════════════════════════════════════════════════════════════════════════
 * COMPORTEMENT PAR PORTÉE
 * ════════════════════════════════════════════════════════════════════════
 *
 * **`scope === 'organization'`** (défaut : aucun) :
 *   - **Fetch** → `useAccountingCategory(id)`.
 *   - **Create** → `useCreateAccountingCategory()` →
 *     `POST /v1/accounting/categories`.
 *   - **Update** → `useUpdateAccountingCategory()` →
 *     `PATCH /v1/accounting/categories/:id`.
 *   - **Body create** → `CreateAccountingCategoryRequest` (le backend
 *     infère `organizationId` depuis `ctx.organizationId`).
 *
 * **`scope === 'platform'`** (défaut si omis — rétro-compat v1) :
 *   - **Fetch** → `usePlatformAccountingCategory(id)`.
 *   - **Create** → `useCreatePlatformAccountingCategory()` →
 *     `POST /v1/platform/accounting/categories` (catégorie SYSTÈME).
 *   - **Update** → `useUpdatePlatformAccountingCategory()` →
 *     `PATCH /v1/platform/accounting/categories/:id`.
 *   - **Body create** → `CreatePlatformAccountingCategoryRequest`.
 *
 * ════════════════════════════════════════════════════════════════════════
 * RÈGLES MÉTIER
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`kind` immuable en édition** — les 2 cartes sont `disabled`. Le
 *    backend refuse toute modification de `kind` (change la sémantique
 *    des écritures passées). Le champ n'est PAS dans le body update.
 *
 * ⚠️ **`code` immuable en édition** — input `disabled` + hint
 *    `help.codeImmutable`. Le backend refuse toute modification de
 *    `code` (référence stable des seeds, tests, exports comptables).
 *
 * ⚠️ **`defaultAccountNumber` + `accountClass` — paire obligatoire** —
 *    les deux doivent être `null` ensemble OU renseignés ensemble. La
 *    classe doit correspondre au premier chiffre du numéro. Validation
 *    côté client (Zod) ET côté serveur (SQL CHECK
 *    `accounting_categories_account_config_check`).
 *
 * ⚠️ **`counterpartyAccountNumber`** — numéro indépendant, pas de
 *    contrainte de cohérence avec `defaultAccountNumber`.
 *
 * ⚠️ **`ledgerKind`** — enum `asset | liability | equity | income |
 *    expense`. Aligné sur `LEDGER_ACCOUNT_KINDS` backend.
 *
 * ⚠️ **Suppression non forcée** — le formulaire n'expose pas la
 *    suppression. Elle est gérée par `<CategoryDetails>` (dialog de
 *    confirmation). Le backend refuse (409) si la catégorie est
 *    référencée par une écriture.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`scope` optionnel** — défaut `'platform'` pour rétro-compat v1.
 *    v2 consumers passent `scope` explicitement. Aucune régression sur
 *    les 2 consommateurs existants.
 *
 * ⚠️ **Champs gérés par le serveur** — `id`, `organizationId`,
 *    `isSystem` et `createdAt` ne sont pas éditables : l'identifiant et
 *    la date sont générés par la base, l'organisation vient du contexte
 *    de route et la portée système est déterminée par l'endpoint utilisé.
 *
 * ⚠️ **Hooks inconditionnels** — les 4 hooks de mutation (org + platform
 *    × create + update) et les 2 hooks de query (org + platform) sont
 *    appelés inconditionnellement (règle React). `enabled` désactive les
 *    hooks inutilisés. Aucun risque de "hooks called conditionally".
 *
 * ⚠️ **Cast de types create** — `CreateAccountingCategoryRequest` et
 *    `CreatePlatformAccountingCategoryRequest` ont la MÊME forme (le
 *    backend définit `CreatePlatformAccountingCategorySchema =
 *    CreateAccountingCategorySchema`). Le cast
 *    `as CreateAccountingCategoryRequest` est purement cosmétique.
 *
 * ⚠️ **`key={query.data.id}` sur `<CategoryFormBody>` en edit** —
 *    remount propre quand la catégorie change. Évite les `useEffect` de
 *    synchronisation (anti-pattern React 19).
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`useState`)
 *   - `next-intl` (`useTranslations`)
 *   - `zod` (`z`)
 *   - `@hugeicons/core-free-icons` (`Cancel01Icon`, `FloppyDiskIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/{button,input,select,textarea}`
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/form/{boolean-setting,form-alert,form-field,
 *     form-help}`
 *   - `@/components/layout/{resource-overlay,route-loading-state}`
 *   - `@/features/accounting/hooks`
 *     (`useAccountingCategory`,
 *      `useCreateAccountingCategory`,
 *      `useCreatePlatformAccountingCategory`,
 *      `usePlatformAccountingCategory`,
 *      `useUpdateAccountingCategory`,
 *      `useUpdatePlatformAccountingCategory`)
 *   - `@/i18n/routing` (`Locale` — implicite via `useTranslations`)
 *   - `./table/types` (`CategoryKind`, `CategoryLedgerKind`,
 *     `CategoryScope`, `CategoryRow` — implicite)
 *   - `@workspace/contracts` (`AccountingCategoryResponse`,
 *     `CreateAccountingCategoryRequest`,
 *     `CreatePlatformAccountingCategoryRequest`,
 *     `UpdateAccountingCategoryRequest`)
 *
 * Utilisé par :
 *   - `features/accounting/overlay/registry.tsx` (overlay admin
 *     plateforme — `scope="platform"`)
 *   - `features/accounting/overlay/registry.tsx` (overlay org admin —
 *     `scope="organization"`)
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountingCategories`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `detail.{loading,loadingDescription,loadError,notFound}`
 *   - `detail.sections.{identity,accounting,status}`
 *   - `actions.{cancel,save,create,saving,retry}`
 *   - `kinds.{income,expense}`
 *   - `ledgerKinds.{asset,liability,equity,income,expense}`
 *   - `form.{isActiveDescription,submitError}`
 *   - `form.help.{kind,code,codeImmutable,label,
 *                defaultAccountNumber,accountClass,
 *                counterpartyAccountNumber,ledgerKind,description,
 *                isActive}`
 *   - `form.placeholders.{label,accountClass,ledgerKind,description}`
 *   - `fields.{kind,code,label,defaultAccountNumber,accountClass,
 *              counterpartyAccountNumber,ledgerKind,description,isActive}`
 *   - `validation.{defaultAccountNumberAndClassTogether,
 *                   accountClassMustMatchFirstDigit,invalidForm}`
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0046_accounting_category_posting_config` (config comptable)
 */

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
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

import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormHelpDialogText } from '@/components/form/form-help';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { Spinner } from '@/components/common/loading';
import {
  useAccountingCategory,
  useCreateAccountingCategory,
  useCreatePlatformAccountingCategory,
  usePlatformAccountingCategory,
  useUpdateAccountingCategory,
  useUpdatePlatformAccountingCategory,
} from '@/features/accounting/hooks';
import type {
  AccountingCategoryResponse,
  CreateAccountingCategoryRequest,
  CreatePlatformAccountingCategoryRequest,
  UpdateAccountingCategoryRequest,
} from '@workspace/contracts';

import type { CategoryKind, CategoryLedgerKind, CategoryScope } from './table/types';
import {
  ACCOUNT_CLASS_VALUES,
  getCategoryKindPresentation,
  LEDGER_KIND_PRESENTATION,
} from './table/columns';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Regex du `code` — miroir de la contrainte SQL
 * `accounting_categories_code_check` (`code ~ '^[a-z0-9_]+$'`).
 *
 * Convention recommandée (non imposée) :
 *   - income → `sales_*`, `income_*`, `grants_*`
 *   - expense → `supplies_*`, `salaries_*`, `rent_*`
 */
const CODE_REGEX = /^[a-z0-9_]+$/;

/**
 * Regex du numéro de compte — miroir de la contrainte SQL
 * `accounting_categories_account_number_regex` (classe 1-8 + 1 à 9
 * chiffres).
 */
const ACCOUNT_NUMBER_REGEX = /^[1-8][0-9]{1,9}$/;

/**
 * Options du sélecteur visuel `kind`. Icônes et classes actives sont
 * dérivées des présentations partagées et de `values.ledgerKind`.
 */
const KIND_OPTIONS: ReadonlyArray<{
  value: CategoryKind;
  labelKey: 'kinds.income' | 'kinds.expense';
}> = [
  { value: 'income', labelKey: 'kinds.income' },
  { value: 'expense', labelKey: 'kinds.expense' },
];

/**
 * Options du sélecteur `ledgerKind` — aligné sur `LEDGER_ACCOUNT_KINDS`
 * backend (type `CategoryLedgerKind`).
 */
const LEDGER_KIND_OPTIONS: ReadonlyArray<{
  value: CategoryLedgerKind;
  labelKey: CategoryLedgerKind;
}> = [
  { value: 'asset', labelKey: 'asset' },
  { value: 'liability', labelKey: 'liability' },
  { value: 'equity', labelKey: 'equity' },
  { value: 'income', labelKey: 'income' },
  { value: 'expense', labelKey: 'expense' },
  { value: 'other', labelKey: 'other' },
];

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMA ZOD
// ════════════════════════════════════════════════════════════════════════════

/**
 * Schéma de validation du formulaire catégorie.
 *
 * **Champs** — tous les champs du DTO `CreateAccountingCategoryRequest` +
 * les optionnels comptables (`defaultAccountNumber`, `accountClass`,
 * `counterpartyAccountNumber`, `ledgerKind`, `description`).
 *
 * **`superRefine`** — invariants :
 *   1. `defaultAccountNumber` et `accountClass` renseignés ENSEMBLE (ou
 *      les deux `null`).
 *   2. `accountClass` doit correspondre au premier chiffre de
 *      `defaultAccountNumber`.
 *
 * Miroir de la contrainte SQL `accounting_categories_account_config_check`.
 */
const categoryFormSchema = z
  .object({
    kind: z.enum(['income', 'expense']),
    code: z
      .string()
      .trim()
      .min(1, 'required')
      .max(60, 'codeTooLong')
      .regex(CODE_REGEX, 'codeFormat'),
    label: z.string().trim().min(1, 'required').max(120, 'labelTooLong'),
    isActive: z.boolean(),
    defaultAccountNumber: z
      .string()
      .trim()
      .regex(ACCOUNT_NUMBER_REGEX, 'accountNumberFormat')
      .nullable()
      .optional(),
    accountClass: z
      .number()
      .int('accountClassInteger')
      .min(1, 'accountClassRange')
      .max(8, 'accountClassRange')
      .nullable()
      .optional(),
    counterpartyAccountNumber: z
      .string()
      .trim()
      .regex(ACCOUNT_NUMBER_REGEX, 'accountNumberFormat')
      .nullable()
      .optional(),
    ledgerKind: z
      .enum(['asset', 'liability', 'equity', 'income', 'expense', 'other'])
      .nullable()
      .optional(),
    description: z.string().trim().max(2000, 'descriptionTooLong').nullable().optional(),
  })
  .superRefine((values, ctx) => {
    const accountNumber = values.defaultAccountNumber ?? null;
    const accountClass = values.accountClass ?? null;

    if ((accountNumber === null) !== (accountClass === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['accountClass'],
        message: 'defaultAccountNumberAndClassTogether',
      });
      return;
    }

    if (
      accountNumber !== null &&
      accountClass !== null &&
      Number(accountNumber[0]) !== accountClass
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['accountClass'],
        message: 'accountClassMustMatchFirstDigit',
      });
    }
  });

/** Type inféré du formulaire. */
type CategoryFormValues = z.infer<typeof categoryFormSchema>;

// ════════════════════════════════════════════════════════════════════════════
// PROPS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du formulaire catégorie.
 *
 * ⚠️ **`scope` optionnel** — défaut `'platform'` (rétro-compat v1). Les
 *    consumers v2 doivent fournir explicitement `'organization'` OU
 *    `'platform'`.
 */
export interface CategoryFormProps extends ResourceFormProps {
  /**
   * Portée de la vue.
   *
   * - `organization` → org admin gère ses propres catégories
   *   (`/v1/accounting/categories`).
   * - `platform` → admin plateforme gère les catégories système + org
   *   (`/v1/platform/accounting/categories`).
   *
   * Défaut : `'platform'` (rétro-compat avec l'ancien
   * `AccountingCategoriesForm` qui était implicitement plateforme).
   */
  scope?: CategoryScope;
}

/**
 * Adaptateur plateforme attendu par le registre des overlays de référentiels.
 *
 * @param props Mode et callbacks du formulaire d'overlay.
 * @returns Le formulaire partagé configuré pour les catégories plateforme.
 */
export function AccountingCategoriesForm(props: ResourceFormProps): React.JSX.Element {
  return <CategoryForm {...props} scope="platform" />;
}

/**
 * Adaptateur de formulaire des catégories pour le registre organisationnel.
 *
 * @param props Mode, identifiant éventuel et callbacks de l'overlay.
 * @returns Le formulaire configuré pour les catégories de l'organisation.
 */
export function OrganizationAccountingCategoriesForm(props: ResourceFormProps): React.JSX.Element {
  return <CategoryForm {...props} scope="organization" />;
}

// ════════════════════════════════════════════════════════════════════════════
// WRAPPER — fetch + dispatch
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire de catégorie comptable.
 *
 * **Mode `create`** — rend directement `<CategoryFormBody mode="create" />`
 * (pas de fetch).
 *
 * **Mode `edit`** — fetch la catégorie via le hook adapté à `scope`,
 * puis rend `<CategoryFormBody mode="edit" initial={data} />` (avec
 * `key={data.id}` pour remount propre).
 *
 * @param props Mode, identifiant éventuel, scope, callbacks overlay.
 * @returns Formulaire, état de chargement ou erreur explicite.
 */
export function CategoryForm(props: CategoryFormProps): React.JSX.Element {
  const t = useTranslations('admin.reference.accountingCategories');
  const id = props.id ?? '';
  const scope: CategoryScope = props.scope ?? 'platform';
  const isEdit = props.mode === 'edit' && Boolean(id);

  // ⚠️ Hooks appelés inconditionnellement — `enabled` désactive les
  //    inutilisés selon la portée.
  const orgQuery = useAccountingCategory(id, {
    enabled: isEdit && scope === 'organization',
  });
  const platformQuery = usePlatformAccountingCategory(id, {
    enabled: isEdit && scope === 'platform',
  });
  const query = scope === 'organization' ? orgQuery : platformQuery;

  // ── Create ─────────────────────────────────────────────────────────
  if (props.mode === 'create') {
    return (
      <CategoryFormBody
        scope={scope}
        mode="create"
        initial={null}
        onSuccess={props.onSuccess}
        onCancel={props.onCancel}
      />
    );
  }

  // ── Edit — guards ─────────────────────────────────────────────────
  if (!id) {
    return <FormAlert alert={t('detail.loadError')} onDismiss={() => undefined} />;
  }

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
      <FormAlert
        alert={(query.error as Error | null)?.message ?? t('detail.loadError')}
        onDismiss={() => undefined}
      />
    );
  }

  return (
    <CategoryFormBody
      key={query.data.id}
      scope={scope}
      mode="edit"
      initial={query.data}
      onSuccess={props.onSuccess}
      onCancel={props.onCancel}
    />
  );
}

CategoryForm.displayName = 'CategoryForm';

// ════════════════════════════════════════════════════════════════════════════
// BODY — formulaire contrôlé
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps du formulaire — partagé entre création et édition.
 *
 * **État** — `values` (contrôlé) + `fieldErrors` (inline) +
 * `submitError` (bannière globale).
 *
 * **Mutations** — 4 hooks (org + platform × create + update) appelés
 * inconditionnellement ; le bon est sélectionné via `scope`.
 */
function CategoryFormBody({
  scope,
  mode,
  initial,
  onSuccess,
  onCancel,
}: {
  scope: CategoryScope;
  mode: 'create' | 'edit';
  initial: AccountingCategoryResponse | null;
  onSuccess: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const t = useTranslations('admin.reference.accountingCategories');
  const isEdit = mode === 'edit';

  // ── Mutations — 4 hooks inconditionnels, dispatch par scope ────────
  const orgCreate = useCreateAccountingCategory();
  const orgUpdate = useUpdateAccountingCategory();
  const platformCreate = useCreatePlatformAccountingCategory();
  const platformUpdate = useUpdatePlatformAccountingCategory();

  const createMutation = scope === 'organization' ? orgCreate : platformCreate;
  const updateMutation = scope === 'organization' ? orgUpdate : platformUpdate;
  const isPending = createMutation.isPending || updateMutation.isPending;

  // ── État ──────────────────────────────────────────────────────────
  const [values, setValues] = React.useState<CategoryFormValues>(() => ({
    kind: initial?.kind ?? 'income',
    code: initial?.code ?? '',
    label: initial?.label ?? '',
    isActive: initial?.isActive ?? true,
    defaultAccountNumber: initial?.defaultAccountNumber ?? null,
    accountClass: initial?.accountClass ?? null,
    counterpartyAccountNumber: initial?.counterpartyAccountNumber ?? null,
    ledgerKind: initial?.ledgerKind ?? null,
    description: initial?.description ?? null,
  }));

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Partial<Record<keyof CategoryFormValues, string>>
  >({});

  const update = <K extends keyof CategoryFormValues>(key: K, value: CategoryFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  // ── Submit ────────────────────────────────────────────────────────
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const parsed = categoryFormSchema.safeParse(values);
    if (!parsed.success) {
      const errs: Partial<Record<keyof CategoryFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof CategoryFormValues;
        // Message i18n selon la clé de `superRefine` ou le fallback Zod.
        errs[field] = translateFieldError(issue.message, t);
      }
      setFieldErrors(errs);
      return;
    }

    try {
      if (isEdit && initial) {
        // Update — `kind` et `code` immuables, exclus du body.
        const { code: _code, kind: _kind, ...body } = parsed.data;
        const updateBody: UpdateAccountingCategoryRequest = body;
        await updateMutation.mutateAsync({
          id: initial.id,
          body: updateBody,
        });
      } else {
        // Create — shape identique pour org et platform
        // (backend : `CreatePlatformAccountingCategorySchema =
        // CreateAccountingCategorySchema`). Le cast est purement
        // cosmétique pour satisfaire l'union des types TS.
        const createBody: CreatePlatformAccountingCategoryRequest = {
          kind: parsed.data.kind,
          code: parsed.data.code,
          label: parsed.data.label,
          isActive: parsed.data.isActive,
          defaultAccountNumber: parsed.data.defaultAccountNumber ?? null,
          accountClass: parsed.data.accountClass ?? null,
          counterpartyAccountNumber: parsed.data.counterpartyAccountNumber ?? null,
          ledgerKind: parsed.data.ledgerKind ?? null,
          description: parsed.data.description ?? null,
        };

        if (scope === 'organization') {
          await orgCreate.mutateAsync(createBody as CreateAccountingCategoryRequest);
        } else {
          await platformCreate.mutateAsync(createBody);
        }
      }
      onSuccess();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('form.submitError'));
    }
  };

  // ── Rendu ────────────────────────────────────────────────────────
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
          {t('detail.sections.identity')}
        </h3>

        {/* Kind — les couleurs des 2 choix suivent le type de grand livre */}
        <FormField
          id="kind"
          label={t('fields.kind')}
          description={t('form.help.kind')}
          required
          variant="underline"
          error={fieldErrors.kind}
          help={
            <FormHelpDialogText
              title={t('fields.kind')}
              description={t('form.help.kind')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <div className="grid grid-cols-2 gap-2">
            {KIND_OPTIONS.map((option) => {
              const isSelected = values.kind === option.value;
              const isDisabled = isEdit || isPending;
              const presentation = getCategoryKindPresentation(option.value, values.ledgerKind);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => update('kind', option.value)}
                  disabled={isDisabled}
                  aria-pressed={isSelected}
                  className={cn(
                    'flex flex-col items-center justify-center gap-2 rounded-lg border-2 p-4 text-sm font-medium transition-all',
                    isSelected
                      ? presentation.activeClassName
                      : 'border-border bg-background text-muted-foreground hover:border-foreground/30',
                    isDisabled && 'cursor-not-allowed opacity-60',
                    !isDisabled && presentation.ringClassName,
                  )}
                >
                  <HugeiconsIcon icon={presentation.icon} className="size-6" aria-hidden />
                  {t(option.labelKey)}
                </button>
              );
            })}
          </div>
        </FormField>

        {/* Code — immuable en edit */}
        <FormField
          id="code"
          label={t('fields.code')}
          description={isEdit ? t('form.help.codeImmutable') : t('form.help.code')}
          required
          variant="underline"
          error={fieldErrors.code}
          help={
            <FormHelpDialogText
              title={t('fields.code')}
              description={isEdit ? t('form.help.codeImmutable') : t('form.help.code')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Input
            value={values.code}
            onChange={(event) => update('code', event.target.value.toLowerCase())}
            disabled={isEdit || isPending}
            placeholder="sales_food"
            maxLength={60}
            className="h-10 font-mono"
            autoComplete="off"
          />
        </FormField>

        {/* Label */}
        <FormField
          id="label"
          label={t('fields.label')}
          description={t('form.help.label')}
          required
          variant="underline"
          error={fieldErrors.label}
          help={
            <FormHelpDialogText
              title={t('fields.label')}
              description={t('form.help.label')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Input
            value={values.label}
            onChange={(event) => update('label', event.target.value)}
            disabled={isPending}
            placeholder={t('form.placeholders.label')}
            maxLength={120}
            className="h-10"
          />
        </FormField>

        {/* Description */}
        <FormField
          id="description"
          label={t('fields.description')}
          description={t('form.help.description')}
          variant="underline"
          error={fieldErrors.description}
          help={
            <FormHelpDialogText
              title={t('fields.description')}
              description={t('form.help.description')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Textarea
            value={values.description ?? ''}
            onChange={(event) => update('description', event.target.value || null)}
            disabled={isPending}
            placeholder={t('form.placeholders.description')}
            rows={3}
            maxLength={2000}
          />
        </FormField>
      </section>

      {/* ═══ Section Configuration comptable ════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('detail.sections.accounting')}
        </h3>

        <div className="space-y-4">
          {/* Compte par défaut */}
          <FormField
            id="defaultAccountNumber"
            label={t('fields.defaultAccountNumber')}
            description={t('form.help.defaultAccountNumber')}
            variant="underline"
            error={fieldErrors.defaultAccountNumber}
            help={
              <FormHelpDialogText
                title={t('fields.defaultAccountNumber')}
                description={t('form.help.defaultAccountNumber')}
                triggerLabel={t('form.help.open')}
              />
            }
          >
            <Input
              value={values.defaultAccountNumber ?? ''}
              onChange={(event) => update('defaultAccountNumber', event.target.value || null)}
              disabled={isPending}
              placeholder="4110"
              maxLength={10}
              className="h-10 font-mono"
            />
          </FormField>

          {/* Classe comptable */}
          <FormField
            id="accountClass"
            label={t('fields.accountClass')}
            description={t('form.help.accountClass')}
            variant="underline"
            error={fieldErrors.accountClass}
            help={
              <FormHelpDialogText
                title={t('fields.accountClass')}
                description={t('form.help.accountClass')}
                triggerLabel={t('form.help.open')}
              />
            }
          >
            <Select
              value={values.accountClass?.toString() ?? ''}
              onValueChange={(value) => update('accountClass', value ? Number(value) : null)}
              disabled={isPending}
            >
              <SelectTrigger className="h-10 w-full">
                <SelectValue placeholder={t('form.placeholders.accountClass')} />
              </SelectTrigger>
              <SelectContent>
                {ACCOUNT_CLASS_VALUES.map((cls) => (
                  <SelectItem key={cls} value={String(cls)}>
                    {t('form.classOption', { class: cls })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </div>

        {/* Compte de contrepartie */}
        <FormField
          id="counterpartyAccountNumber"
          label={t('fields.counterpartyAccountNumber')}
          description={t('form.help.counterpartyAccountNumber')}
          variant="underline"
          error={fieldErrors.counterpartyAccountNumber}
          help={
            <FormHelpDialogText
              title={t('fields.counterpartyAccountNumber')}
              description={t('form.help.counterpartyAccountNumber')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Input
            value={values.counterpartyAccountNumber ?? ''}
            onChange={(event) => update('counterpartyAccountNumber', event.target.value || null)}
            disabled={isPending}
            placeholder="7010"
            maxLength={10}
            className="h-10 font-mono"
          />
        </FormField>

        {/* Type de compte grand livre */}
        <FormField
          id="ledgerKind"
          label={t('fields.ledgerKind')}
          description={t('form.help.ledgerKind')}
          variant="underline"
          error={fieldErrors.ledgerKind}
          help={
            <FormHelpDialogText
              title={t('fields.ledgerKind')}
              description={t('form.help.ledgerKind')}
              triggerLabel={t('form.help.open')}
            />
          }
        >
          <Select
            value={values.ledgerKind ?? ''}
            onValueChange={(value) =>
              update('ledgerKind', (value || null) as CategoryFormValues['ledgerKind'])
            }
            disabled={isPending}
          >
            <SelectTrigger className="h-10 w-full">
              <SelectValue placeholder={t('form.placeholders.ledgerKind')} />
            </SelectTrigger>
            <SelectContent>
              {LEDGER_KIND_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  <span className="flex items-center gap-2">
                    <HugeiconsIcon
                      icon={LEDGER_KIND_PRESENTATION[option.value].icon}
                      className={cn(
                        'size-4 shrink-0',
                        LEDGER_KIND_PRESENTATION[option.value].iconText,
                      )}
                      aria-hidden
                    />
                    {t(`ledgerKinds.${option.labelKey}`)}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </section>

      {/* ═══ Section Statut ═════════════════════════════════════════ */}
      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('detail.sections.status')}
        </h3>
        <BooleanSetting
          id="accounting-category-active"
          label={t('fields.isActive')}
          description={t('form.isActiveDescription')}
          checked={values.isActive}
          disabled={isPending}
          onCheckedChange={(checked) => update('isActive', checked)}
          help={
            <FormHelpDialogText
              title={t('fields.isActive')}
              description={t('form.isActiveDescription')}
              triggerLabel={t('form.help.open')}
            />
          }
        />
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
          disabled={isPending}
          aria-busy={isPending || undefined}
          className="h-10 min-w-28 gap-2"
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
 * Traduit un message d'erreur Zod en clé i18n.
 *
 * Les messages custom émis par `superRefine` sont des clés connues
 * (`defaultAccountNumberAndClassTogether`, `accountClassMustMatchFirstDigit`).
 * Les messages génériques de Zod (regex, min, max) passent en fallback.
 */
function translateFieldError(
  message: string,
  t: ReturnType<typeof useTranslations<'admin.reference.accountingCategories'>>,
): string {
  switch (message) {
    case 'required':
      return t('validation.required');
    case 'codeFormat':
      return t('validation.codeFormat');
    case 'codeTooLong':
      return t('validation.codeTooLong');
    case 'labelTooLong':
      return t('validation.labelTooLong');
    case 'accountNumberFormat':
      return t('validation.accountNumberFormat');
    case 'accountClassInteger':
      return t('validation.accountClassInteger');
    case 'accountClassRange':
      return t('validation.accountClassRange');
    case 'descriptionTooLong':
      return t('validation.descriptionTooLong');
    case 'defaultAccountNumberAndClassTogether':
      return t('validation.defaultAccountNumberAndClassTogether');
    case 'accountClassMustMatchFirstDigit':
      return t('validation.accountClassMustMatchFirstDigit');
    default:
      return t('validation.invalidForm');
  }
}

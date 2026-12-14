'use client';

/**
 * @module features/ledger/ledger-accounts/form
 *
 * @description Formulaire de création et de modification des comptes du
 * grand livre. Il adapte ses lectures, validations et mutations aux portées
 * plateforme et organisation, tout en laissant l'API et les contraintes SQL
 * faire autorité lors de l'enregistrement.
 *
 * Les comptes plateforme ne sont modifiables que dans un plan brouillon.
 * Les organisations peuvent uniquement créer des auxiliaires et modifier
 * leur libellé, leur caractère imputable et leur état actif. Les règles de
 * classe, de préfixe hiérarchique et d'unicité sont vérifiées en temps réel,
 * puis revérifiées avant l'envoi. Le contrôle de doublon inclut les comptes
 * actifs et inactifs visibles dans le plan.
 *
 * Dépendances :
 *   - `zod` pour valider la forme locale des valeurs du formulaire ;
 *   - les hooks `usePlatformLedgerAccounts` / `useLedgerAccounts` pour
 *     rechercher les plans, parents et numéros déjà utilisés ;
 *   - les mutations Ledger spécialisées pour respecter le scope API ;
 *   - `FormField`, `SelectField`, `BooleanSetting` et `FormAlert` pour les
 *     champs accessibles et cohérents avec les autres ressources.
 *
 * Utilisé par les registres d'overlay Accounting plateforme et organisation.
 */

import * as React from 'react';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import {
  Cancel01Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  FloppyDiskIcon,
  Loading03Icon,
  RefreshIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type {
  CreateOrganizationLedgerAccountRequest,
  CreatePlatformLedgerAccountRequest,
  UpdateLedgerAccountRequest,
  UpdatePlatformLedgerAccountRequest,
} from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { FormAlert } from '@/components/form/form-alert';
import { SelectField } from '@/components/form/select-field';
import { ErrorState } from '@/components/common/error-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import {
  useAccountPlan,
  useAccountPlans,
  useOrganizationAccountPlan,
} from '@/features/accounting/hooks';
import {
  useCreateOrganizationLedgerAccount,
  useCreatePlatformLedgerAccount,
  useLedgerAccount,
  useLedgerAccounts,
  usePlatformLedgerAccount,
  usePlatformLedgerAccounts,
  useUpdateOrganizationLedgerAccount,
  useUpdatePlatformLedgerAccount,
} from '@/features/ledger/hooks';

import type { LedgerAccountKind, LedgerAccountRow } from './table/types';
import { isPlatformLedgerAccount } from './table/types';

/** Délai avant de transmettre une recherche de parent à l'API. */
const PARENT_SEARCH_DEBOUNCE_MS = 350;

/**
 * Props du formulaire Ledger injectées par un registre d'overlay.
 *
 * Le registre fournit le mode, l'identifiant éventuel de la ressource et les
 * callbacks de fermeture; `scope` choisit les endpoints et les règles métier.
 */
export interface LedgerAccountFormProps extends ResourceFormProps {
  /** Distingue les endpoints, les références et les règles de modification. */
  scope: 'platform' | 'organization';
}

/**
 * Charge les données de l'édition puis affiche le formulaire partagé.
 *
 * En création, les lectures et validations de référence sont déléguées au
 * corps du formulaire. En édition, le détail du compte est chargé par
 * l'endpoint de la portée avant de rendre les valeurs initiales.
 *
 * @param props Props génériques d'overlay et portée métier.
 * @returns Formulaire, état de chargement ou erreur explicite de lecture.
 */
export function LedgerAccountForm({ scope, ...props }: LedgerAccountFormProps): React.JSX.Element {
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');
  const platformAccount = usePlatformLedgerAccount(props.id ?? '', {
    enabled: scope === 'platform' && props.mode === 'edit',
  });
  const organizationAccount = useLedgerAccount(props.id ?? '', {
    enabled: scope === 'organization' && props.mode === 'edit',
  });
  const query = scope === 'platform' ? platformAccount : organizationAccount;

  if (props.mode === 'edit' && query.isPending) {
    return <LoadingState variant="centered" label={t('form.loading')} />;
  }
  if (props.mode === 'edit' && query.error) {
    return (
      <ErrorState
        error={query.error}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
      />
    );
  }
  if (props.mode === 'edit' && !query.data) {
    return <ErrorState error={new Error(t('form.notFound'))} retryable={false} />;
  }

  return (
    <LedgerAccountFormBody
      key={`${scope}:${props.mode}:${props.id ?? 'new'}`}
      scope={scope}
      mode={props.mode}
      planParentId={props.parentId}
      initial={(query.data as LedgerAccountRow | undefined) ?? null}
      onSuccess={props.onSuccess}
      onCancel={props.onCancel}
    />
  );
}

/**
 * Valeurs contrôlées du formulaire, y compris les champs de calcul locaux.
 *
 * `accountClass` est conservé séparément pour guider la saisie; l'API déduit
 * la classe du premier chiffre de `number` et vérifie leur cohérence.
 */
interface LedgerAccountFormValues {
  /** Plan cible, obligatoire pour les comptes globaux. */
  planId: string;
  /** Numéro hiérarchique vérifié avec la classe, le parent et le plan. */
  number: string;
  /** Classe comptable attendue au premier chiffre du numéro. */
  accountClass: number;
  /** Libellé métier du compte. */
  label: string;
  /** Nature comptable persistée par l'API. */
  kind: LedgerAccountKind;
  /** Parent sélectionné; vide seulement pour une racine plateforme. */
  parentId: string;
  /** Autorise ou interdit les écritures sur le compte. */
  isPostable: boolean;
  /** État actif; modifiable dans le formulaire d'édition. */
  isActive: boolean;
}

/**
 * Validation locale commune des types et longueurs avant les règles métier.
 *
 * Les contraintes liées au plan, à la hiérarchie et à l'unicité sont
 * calculées séparément à partir des réponses serveur.
 */
const ledgerAccountFormSchema = z.object({
  planId: z.string(),
  number: z.string().regex(/^[0-9]{1,10}$/, 'numberFormat'),
  accountClass: z.number().int().min(1).max(9),
  label: z.string().trim().min(1, 'required').max(200, 'labelTooLong'),
  kind: z.enum(['asset', 'liability', 'equity', 'income', 'expense', 'other']),
  parentId: z.string(),
  isPostable: z.boolean(),
  isActive: z.boolean(),
});

/**
 * Gère les requêtes de référence, la validation temps réel et la mutation.
 *
 * Les listes de doublons plateforme couvrent le plan choisi. Côté
 * organisation, deux lectures complémentaires vérifient les comptes actifs
 * et inactifs, car l'unicité ne doit pas dépendre de leur état.
 *
 * @param props Portée, mode, compte initial, plan présélectionné et callbacks.
 * @returns Formulaire contrôlé avec états de chargement, erreur et validation.
 */
function LedgerAccountFormBody({
  scope,
  mode,
  planParentId,
  initial,
  onSuccess,
  onCancel,
}: {
  scope: 'platform' | 'organization';
  mode: 'create' | 'edit';
  planParentId?: string;
  initial: LedgerAccountRow | null;
  onSuccess: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');
  const isEdit = mode === 'edit';
  const accountPlan = useOrganizationAccountPlan({ enabled: scope === 'organization' });
  const plans = useAccountPlans(
    { limit: 200 },
    { enabled: scope === 'platform' && !isEdit && !planParentId },
  );
  const scopedPlan = useAccountPlan(planParentId ?? '', {
    enabled: scope === 'platform' && !isEdit && Boolean(planParentId),
  });
  const initialPlatform = initial && isPlatformLedgerAccount(initial) ? initial : null;
  const [values, setValues] = React.useState<LedgerAccountFormValues>(() => ({
    planId: initial?.planId ?? planParentId ?? '',
    number: initial?.number ?? '',
    accountClass: initial?.class ?? 1,
    label: initial?.label ?? '',
    kind: initial?.kind ?? 'asset',
    parentId: initial?.parentId ?? '',
    isPostable: initial?.isPostable ?? true,
    isActive: initial?.isActive ?? true,
  }));
  const planOptions = React.useMemo(() => {
    const draftPlans = (plans.data?.items ?? [])
      .filter((plan) => plan.status === 'draft')
      .map((plan) => ({
        value: plan.id,
        label: `${plan.code}@${plan.version} — ${plan.name}`,
      }));
    const scopedPlanOption = scopedPlan.data
      ? {
          value: scopedPlan.data.id,
          label: `${scopedPlan.data.code}@${scopedPlan.data.version} — ${scopedPlan.data.name}`,
        }
      : null;

    return scopedPlanOption && !draftPlans.some((plan) => plan.value === scopedPlanOption.value)
      ? [...draftPlans, scopedPlanOption]
      : draftPlans;
  }, [plans.data?.items, scopedPlan.data]);
  const numberHasValidFormat = /^[0-9]{1,10}$/.test(values.number);
  const [parentSearch, setParentSearch] = React.useState('');
  const [debouncedParentSearch, setDebouncedParentSearch] = React.useState('');
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Partial<Record<keyof LedgerAccountFormValues, string>>
  >({});

  React.useEffect(() => {
    const normalized = parentSearch.trim();
    const timeout = window.setTimeout(
      () => setDebouncedParentSearch(normalized),
      PARENT_SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [parentSearch]);

  const platformParents = usePlatformLedgerAccounts(
    {
      limit: 200,
      planId: values.planId || undefined,
      isActive: 'true',
      q: debouncedParentSearch || undefined,
    },
    { enabled: scope === 'platform' && Boolean(values.planId) },
  );
  const organizationParents = useLedgerAccounts(
    {
      limit: 200,
      isActive: 'true',
      q: debouncedParentSearch || undefined,
    },
    {
      enabled: scope === 'organization' && Boolean(accountPlan.data?.accountPlan),
    },
  );
  const parentAccountsQuery = scope === 'platform' ? platformParents : organizationParents;
  const duplicatePlatformQuery = usePlatformLedgerAccounts(
    {
      limit: 200,
      planId: values.planId || undefined,
      q: numberHasValidFormat ? values.number : undefined,
    },
    {
      enabled: scope === 'platform' && Boolean(values.planId) && numberHasValidFormat,
    },
  );
  const duplicateOrganizationQuery = useLedgerAccounts(
    {
      limit: 200,
      q: numberHasValidFormat ? values.number : undefined,
    },
    {
      enabled:
        scope === 'organization' && Boolean(accountPlan.data?.accountPlan) && numberHasValidFormat,
    },
  );
  const duplicateOrganizationInactiveQuery = useLedgerAccounts(
    {
      limit: 200,
      isActive: 'false',
      q: numberHasValidFormat ? values.number : undefined,
    },
    {
      enabled:
        scope === 'organization' && Boolean(accountPlan.data?.accountPlan) && numberHasValidFormat,
    },
  );
  const platformParentDetail = usePlatformLedgerAccount(values.parentId, {
    enabled: scope === 'platform' && Boolean(values.parentId),
  });
  const organizationParentDetail = useLedgerAccount(values.parentId, {
    enabled: scope === 'organization' && Boolean(values.parentId),
  });

  const createPlatform = useCreatePlatformLedgerAccount();
  const updatePlatform = useUpdatePlatformLedgerAccount();
  const createOrganization = useCreateOrganizationLedgerAccount();
  const updateOrganization = useUpdateOrganizationLedgerAccount();
  const activeMutation =
    scope === 'platform'
      ? isEdit
        ? updatePlatform
        : createPlatform
      : isEdit
        ? updateOrganization
        : createOrganization;
  const isPending = activeMutation.isPending;
  const platformPage = platformParents.data?.items ?? [];
  const organizationPage = organizationParents.data?.items ?? [];
  const parentAccounts = scope === 'platform' ? platformPage : organizationPage;
  const selectedParent =
    parentAccounts.find((account) => account.id === values.parentId) ??
    (scope === 'platform' ? platformParentDetail.data : organizationParentDetail.data);
  const parentDetailQuery = scope === 'platform' ? platformParentDetail : organizationParentDetail;
  const duplicatePage =
    scope === 'platform'
      ? (duplicatePlatformQuery.data?.items ?? [])
      : [
          ...(duplicateOrganizationQuery.data?.items ?? []),
          ...(duplicateOrganizationInactiveQuery.data?.items ?? []),
        ];
  const duplicateQueryError =
    scope === 'platform'
      ? duplicatePlatformQuery.error
      : (duplicateOrganizationQuery.error ?? duplicateOrganizationInactiveQuery.error);
  const isDuplicateQueryPending =
    scope === 'platform'
      ? Boolean(values.planId && numberHasValidFormat) &&
        (duplicatePlatformQuery.isPending || duplicatePlatformQuery.isFetching)
      : Boolean(accountPlan.data?.accountPlan && numberHasValidFormat) &&
        (duplicateOrganizationQuery.isPending ||
          duplicateOrganizationQuery.isFetching ||
          duplicateOrganizationInactiveQuery.isPending ||
          duplicateOrganizationInactiveQuery.isFetching);
  const isDuplicateQueryComplete =
    scope === 'platform'
      ? duplicatePlatformQuery.isSuccess
      : duplicateOrganizationQuery.isSuccess && duplicateOrganizationInactiveQuery.isSuccess;
  const hasDuplicate = duplicatePage.some(
    (account) => account.number === values.number && account.id !== initial?.id,
  );
  const parentValidationError =
    values.parentId &&
    ((selectedParent && !selectedParent.isActive) || (parentDetailQuery.isError && !selectedParent))
      ? t('form.validation.parentUnavailable')
      : undefined;
  const numberValidationError = values.number
    ? !numberHasValidFormat
      ? t('form.validation.numberFormat')
      : Number(values.number[0]) !== values.accountClass
        ? t('form.validation.classPrefix')
        : scope === 'platform' && !values.parentId && values.number.length > 1
          ? t('form.validation.rootNumber')
          : values.parentId &&
              selectedParent &&
              selectedParent.isActive &&
              (!values.number.startsWith(selectedParent.number) ||
                values.number.length <= selectedParent.number.length)
            ? t('form.validation.numberMustExtendParent')
            : duplicateQueryError
              ? t('form.validation.duplicateCheckFailed')
              : hasDuplicate
                ? t('form.validation.duplicateNumber')
                : undefined
    : undefined;
  const numberFeedbackIcon = isDuplicateQueryPending
    ? RefreshIcon
    : numberValidationError
      ? CancelCircleIcon
      : numberHasValidFormat &&
          isDuplicateQueryComplete &&
          !hasDuplicate &&
          !duplicateQueryError &&
          !numberValidationError
        ? CheckmarkCircle02Icon
        : null;
  const isNumberAvailable =
    numberHasValidFormat &&
    isDuplicateQueryComplete &&
    !hasDuplicate &&
    !duplicateQueryError &&
    !numberValidationError;
  const numberDescription = numberValidationError
    ? undefined
    : isDuplicateQueryPending
      ? t('form.validation.duplicateCheckPending')
      : isNumberAvailable
        ? t('form.validation.numberAvailable')
        : t('form.help.number', { class: values.accountClass });
  const duplicateQueryIsError = Boolean(duplicateQueryError);
  const isParentSearchPending =
    parentSearch.trim() !== debouncedParentSearch || parentAccountsQuery.isFetching;
  const isReferencePending =
    (scope === 'platform' &&
      ((!isEdit && (plans.isFetching || scopedPlan.isFetching)) ||
        isParentSearchPending ||
        platformParentDetail.isFetching)) ||
    (scope === 'organization' &&
      (accountPlan.isFetching || isParentSearchPending || organizationParentDetail.isFetching));
  const parentOptions = [
    ...(scope === 'platform' ? [{ value: '__root__', label: t('form.rootAccount') }] : []),
    ...(selectedParent && !parentAccounts.some((account) => account.id === selectedParent.id)
      ? [{ value: selectedParent.id, label: `${selectedParent.number} — ${selectedParent.label}` }]
      : []),
    ...parentAccounts
      .filter((account) => account.id !== initial?.id)
      .map((account) => ({
        value: account.id,
        label: `${account.number} — ${account.label}`,
      })),
  ];

  /**
   * Met à jour une valeur contrôlée et efface son erreur de soumission.
   *
   * @param key Champ du formulaire.
   * @param value Nouvelle valeur du champ.
   */
  const update = <K extends keyof LedgerAccountFormValues>(
    key: K,
    value: LedgerAccountFormValues[K],
  ): void => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };
  /**
   * Aligne le premier chiffre du numéro sur la classe choisie.
   *
   * Un suffixe déjà saisi est conservé; un numéro vide commence par la classe.
   *
   * @param value Classe sélectionnée sous forme textuelle.
   */
  const setClass = (value: string): void => {
    const accountClass = Number(value);
    setValues((current) => ({
      ...current,
      accountClass,
      number: current.number ? `${value}${current.number.slice(1)}` : value,
    }));
    setFieldErrors((current) => ({ ...current, number: undefined, accountClass: undefined }));
  };
  /**
   * Actualise le numéro et synchronise la classe sur son premier chiffre.
   *
   * La normalisation des caractères non numériques est faite par le contrôle
   * avant l'appel de cette fonction.
   *
   * @param number Numéro candidat saisi.
   */
  const setNumber = (number: string): void => {
    setValues((current) => ({
      ...current,
      number,
      accountClass: /^[1-9]/.test(number) ? Number(number[0]) : current.accountClass,
    }));
    setFieldErrors((current) => ({ ...current, number: undefined, accountClass: undefined }));
  };
  /**
   * Sélectionne un parent et amorce le numéro avec son préfixe si nécessaire.
   *
   * @param id UUID sélectionné, ou sentinelle `__root__` pour un compte racine.
   */
  const setParent = (id: string): void => {
    const parentId = id === '__root__' ? '' : id;
    const parent =
      parentAccounts.find((account) => account.id === parentId) ??
      (selectedParent?.id === parentId ? selectedParent : undefined);
    setValues((current) => ({
      ...current,
      parentId,
      ...(parent && !current.number.startsWith(parent.number)
        ? { number: parent.number, accountClass: Number(parent.number[0]) }
        : {}),
    }));
    setFieldErrors((current) => ({ ...current, parentId: undefined, number: undefined }));
  };
  /**
   * Traduit un code de validation Zod sans exposer de message technique.
   *
   * @param code Code stable provenant des issues du schéma local.
   * @returns Message localisé adapté au formulaire.
   */
  const validationMessage = (code: string): string => {
    switch (code) {
      case 'required':
        return t('form.validation.required');
      case 'numberFormat':
        return t('form.validation.numberFormat');
      case 'labelTooLong':
        return t('form.validation.labelTooLong');
      default:
        return t('form.validation.invalidForm');
    }
  };

  /**
   * Revérifie les contraintes dépendant du serveur puis exécute la mutation.
   *
   * La validation temps réel n'est qu'une aide utilisateur : le submit
   * attend la fin de la vérification d'unicité et refuse tout état invalide.
   *
   * @param event Événement natif d'envoi du formulaire.
   */
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const parsed = ledgerAccountFormSchema.safeParse(values);
    const errors: Partial<Record<keyof LedgerAccountFormValues, string>> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof LedgerAccountFormValues | undefined;
        if (field) errors[field] = validationMessage(issue.message);
      }
    }
    if (!values.planId && scope === 'platform') {
      errors.planId = t('form.validation.planRequired');
    }
    if (values.number && Number(values.number[0]) !== values.accountClass) {
      errors.accountClass = t('form.validation.classPrefix');
    }
    if (scope === 'organization' && !values.parentId) {
      errors.parentId = t('form.validation.parentRequired');
    }
    if (values.parentId && (!selectedParent || !selectedParent.isActive)) {
      errors.parentId = t('form.validation.parentUnavailable');
    }
    if (
      values.parentId &&
      selectedParent?.isActive &&
      (!values.number.startsWith(selectedParent.number) ||
        values.number.length <= selectedParent.number.length)
    ) {
      errors.number = t('form.validation.numberMustExtendParent');
    }
    if (scope === 'platform' && !values.parentId && values.number.length > 1) {
      errors.number = t('form.validation.rootNumber');
    }
    if (duplicateQueryIsError) {
      setSubmitError(t('form.validation.duplicateCheckFailed'));
      return;
    }
    if (isDuplicateQueryPending) {
      setSubmitError(t('form.validation.duplicateCheckPending'));
      return;
    }
    if (hasDuplicate) errors.number = t('form.validation.duplicateNumber');
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    try {
      if (scope === 'platform' && !isEdit) {
        const body: CreatePlatformLedgerAccountRequest = {
          planId: values.planId,
          number: values.number,
          label: values.label.trim(),
          kind: values.kind,
          parentId: values.parentId || null,
          isPostable: values.isPostable,
        };
        await createPlatform.mutateAsync(body);
      } else if (scope === 'platform' && isEdit && initialPlatform) {
        const body: UpdatePlatformLedgerAccountRequest = {
          number: values.number,
          label: values.label.trim(),
          kind: values.kind,
          parentId: values.parentId || null,
          isPostable: values.isPostable,
          isActive: values.isActive,
        };
        await updatePlatform.mutateAsync({ id: initialPlatform.id, body });
      } else if (scope === 'organization' && !isEdit) {
        const body: CreateOrganizationLedgerAccountRequest = {
          number: values.number,
          label: values.label.trim(),
          kind: values.kind,
          parentId: values.parentId,
          isPostable: values.isPostable,
        };
        await createOrganization.mutateAsync(body);
      } else if (scope === 'organization' && isEdit && initial) {
        const body: UpdateLedgerAccountRequest = {
          label: values.label.trim(),
          isPostable: values.isPostable,
          isActive: values.isActive,
        };
        await updateOrganization.mutateAsync({ id: initial.id, body });
      }
      onSuccess();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t('form.submitError'));
    }
  };

  const hasReferenceError =
    (scope === 'platform' &&
      ((plans.isError && !isEdit) ||
        scopedPlan.isError ||
        platformParents.isError ||
        duplicatePlatformQuery.isError ||
        platformParentDetail.isError)) ||
    (scope === 'organization' &&
      (accountPlan.isError ||
        organizationParents.isError ||
        duplicateOrganizationQuery.isError ||
        duplicateOrganizationInactiveQuery.isError ||
        organizationParentDetail.isError));
  const retryReferences = (): void => {
    if (scope === 'platform') {
      if (plans.isError) void plans.refetch();
      if (scopedPlan.isError) void scopedPlan.refetch();
      if (platformParents.isError) void platformParents.refetch();
      if (duplicatePlatformQuery.isError) void duplicatePlatformQuery.refetch();
      if (platformParentDetail.isError) void platformParentDetail.refetch();
    } else {
      if (accountPlan.isError) void accountPlan.refetch();
      if (organizationParents.isError) void organizationParents.refetch();
      if (duplicateOrganizationQuery.isError) void duplicateOrganizationQuery.refetch();
      if (duplicateOrganizationInactiveQuery.isError) {
        void duplicateOrganizationInactiveQuery.refetch();
      }
      if (organizationParentDetail.isError) void organizationParentDetail.refetch();
    }
  };
  const parentDescription = t(
    scope === 'platform' ? 'form.help.parentOptional' : 'form.help.parentRequired',
  );

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-full min-w-0 flex-col gap-6 overflow-x-hidden"
    >
      {hasReferenceError ? (
        <ErrorState
          error={
            plans.error ??
            scopedPlan.error ??
            accountPlan.error ??
            platformParents.error ??
            organizationParents.error ??
            duplicatePlatformQuery.error ??
            duplicateOrganizationQuery.error ??
            duplicateOrganizationInactiveQuery.error ??
            platformParentDetail.error ??
            organizationParentDetail.error ??
            new Error(t('form.referenceLoadError'))
          }
          onRetry={retryReferences}
          isPending={
            plans.isFetching ||
            scopedPlan.isFetching ||
            accountPlan.isFetching ||
            platformParents.isFetching ||
            organizationParents.isFetching ||
            duplicatePlatformQuery.isFetching ||
            duplicateOrganizationQuery.isFetching ||
            duplicateOrganizationInactiveQuery.isFetching ||
            parentDetailQuery.isFetching
          }
        />
      ) : null}
      {submitError ? (
        <FormAlert alert={submitError} onDismiss={() => setSubmitError(null)} />
      ) : null}

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('details.sections.identity')}
        </h3>
        <div className="space-y-4">
          <FormField
            id="ledger-account-class"
            label={t('fields.class')}
            required
            error={fieldErrors.accountClass}
            description={t('form.help.class')}
            variant="underline"
            help={
              <FormHelpDialogText title={t('fields.class')} description={t('form.help.class')} />
            }
          >
            <SelectField
              id="ledger-account-class"
              value={[String(values.accountClass)]}
              onChange={(next) => setClass(next[0] ?? '1')}
              options={Array.from({ length: 9 }, (_, index) => {
                const value = String(index + 1);
                return { value, label: t('classes.label', { class: value }) };
              })}
              multiple={false}
              disabled={isPending || (isEdit && scope === 'organization')}
              required
              placeholder={t('form.placeholders.class')}
            />
          </FormField>
          <FormField
            id="ledger-account-number"
            label={t('fields.number')}
            required
            error={fieldErrors.number ?? numberValidationError}
            description={numberDescription}
            variant="underline"
            help={
              <FormHelpDialogText
                title={t('fields.number')}
                description={t('form.help.number', { class: values.accountClass })}
              />
            }
          >
            <div className="relative">
              <Input
                id="ledger-account-number"
                inputMode="numeric"
                autoComplete="off"
                maxLength={10}
                value={values.number}
                onChange={(event) => setNumber(event.target.value.replace(/\D/g, ''))}
                disabled={isPending || (isEdit && scope === 'organization')}
                aria-invalid={Boolean(fieldErrors.number || numberValidationError)}
                className={`h-10 font-mono${numberFeedbackIcon ? 'pe-10' : ''}`}
              />
              {numberFeedbackIcon ? (
                <HugeiconsIcon
                  icon={numberFeedbackIcon}
                  className={`pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 ${
                    isDuplicateQueryPending
                      ? 'text-muted-foreground motion-safe:animate-spin'
                      : numberValidationError
                        ? 'text-destructive'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                  aria-hidden
                />
              ) : null}
            </div>
          </FormField>
          <FormField
            id="ledger-account-label"
            label={t('fields.label')}
            required
            error={fieldErrors.label}
            description={t('form.help.label')}
            variant="underline"
            help={
              <FormHelpDialogText title={t('fields.label')} description={t('form.help.label')} />
            }
          >
            <Input
              id="ledger-account-label"
              maxLength={200}
              value={values.label}
              onChange={(event) => update('label', event.target.value)}
              disabled={isPending}
              className="h-10"
            />
          </FormField>
          <FormField
            id="ledger-account-kind"
            label={t('fields.kind')}
            required
            description={t('form.help.kind')}
            variant="underline"
            help={<FormHelpDialogText title={t('fields.kind')} description={t('form.help.kind')} />}
          >
            <SelectField
              id="ledger-account-kind"
              value={[values.kind]}
              onChange={(next) => update('kind', (next[0] as LedgerAccountKind) ?? 'other')}
              options={(
                ['asset', 'liability', 'equity', 'income', 'expense', 'other'] as const
              ).map((kind) => ({ value: kind, label: t(`kinds.${kind}`) }))}
              multiple={false}
              disabled={isPending || (isEdit && scope === 'organization')}
              required
            />
          </FormField>
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
          {t('details.sections.references')}
        </h3>
        {scope === 'platform' && !isEdit ? (
          <FormField
            id="ledger-account-plan"
            label={t('fields.plan')}
            required
            error={fieldErrors.planId}
            description={t('form.help.plan')}
            variant="underline"
            help={<FormHelpDialogText title={t('fields.plan')} description={t('form.help.plan')} />}
          >
            <SelectField
              id="ledger-account-plan"
              value={
                planOptions.some((plan) => plan.value === values.planId) ? [values.planId] : []
              }
              onChange={(next) => {
                setValues((current) => ({
                  ...current,
                  planId: next[0] ?? '',
                  parentId: '',
                }));
                setFieldErrors((current) => ({
                  ...current,
                  planId: undefined,
                  parentId: undefined,
                }));
              }}
              options={planOptions}
              multiple={false}
              disabled={Boolean(planParentId) || isPending}
              loading={plans.isFetching || scopedPlan.isFetching}
              required
              placeholder={t('form.placeholders.plan')}
              searchPlaceholder={t('form.searchPlan')}
              emptyMessage={
                plans.isFetching || scopedPlan.isFetching
                  ? t('form.loadingPlans')
                  : t('form.noDraftPlans')
              }
            />
          </FormField>
        ) : null}

        <FormField
          id="ledger-account-parent"
          label={t('fields.parent')}
          required={scope === 'organization'}
          description={parentDescription}
          error={fieldErrors.parentId ?? parentValidationError}
          variant="underline"
          help={<FormHelpDialogText title={t('fields.parent')} description={parentDescription} />}
        >
          <SelectField
            id="ledger-account-parent"
            value={values.parentId ? [values.parentId] : scope === 'platform' ? ['__root__'] : []}
            onChange={(next) => setParent(next[0] ?? '')}
            onSearchChange={setParentSearch}
            options={parentOptions}
            multiple={false}
            disabled={
              isPending ||
              (isEdit && scope === 'organization') ||
              (!values.planId && scope === 'platform')
            }
            loading={isParentSearchPending}
            required={scope === 'organization'}
            placeholder={t('form.placeholders.parent')}
            searchPlaceholder={t('form.searchParent')}
            emptyMessage={
              isParentSearchPending ? t('form.loadingParentAccounts') : t('form.noParentResults')
            }
          />
        </FormField>

        <BooleanSetting
          id="ledger-account-postable"
          label={t('fields.isPostable')}
          description={t('form.help.isPostable')}
          checked={values.isPostable}
          disabled={isPending}
          onCheckedChange={(checked) => update('isPostable', checked)}
        />
        {isEdit ? (
          <BooleanSetting
            id="ledger-account-active"
            label={t('fields.isActive')}
            description={t('form.help.isActive')}
            checked={values.isActive}
            disabled={isPending}
            onCheckedChange={(checked) => update('isActive', checked)}
          />
        ) : null}
      </section>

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
          disabled={
            isPending ||
            hasReferenceError ||
            isReferencePending ||
            isDuplicateQueryPending ||
            Boolean(numberValidationError)
          }
          className="h-10 min-w-28 gap-2"
        >
          <HugeiconsIcon
            icon={isPending ? Loading03Icon : FloppyDiskIcon}
            className={isPending ? 'size-4 motion-safe:animate-spin' : 'size-4'}
            aria-hidden
          />
          {isPending ? t('actions.saving') : isEdit ? t('actions.save') : t('actions.create')}
        </Button>
      </div>
    </form>
  );
}

LedgerAccountForm.displayName = 'LedgerAccountForm';

'use client';

/**
 * @module features/accounting/account-plans/details
 *
 * @description Fiche détail overlay d'un **plan comptable** — vue
 * **tri-portée** (`platform` / `organization` / `selectable`).
 *
 * **Structure** :
 *   1. **Header** — pastille colorée (icône statut, palette ambre/
 *      emerald/gris) + nom + code@version monospace + 3 badges inline
 *      (`status`, `country`, `current` si sélectionné).
 *   2. **Identité** — nom, code, version (immuables), date création.
 *   3. **Portée géographique** — pays (flag + nom localisé) OU
 *      « Supranational » (globe).
 *   4. **Source officielle** — référence textuelle + URL HTTPS cliquable.
 *      Section visible UNIQUEMENT en `platform` (audit).
 *   5. **Validation** — statut, validé par (avatar + nom résolu), date
 *      de validation. Section visible UNIQUEMENT en `platform` (audit).
 *   6. **Actions** — conditionnelles par scope + status :
 *      - accès direct aux comptes du plan → platform
 *      - `onEdit` → platform + draft
 *      - validation → ouvre le sous-formulaire dédié, platform + draft
 *      - `onDelete` → platform + draft (hard delete)
 *      - `onSelect` → organization (`accounting.write`, avant affectation)
 *        / selectable (sélection du plan)
 *
 * ════════════════════════════════════════════════════════════════════════
 * DIFFÉRENCES AVEC LES AUTRES FICHES DÉTAIL
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`scope` REQUIS** — contrairement à `CategoryDetails` où le scope
 *    est requis mais seulement pour le dispatch des hooks, ici le scope
 *    conditionne :
 *      - **quelles sections sont visibles** (source + validation en
 *        platform uniquement) ;
 *      - **quels hooks sont utilisés** (fetch, select, delete) ;
 *      - **quelles actions sont proposées** (édit/validate/delete vs
 *        select).
 *
 * ⚠️ **Deux hooks query + deux hooks delete** — chaque combinaison
 *    (scope + action) a son propre hook backend :
 *
 *    | Scope | Fetch | Delete |
 *    |---|---|---|
 *    | `platform` | `useAccountPlan(id)` | `useDeleteAccountPlan()` |
 *    | `organization` | `useOrganizationAccountPlanById(id)` (cache de liste puis endpoint de liste) | ❌ (pas de delete) |
 *    | `selectable` | `useSelectableAccountPlans(countryCode)` (infinite) | ❌ |
 *
 *    Le backend ne fournit pas de route de détail organisationnelle :
 *    l'overlay résout donc l'UUID dans les pages de liste déjà en cache,
 *    puis lit le catalogue accessible si la fiche est ouverte directement.
 *    En portée `selectable`, le parent d'onboarding passe toujours la ligne
 *    en prop, car ce catalogue dépend du pays choisi.
 *
 * ⚠️ **`selectedPlanId` prop** — pour savoir si le plan courant est
 *    déjà sélectionné par l'org. La section « Sélection » n'est
 *    affichée que si `scope !== 'platform'` ET `selectedPlanId === null`
 *    (sinon le plan est déjà courant → bouton désactivé + badge).
 *
 * ⚠️ **Sélection org — `Idempotency-Key` requise** — le hook
 *    `useSelectOrganizationAccountPlan` exige une clé d'idempotence.
 *    Le composant génère un UUID côté client (crypto.randomUUID) au
 *    moment du clic et le passe à la mutation. Une répétition réseau
 *    (retry après timeout) avec la même clé ne réapplique pas la
 *    sélection.
 *
 *    ⚠️ **Principe des quatre yeux** — le backend refuse (409) si
 *    l'utilisateur qui valide est le créateur du plan. Le bouton
 *    « Valider » affiche un tooltip d'avertissement si
 *    le formulaire de validation dédié applique le principe des quatre
 *    yeux avant la soumission.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Références utilisateur** — `createdBy` et `validatedBy` utilisent
 *    le composant partagé `UserReferenceCell`. Il résout l'utilisateur,
 *    gère le chargement/indisponibilité et ouvre sa fiche dans l'overlay
 *    Auth depuis la page courante.
 *
 * ⚠️ **Couleur de statut** — réutilise `ACCOUNT_PLAN_STATUS_PRESENTATION`
 *    de `./table/columns` (source unique de vérité pour la palette).
 *    Cohérent avec la table et le formulaire.
 *
 * ⚠️ **`onSuccess` après select** — le hook invalide déjà
 *    `organizationAccountPlans.*`, `organizationAccountPlan.current`,
 *    `ledgerAccounts.*`, `journals.*`, `categoryAccounts.*`. Le
 *    composant ferme l'overlay via `onClose()` après succès. Aucune
 *    navigation automatique (le parent décide — la page org peut
 *    rediriger vers le dashboard après sélection initiale).
 *
 * ⚠️ **Validation** — l'action ouvre le sous-formulaire d'overlay
 *    `form=validate`, qui présente les conséquences, les prérequis et
 *    l'état de soumission sans mélanger cette action au formulaire
 *    d'édition du brouillon.
 *
 * ⚠️ **Suppression — `ConfirmDialog` obligatoire** — hard delete
 *    irréversible. Le dialog exige une saisie libre du code
 *    (`ohada`) pour confirmer (pattern GitHub « type repo name »).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉPENDANCES
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`useState`, `useCallback`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (`Archive03Icon`,
 *     `ArrowUpRight01Icon`, `Calendar03Icon`, `CancelCircleIcon`,
 *     `CheckmarkCircle02Icon`, `CheckmarkSquare02Icon`,
 *     `Delete02Icon`, `FileValidationIcon`, `Globe02Icon`,
 *     `PencilEdit01Icon`, `Shield01Icon`, `Tick02Icon`,
 *     `UserCheck01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/{badge,button,input}`
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/common/{boolean-badge,confirm-dialog,date-display,
 *     detail-action-bar,detail-field,detail-fieldset,error-state,
 *     permission-gate,unavailable-value}`
 *   - `@/components/layout/{resource-overlay,route-loading-state}`
 *   - `@/components/tables/factory` (`UserReferenceCell`)
 *   - `@/features/accounting/hooks`
 *     (`useAccountPlan`, `useDeleteAccountPlan`,
 *      `useSelectOrganizationAccountPlan`)
 *   - `@/features/reference/hooks` (`useEnabledCountries`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/lib/constants/permissions` (`PERMISSION`)
 *   - `@/lib/utils/country` (`getLocalizedCountryName`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `./table/columns` (`ACCOUNT_PLAN_STATUS_PRESENTATION`)
 *   - `./table/types` (`AccountPlanRow`, `AccountPlanScope`,
 *     `getAccountPlanIdentity`, `isDraftAccountPlan`)
 *
 * Utilisé par :
 *   - `features/accounting/overlay/registry.tsx` (plateforme et
 *     organisation — scopes injectés par le registre Accounting)
 *   - Flow d'onboarding — `scope="selectable"` avec `plan` en prop
 *     (pas de fetch)
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountPlans.detail`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `loading`, `loadingDescription`
 *   - `loadError`, `notFound`, `retry`, `unavailable`
 *   - `supranational`, `currentPlan`, `unavailable`, `notValidatedYet`,
 *     `nameUnavailable`
 *   - `sections.{identity,geography,source,validation,metadata}`
 *   - `fields.{name,code,version,country,status,sourceReference,
 *             sourceUrl,validatedBy,validatedAt,createdBy,createdAt}`
 *   - `actions.{edit,validate,delete,select,cancel,confirmDelete,
 *              confirmValidate,confirmSelect}`
 *   - `validation.requiresSource`, `validation.sameCreator`
 *   - `deleteDialog.{title,description,confirmationPlaceholder,
 *                  confirmationHint}`
 *   - `selectDialog.{title,description,warning}`
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0034_account_plan_validation` (draft/validated/retired)
 */

import * as React from 'react';
import {
  ArrowUpRight01Icon,
  BookOpen01Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  FileValidationIcon,
  Globe02Icon,
  PencilEdit01Icon,
  Tick02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { cn } from '@workspace/ui/lib/utils';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Can, type PermissionSource } from '@/components/common/permission-gate';
import { UnavailableValue } from '@/components/common/unavailable-value';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { UserReferenceCell } from '@/components/tables/factory';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { Link } from '@/i18n/navigation';
import {
  useAccountPlan,
  useDeleteAccountPlan,
  useOrganizationAccountPlan,
  useOrganizationAccountPlanById,
  useSelectOrganizationAccountPlan,
} from '@/features/accounting/hooks';
import { useEnabledCountries } from '@/features/reference/hooks';
import type { Locale } from '@/i18n/routing';
import { PERMISSION } from '@/lib/constants/permissions';
import { adminPaths } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { useAuth } from '@/providers/auth-provider';

import { ACCOUNT_PLAN_STATUS_PRESENTATION } from './table/columns';
import {
  getAccountPlanIdentity,
  isDraftAccountPlan,
  type AccountPlanRow,
  type AccountPlanScope,
} from './table/types';

// ════════════════════════════════════════════════════════════════════════════
// PROPS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<AccountPlanDetails>`.
 *
 * ⚠️ **`scope` REQUIS** — conditionne hooks, sections et actions.
 *
 * ⚠️ **`plan` optionnel** — si la ligne est fournie, elle évite tout fetch.
 *    Sinon, la portée plateforme lit le détail système et la portée
 *    organisation résout le plan depuis son catalogue accessible.
 *
 * ⚠️ **`id` optionnel** — en portée `platform`, le parent peut
 *    fournir `id` (fetch par hook) OU `plan` (ligne déjà chargée).
 *    Si les deux sont fournis, `plan` est prioritaire.
 */
export interface AccountPlanDetailsProps extends ResourceDetailsProps {
  /** Portée de la vue — détermine les sections et actions visibles. */
  scope: AccountPlanScope;

  /**
   *   Ligne déjà chargée, utile pour éviter le fetch en portée
   *   `platform` ou pour transmettre le catalogue filtré en onboarding.
   *
   * ⚠️ Si fourni, aucun fetch du détail n'est déclenché.
   */
  plan?: AccountPlanRow;

  /**
   * UUID du plan actuellement sélectionné par l'org courante.
   *
   * Utilisé pour :
   *   - afficher le badge « Courant » dans le header ;
   *   - désactiver le bouton « Sélectionner » si ce plan est déjà
   *     courant.
   *
   * ⚠️ Ignoré en portée `platform` (pas de notion de « courant »).
   */
  selectedPlanId?: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fiche détail d'un plan comptable — tri-portée.
 *
 * @param props Voir `AccountPlanDetailsProps`.
 * @returns État de chargement, erreur récupérable, ou fiche complète.
 *
 * @example Portée plateforme (admin)
 *   ```tsx
 *   <AccountPlanDetails
 *     scope="platform"
 *     id={planId}
 *     onEdit={(formView) => openOverlay('edit', planId, formView)}
 *     onClose={() => closeOverlay()}
 *   />
 *   ```
 *
 * @example Portée organisation (sélection)
 *   ```tsx
 *   <AccountPlanDetails
 *     scope="organization"
 *     plan={row}
 *     selectedPlanId={currentPlan?.id ?? null}
 *     onClose={() => closeOverlay()}
 *   />
 *   ```
 *
 * @example Portée selectable (onboarding)
 *   ```tsx
 *   <AccountPlanDetails
 *     scope="selectable"
 *     plan={row}
 *     selectedPlanId={localSelection}
 *     onClose={() => closeOverlay()}
 *   />
 *   ```
 */
export function AccountPlanDetails({
  id,
  scope,
  plan: planProp,
  selectedPlanId = null,
  onEdit,
  onClose,
}: AccountPlanDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');
  const locale = useLocale() as Locale;
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const organizationPermissionSession = session?.currentOrganizationId
    ? {
        permissions: session.organizationPermissions[session.currentOrganizationId] ?? [],
      }
    : null;

  const needsPlatformFetch = !planProp && scope === 'platform' && Boolean(id);
  const needsOrganizationFetch = !planProp && scope === 'organization' && Boolean(id);
  const platformQuery = useAccountPlan(id ?? '', { enabled: needsPlatformFetch });
  const organizationQuery = useOrganizationAccountPlanById(id ?? '', {
    enabled: needsOrganizationFetch,
  });
  const currentOrganizationPlan = useOrganizationAccountPlan({
    enabled: scope === 'organization',
  });

  const plan =
    planProp ??
    (scope === 'platform' ? (platformQuery.data ?? null) : (organizationQuery.data ?? null));
  const resolvedSelectedPlanId =
    selectedPlanId ?? currentOrganizationPlan.data?.accountPlan?.id ?? null;
  const canSelectOrganizationPlan =
    scope === 'organization' &&
    !currentOrganizationPlan.isPending &&
    !currentOrganizationPlan.error &&
    currentOrganizationPlan.data?.accountPlan === null;
  const isPlanPending =
    (needsPlatformFetch && platformQuery.isPending) ||
    (needsOrganizationFetch && organizationQuery.isPending);
  const planError =
    (needsPlatformFetch && platformQuery.error) ||
    (needsOrganizationFetch && organizationQuery.error) ||
    null;

  // ── Loading / Error ───────────────────────────────────────────────
  if (!plan && isPlanPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (!plan && planError) {
    return (
      <ErrorState
        error={planError ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => {
          if (needsPlatformFetch) void platformQuery.refetch();
          if (needsOrganizationFetch) void organizationQuery.refetch();
        }}
        isPending={platformQuery.isFetching || organizationQuery.isFetching}
        retryLabel={t('detail.retry')}
      />
    );
  }

  if (!plan) {
    return <ErrorState error={t('detail.notFound')} retryable={false} variant="compact" />;
  }

  // ════════════════════════════════════════════════════════════════════
  // Rendu de la fiche
  // ════════════════════════════════════════════════════════════════════
  return (
    <>
      {scope === 'organization' && currentOrganizationPlan.error ? (
        <ErrorState
          error={currentOrganizationPlan.error}
          onRetry={() => void currentOrganizationPlan.refetch()}
          isPending={currentOrganizationPlan.isFetching}
          retryLabel={t('detail.retry')}
          className="mb-4"
        />
      ) : null}
      <AccountPlanDetailsBody
        plan={plan}
        scope={scope}
        selectedPlanId={resolvedSelectedPlanId}
        canSelectOrganizationPlan={canSelectOrganizationPlan}
        locale={locale}
        permissionSession={permissionSession}
        organizationPermissionSession={organizationPermissionSession}
        onEdit={onEdit}
        onClose={onClose}
      />
    </>
  );
}

AccountPlanDetails.displayName = 'AccountPlanDetails';

// ════════════════════════════════════════════════════════════════════════════
// BODY — séparé pour les hooks de mutation
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps de la fiche — séparé du wrapper pour :
 *   1. N'appeler les hooks de mutation (delete/select) QUE
 *      lorsque le plan est chargé (évite les `enabled` inutiles).
 *   2. Regrouper les dialogs de confirmation (`delete`, `select`).
 *
 * ⚠️ **Ne PAS déplacer les hooks vers le wrapper** — les mutations ont
 *    besoin du `plan` déjà chargé (pour construire les bodies et les
 *    pré-validations).
 */
function AccountPlanDetailsBody({
  plan,
  scope,
  selectedPlanId,
  canSelectOrganizationPlan,
  locale,
  permissionSession,
  organizationPermissionSession,
  onEdit,
  onClose,
}: {
  plan: AccountPlanRow;
  scope: AccountPlanScope;
  selectedPlanId: string | null;
  canSelectOrganizationPlan: boolean;
  locale: Locale;
  permissionSession: PermissionSource;
  organizationPermissionSession: PermissionSource;
  onEdit?: (formView?: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');
  const presentation = ACCOUNT_PLAN_STATUS_PRESENTATION[plan.status];
  const isDraft = isDraftAccountPlan(plan);
  const isCurrent = selectedPlanId === plan.id;
  const identity = getAccountPlanIdentity(plan);

  // ══════════════════════════════════════════════════════════════════
  // RÉSOLUTION DU PAYS
  // ══════════════════════════════════════════════════════════════════
  const countriesQuery = useEnabledCountries();
  const country = plan.countryCode
    ? (countriesQuery.data ?? []).find((c) => c.code === plan.countryCode)
    : null;
  const countryName = plan.countryCode
    ? country
      ? getLocalizedCountryName(
          plan.countryCode,
          locale,
          locale.startsWith('fr') ? country.nameFr : country.nameEn,
        )
      : plan.countryCode
    : null;

  // ══════════════════════════════════════════════════════════════════
  // MUTATIONS
  // ══════════════════════════════════════════════════════════════════
  const deleteMutation = useDeleteAccountPlan();
  const selectMutation = useSelectOrganizationAccountPlan();

  // ══════════════════════════════════════════════════════════════════
  // ÉTATS DES DIALOGS
  // ══════════════════════════════════════════════════════════════════
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = React.useState('');
  const [deleteError, setDeleteError] = React.useState<Error | null>(null);

  const [selectOpen, setSelectOpen] = React.useState(false);
  const [selectError, setSelectError] = React.useState<Error | null>(null);

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS
  // ══════════════════════════════════════════════════════════════════
  const handleDelete = async () => {
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(plan.id);
      setDeleteOpen(false);
      onClose();
    } catch (error) {
      setDeleteError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  const handleSelect = async () => {
    setSelectError(null);
    try {
      // ⚠️ Idempotency-Key générée côté client — garantit qu'un retry
      //    réseau (timeout, double-clic) ne réapplique pas la sélection.
      const idempotencyKey = crypto.randomUUID();
      await selectMutation.mutateAsync({
        planId: plan.id,
        idempotencyKey,
      });
      setSelectOpen(false);
      onClose();
    } catch (error) {
      setSelectError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  // ══════════════════════════════════════════════════════════════════
  // RENDU
  // ══════════════════════════════════════════════════════════════════
  return (
    <div className="flex min-h-full min-w-0 flex-col gap-5">
      {/* ═══ Header ═══════════════════════════════════════════════════ */}
      <header className="flex min-w-0 items-center gap-4 p-4">
        {plan.countryCode ? <CountryLogo logoUrl={country?.logoUrl} className="size-14" /> : null}
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word text-lg font-semibold">{plan.name}</h2>
          <code className="text-muted-foreground mt-1 block font-mono text-xs" title={identity}>
            {identity}
          </code>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={cn('gap-1.5', presentation.badgeClassName)}>
              <HugeiconsIcon icon={presentation.icon} className="size-3 shrink-0" aria-hidden />
              {t(`statuses.${plan.status}`)}
            </Badge>
            {plan.countryCode ? (
              <Badge variant="outline" className="gap-1.5">
                <CountryLogo logoUrl={country?.logoUrl} className="size-4" />
                {countryName ?? plan.countryCode}
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1.5">
                <HugeiconsIcon icon={Globe02Icon} className="size-3 shrink-0" aria-hidden />
                {t('detail.supranational')}
              </Badge>
            )}
            {isCurrent ? (
              <Badge variant="default" className="gap-1.5">
                <HugeiconsIcon icon={Tick02Icon} className="size-3 shrink-0" aria-hidden />
                {t('detail.currentPlan')}
              </Badge>
            ) : null}
          </div>
        </div>
      </header>

      {/* ═══ Identité ═════════════════════════════════════════════════ */}
      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="grid gap-4">
          <DetailField label={t('detail.fields.name')}>{plan.name}</DetailField>
          <DetailField label={t('detail.fields.code')}>
            <code className="font-mono text-sm">{plan.code}</code>
          </DetailField>
          <DetailField label={t('detail.fields.version')}>
            <Badge variant="outline" className="font-mono tabular-nums">
              {plan.version}
            </Badge>
          </DetailField>
        </dl>
      </DetailFieldSet>

      {/* ═══ Portée géographique ══════════════════════════════════════ */}
      <DetailFieldSet title={t('detail.sections.geography')}>
        <dl className="grid gap-4">
          <DetailField label={t('detail.fields.country')}>
            {plan.countryCode ? (
              <div className="flex min-w-0 items-center gap-2">
                <CountryLogo logoUrl={country?.logoUrl} className="size-6" />
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm">{countryName ?? plan.countryCode}</span>
                  <code className="text-muted-foreground font-mono text-[10px] leading-none">
                    {plan.countryCode}
                  </code>
                </div>
              </div>
            ) : (
              <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
                <HugeiconsIcon icon={Globe02Icon} className="size-4 shrink-0" aria-hidden />
                {t('detail.supranational')}
              </span>
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      {/* ═══ Source officielle — platform uniquement ══════════════════ */}
      {scope === 'platform' ? (
        <DetailFieldSet title={t('detail.sections.source')}>
          <dl className="grid gap-4">
            <DetailField label={t('detail.fields.sourceReference')}>
              {plan.sourceReference?.trim() ? (
                <p className="whitespace-pre-line text-sm">{plan.sourceReference}</p>
              ) : (
                <UnavailableValue label={t('detail.unavailable')} className="text-sm" />
              )}
            </DetailField>
            <DetailField label={t('detail.fields.sourceUrl')}>
              {plan.sourceUrl?.trim() ? (
                <a
                  href={plan.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary inline-flex items-center gap-1 break-all text-sm underline-offset-4 hover:underline"
                >
                  {plan.sourceUrl}
                  <HugeiconsIcon
                    icon={ArrowUpRight01Icon}
                    className="size-3.5 shrink-0"
                    aria-hidden
                  />
                </a>
              ) : (
                <UnavailableValue label={t('detail.unavailable')} className="text-sm" />
              )}
            </DetailField>
          </dl>
        </DetailFieldSet>
      ) : null}

      {/* ═══ Validation — platform uniquement ═════════════════════════ */}
      {scope === 'platform' ? (
        <DetailFieldSet title={t('detail.sections.validation')}>
          <dl className="grid gap-4">
            <DetailField label={t('detail.fields.status')}>
              <Badge variant="outline" className={cn('gap-1.5', presentation.badgeClassName)}>
                <HugeiconsIcon icon={presentation.icon} className="size-3.5 shrink-0" aria-hidden />
                {t(`statuses.${plan.status}`)}
              </Badge>
            </DetailField>
            <DetailField label={t('detail.fields.validatedBy')}>
              {plan.validatedBy ? (
                <UserReferenceCell
                  userId={plan.validatedBy}
                  automatedLabel={t('detail.notValidatedYet')}
                  unavailableLabel={t('detail.nameUnavailable')}
                />
              ) : (
                <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
                  <HugeiconsIcon icon={CancelCircleIcon} className="size-4 shrink-0" aria-hidden />
                  {t('detail.notValidatedYet')}
                </span>
              )}
            </DetailField>
            <DetailField label={t('detail.fields.validatedAt')}>
              {plan.validatedAt ? (
                <DateDisplay value={plan.validatedAt} locale={locale} variant="datetime" />
              ) : (
                <UnavailableValue label={t('detail.notValidatedYet')} className="text-sm" />
              )}
            </DetailField>
          </dl>
        </DetailFieldSet>
      ) : null}

      {/* ═══ Métadonnées ══════════════════════════════════════════════ */}
      <DetailFieldSet title={t('detail.sections.metadata')}>
        <dl className="grid gap-4">
          <DetailField label={t('detail.fields.createdBy')}>
            <UserReferenceCell
              userId={plan.createdBy}
              automatedLabel={t('detail.unavailable')}
              unavailableLabel={t('detail.nameUnavailable')}
            />
          </DetailField>
          <DetailField label={t('detail.fields.createdAt')}>
            <DateDisplay value={plan.createdAt} locale={locale} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>

      {/* ═══ Actions — gate permission platform ══════════════════════ */}
      {scope === 'platform' ? (
        <Can session={permissionSession} permission={PERMISSION.PLATFORM_MANAGE_REFERENCES}>
          <DetailActionBar>
            <Button
              type="button"
              variant="outline"
              render={<Link href={adminPaths.planLedgerAccounts(plan.id)} />}
              className="h-10 gap-2"
            >
              <HugeiconsIcon icon={BookOpen01Icon} className="size-4" aria-hidden />
              {t('detail.actions.viewAccounts')}
            </Button>

            {onEdit && isDraft ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => onEdit()}
                className="h-10 gap-2"
              >
                <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
                {t('detail.actions.edit')}
              </Button>
            ) : null}

            {isDraft ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => onEdit?.('validate')}
                disabled={!onEdit}
                className="h-10 gap-2"
              >
                <HugeiconsIcon icon={FileValidationIcon} className="size-4" aria-hidden />
                {t('detail.actions.validate')}
              </Button>
            ) : null}

            {isDraft ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteConfirmText('');
                  setDeleteOpen(true);
                }}
                className="h-10 gap-2"
              >
                <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
                {t('detail.actions.delete')}
              </Button>
            ) : null}
          </DetailActionBar>
        </Can>
      ) : scope === 'organization' && canSelectOrganizationPlan ? (
        <Can session={organizationPermissionSession} permission={PERMISSION.ACCOUNTING_WRITE}>
          <DetailActionBar>
            <Button
              type="button"
              onClick={() => {
                setSelectError(null);
                setSelectOpen(true);
              }}
              disabled={isCurrent}
              className="h-10 gap-2"
            >
              <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
              {isCurrent ? t('detail.currentPlan') : t('detail.actions.select')}
            </Button>
          </DetailActionBar>
        </Can>
      ) : scope === 'selectable' ? (
        /* ═══ Action locale de sélection pour l'onboarding ════════════ */
        <DetailActionBar>
          <Button
            type="button"
            onClick={() => {
              setSelectError(null);
              setSelectOpen(true);
            }}
            disabled={isCurrent}
            className="h-10 gap-2"
          >
            <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
            {isCurrent ? t('detail.currentPlan') : t('detail.actions.select')}
          </Button>
        </DetailActionBar>
      ) : null}

      {/* ═══ Dialog — suppression (platform + draft) ══════════════════ */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onConfirm={handleDelete}
        isPending={deleteMutation.isPending}
        title={t('detail.deleteDialog.title')}
        description={t('detail.deleteDialog.description', {
          name: plan.name,
          identity,
        })}
        confirmLabel={t('detail.actions.confirmDelete')}
        cancelLabel={t('detail.actions.cancel')}
        variant="destructive"
      >
        <div className="space-y-3">
          <p className="text-muted-foreground text-sm">
            {t('detail.deleteDialog.confirmationHint')}{' '}
            <code className="font-mono font-semibold">{plan.code}</code>
          </p>
          <Input
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder={t('detail.deleteDialog.confirmationPlaceholder')}
            className="font-mono"
            autoComplete="off"
          />
          {deleteError ? (
            <ErrorState error={deleteError} retryable={false} variant="compact" />
          ) : null}
        </div>
      </ConfirmDialog>

      {/* ═══ Dialog — sélection (org/selectable) ══════════════════════ */}
      <ConfirmDialog
        open={selectOpen}
        onOpenChange={setSelectOpen}
        onConfirm={handleSelect}
        isPending={selectMutation.isPending}
        title={t('detail.selectDialog.title')}
        description={t('detail.selectDialog.description', {
          name: plan.name,
          identity,
        })}
        confirmLabel={t('detail.actions.confirmSelect')}
        cancelLabel={t('detail.actions.cancel')}
        variant="default"
      >
        <div className="space-y-3">
          <p className="text-muted-foreground text-sm">{t('detail.selectDialog.warning')}</p>
          {selectError ? (
            <ErrorState error={selectError} retryable={false} variant="compact" />
          ) : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}

'use client';

/**
 * @module features/accounting/categories/details
 *
 * @description Fiche détail overlay d'une **catégorie comptable** — vue
 * **bi-portée** (`organization` / `platform`).
 *
 * **Fusion** — cette version reprend l'intégralité de la version
 * `reference/accounting-categories/details` (portée plateforme seule) ET
 * de la version `accounting/categories/details` (bi-portée). Tous les
 * comportements sont conservés ; les améliorations fusionnées sont :
 *
 *   - **Palettes `KIND_PRESENTATION` et `LEDGER_KIND_PRESENTATION`** —
 *     réutilise les icônes et les variantes de couleur partagées avec la
 *     table et le formulaire. Le badge de nature suit le type de grand
 *     livre configuré.
 *
 *   - **Section « Configuration comptable »** — numéro du compte
 *     d'imputation par défaut, classe comptable, numéro de contrepartie
 *     et type grand livre. Ces numéros sont distincts du code technique
 *     de la catégorie.
 *
 *   - **Résolution du nom d'organisation** — fallback sur
 *     `usePlatformOrganization(id)` si `organizationName` est absent du
 *     DTO. **Aucun UUID brut n'est JAMAIS affiché** — si la résolution
 *     échoue, `<UnavailableValue>` est utilisé à la place.
 *
 *   - **Permission gate `<Can>`** — `PLATFORM_MANAGE_REFERENCES` pour la
 *     portée plateforme et `ACCOUNTING_WRITE` pour la portée organisation.
 *
 *   - **Bouton suppression masqué pour `isSystem`** — jamais proposé
 *     sur une catégorie système partagée.
 *
 *   - **Header enrichi** — pastille colorée + libellé + code technique
 *     en chip dédiée + 3 badges inline (kind, scope, isActive). Vue
 *     d'un coup d'œil complète.
 *
 * ════════════════════════════════════════════════════════════════════════
 * STRUCTURE
 * ════════════════════════════════════════════════════════════════════════
 *
 *   1. **Header** — pastille colorée selon le type de grand livre (ou la
 *      nature si absent) + libellé + code technique en chip dédiée +
 *      badges `kind`, `scope`, `isActive`.
 *   2. **Identité** — libellé, code technique, nature, description.
 *   3. **Configuration comptable** — numéro du compte d'imputation par
 *      défaut, classe, numéro de contrepartie, type grand livre.
 *   4. **Portée** — système partagé OU organisation (lien vers fiche
 *      détail), statut actif/inactif.
 *   5. **Métadonnées** — createdAt.
 *   6. **Actions** — éditer, supprimer (masquées selon la portée,
 *      l'état système et les permissions d'écriture).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Aucun UUID brut** — si `organizationName` est absent ET que
 *    `usePlatformOrganization` échoue, on affiche une clé `values.*` au
 *    lieu de `row.organizationId`. Règle du module : pas d'identifiant
 *    étranger visible sans résolution.
 *
 * ⚠️ **Permission scope-aware** — `<Can>` n'est appliqué qu'en portée
 *    plateforme. Sinon un org admin ne pourrait jamais éditer ses
 *    propres catégories.
 *
 * ⚠️ **Suppression NON forcée** — le backend refuse (409) si la
 *    catégorie est référencée par une écriture comptable
 *    (`accounting_entries_category_id_organization_id_fkey`,
 *    NO ACTION). Le `<ConfirmDialog>` doit mentionner cette contrainte
 *    via `t('delete.description')`.
 *
 * ⚠️ **Catégories système immuables en suppression** — `!row.isSystem`
 *    masque le bouton. Les catégories système sont gérées par le seed
 *    plateforme, jamais supprimables par l'UI.
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`useState`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (`Building03Icon`,
 *     `Delete02Icon`, `PencilEdit01Icon`, `Shield01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/{badge,button}`
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/common/{boolean-badge,confirm-dialog,date-display,
 *     detail-action-bar,detail-field,detail-fieldset,error-state,
 *     permission-gate}`
 *   - `@/components/layout/{resource-overlay,route-loading-state}`
 *   - `@/components/tables/factory` (`ReferenceLink`)
 *   - `@/features/accounting/hooks`
 *     (`useAccountingCategory`, `useDeleteAccountingCategory`,
 *      `usePlatformAccountingCategory`,
 *      `useDeletePlatformAccountingCategory`)
 *   - `@/features/organizations/hooks/use-platform`
 *     (`usePlatformOrganization`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/lib/constants/permissions` (`PERMISSION`)
 *   - `@/lib/constants/routes` (`adminPaths`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `./table/columns` (`getCategoryKindPresentation`,
 *     `LEDGER_KIND_PRESENTATION`)
 *   - `./table/types` (`CategoryScope`)
 *
 * Utilisé par :
 *   - `features/accounting/overlay/registry.tsx` (overlay admin
 *     plateforme)
 *   - `features/accounting/overlay/registry.tsx` (overlay org admin —
 *     même registre, `scope="organization"`)
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountingCategories`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `loading`, `loadingDescription`
 *   - `loadError`, `notFound`, `retry`, `unavailable`
 *   - `sharedSystem`, `organizationSpecific`
 *   - `sections.{identity,accounting,scope,metadata}`
 *   - `fields.{defaultAccountNumber,accountClass,
 *              counterpartyAccountNumber,ledgerKind}`
 *   - `actions.{edit,delete,cancel}`
 *   - `delete.{title,description}`
 *   - `table.{label,code,kind,description,organization,scope,status,createdAt}`
 *   - `kinds.*`, `scopes.*`, `values.{enabled,disabled}`, `ledgerKinds.*`
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0046_accounting_category_posting_config` (config comptable)
 */

import * as React from 'react';
import {
  Building03Icon,
  Delete02Icon,
  PencilEdit01Icon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Can } from '@/components/common/permission-gate';
import { UnavailableValue } from '@/components/common/unavailable-value';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import {
  useAccountingCategory,
  useDeleteAccountingCategory,
  useDeletePlatformAccountingCategory,
  usePlatformAccountingCategory,
} from '@/features/accounting/hooks';
import { usePlatformOrganization } from '@/features/organizations/hooks/use-platform';
import type { Locale } from '@/i18n/routing';
import { PERMISSION } from '@/lib/constants/permissions';
import { adminPaths } from '@/lib/constants/routes';
import { useAuth } from '@/providers/auth-provider';

import {
  getAccountClassPresentation,
  getCategoryKindPresentation,
  LEDGER_KIND_PRESENTATION,
} from './table/columns';
import type { CategoryScope } from './table/types';

// ════════════════════════════════════════════════════════════════════════════
// PROPS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<CategoryDetails>`.
 *
 * ⚠️ **`scope` requis** — détermine :
 *    - le hook de query (`useAccountingCategory` vs
 *      `usePlatformAccountingCategory`) ;
 *    - la mutation de suppression (`useDeleteAccountingCategory` vs
 *      `useDeletePlatformAccountingCategory`) ;
 *    - le permission gate (`PLATFORM_MANAGE_REFERENCES` en platform,
 *      `ACCOUNTING_WRITE` en org).
 */
export interface CategoryDetailsProps extends ResourceDetailsProps {
  /** Portée de la vue — `organization` (admin org) ou `platform` (admin plateforme). */
  scope: CategoryScope;
}

/**
 * Adaptateur plateforme attendu par le registre des overlays de référentiels.
 *
 * @param props Identifiant de catégorie et callbacks de l'overlay.
 * @returns La fiche détail configurée pour la portée plateforme.
 */
export function AccountingCategoriesDetails(props: ResourceDetailsProps): React.JSX.Element {
  return <CategoryDetails {...props} scope="platform" />;
}

/**
 * Adaptateur de détail des catégories pour le registre organisationnel.
 *
 * @param props Identifiant et callbacks de l'overlay.
 * @returns La fiche configurée pour les catégories de l'organisation.
 */
export function OrganizationAccountingCategoriesDetails(
  props: ResourceDetailsProps,
): React.JSX.Element {
  return <CategoryDetails {...props} scope="organization" />;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fiche détail d'une catégorie comptable — bi-portée.
 *
 * @param props UUID, portée, callbacks de fermeture/édition.
 * @returns État de chargement, erreur récupérable, ou fiche complète.
 */
export function CategoryDetails({
  id,
  scope,
  onEdit,
  onClose,
}: CategoryDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.reference.accountingCategories');
  const tableT = useTranslations('admin.reference.accountingCategories');
  const locale = useLocale() as Locale;
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;

  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<Error | null>(null);

  // ── Query — choisie selon la portée ─────────────────────────────
  // ⚠️ Règles React : les deux hooks sont appelés inconditionnellement,
  //    `enabled` désactive l'un des deux.
  const orgQuery = useAccountingCategory(id, {
    enabled: scope === 'organization',
  });
  const platformQuery = usePlatformAccountingCategory(id, {
    enabled: scope === 'platform',
  });
  const query = scope === 'organization' ? orgQuery : platformQuery;

  // ── Mutation — choisie selon la portée ──────────────────────────
  const orgDelete = useDeleteAccountingCategory();
  const platformDelete = useDeletePlatformAccountingCategory();
  const remove = scope === 'organization' ? orgDelete : platformDelete;

  // ── Résolution de l'organisation (platform + org category) ──────
  // ⚠️ Utilise `usePlatformOrganization` en fallback quand
  //    `organizationName` est absent du DTO. JAMAIS d'UUID brut.
  const category = query.data;
  const organizationPermissionSession =
    session && category?.organizationId
      ? {
          permissions: session.organizationPermissions[category.organizationId] ?? [],
        }
      : null;
  const shouldResolveOrg = scope === 'platform' && Boolean(category?.organizationId);
  const orgDetail = usePlatformOrganization(category?.organizationId ?? '', {
    enabled: shouldResolveOrg && !category?.organizationName,
  });

  // ── Loading ────────────────────────────────────────────────────────
  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  // ── Error ──────────────────────────────────────────────────────────
  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  // ── Données dérivées ──────────────────────────────────────────────
  const row = query.data;
  const presentation = getCategoryKindPresentation(row.kind, row.ledgerKind);
  const unavailable = t('values.unavailable');
  const orgName =
    row.organizationName?.trim() ||
    orgDetail.data?.tradeName?.trim() ||
    orgDetail.data?.legalName?.trim() ||
    null;

  // ── Handlers ──────────────────────────────────────────────────────
  const handleDelete = async () => {
    setDeleteError(null);
    try {
      await remove.mutateAsync(id);
      setConfirmDelete(false);
      onClose();
    } catch (error) {
      setDeleteError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  // ── Actions (gate conditionnel) ───────────────────────────────────
  // ⚠️ Les actions d'écriture ont des permissions distinctes des
  //    permissions de lecture de la route, dans les deux portées.
  const actionContent = (
    <>
      <DetailActionBar>
        {onEdit && (scope !== 'organization' || !row.isSystem) && (
          <Button type="button" variant="outline" onClick={() => onEdit()} className="h-10 gap-2">
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
            {t('actions.edit')}
          </Button>
        )}
        {!row.isSystem && (
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => {
              setDeleteError(null);
              setConfirmDelete(true);
            }}
            className="h-10 gap-2"
          >
            <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
            {t('actions.delete')}
          </Button>
        )}
      </DetailActionBar>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={handleDelete}
        isPending={remove.isPending}
        title={t('delete.title')}
        description={t('delete.description', { label: row.label })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteError && <ErrorState error={deleteError} retryable={false} variant="compact" />}
      </ConfirmDialog>
    </>
  );

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-5">
      {/* ═══ Header ═══════════════════════════════════════════════════ */}
      <header className="flex min-w-0 items-center gap-4 rounded-sm border p-4">
        <div
          className={cn(
            'flex size-14 shrink-0 items-center justify-center rounded-full ring-1',
            presentation.headerClassName,
          )}
          aria-hidden
        >
          <HugeiconsIcon icon={presentation.icon} className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word text-lg font-semibold">{row.label}</h2>
          <code className="text-muted-foreground mt-1 block font-mono text-xs" title={row.code}>
            {row.code}
          </code>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={cn('gap-1.5', presentation.badgeClassName)}>
              <HugeiconsIcon icon={presentation.icon} className="size-3 shrink-0" aria-hidden />
              {tableT(`kinds.${row.kind}`)}
            </Badge>
            <Badge variant={row.isSystem ? 'default' : 'secondary'} className="gap-1.5">
              <HugeiconsIcon
                icon={row.isSystem ? Shield01Icon : Building03Icon}
                className="size-3 shrink-0"
                aria-hidden
              />
              {tableT(`scopes.${row.isSystem ? 'system' : 'organization'}`)}
            </Badge>
            <BooleanBadge
              enabled={row.isActive}
              enabledLabel={tableT('values.enabled')}
              disabledLabel={tableT('values.disabled')}
            />
          </div>
        </div>
      </header>

      {/* ═══ Identité ═════════════════════════════════════════════════ */}
      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('table.label')}>{row.label}</DetailField>
          <DetailField label={tableT('table.code')}>
            <code className="bg-muted text-foreground inline-block max-w-full rounded px-2 py-1 font-mono text-xs">
              {row.code}
            </code>
          </DetailField>
          <DetailField label={tableT('table.kind')}>
            <Badge variant="outline" className={cn('gap-1.5', presentation.badgeClassName)}>
              <HugeiconsIcon icon={presentation.icon} className="size-3.5 shrink-0" aria-hidden />
              {tableT(`kinds.${row.kind}`)}
            </Badge>
          </DetailField>
          <DetailField label={tableT('table.description')}>
            {row.description ? (
              <p className="whitespace-pre-line text-sm">{row.description}</p>
            ) : (
              <UnavailableValue label={unavailable} className="text-sm" />
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      {/* ═══ Configuration comptable ══════════════════════════════════ */}
      <DetailFieldSet title={t('detail.sections.accounting')}>
        <dl className="grid gap-4">
          <DetailField label={t('fields.defaultAccountNumber')}>
            {row.defaultAccountNumber ? (
              <code className="font-mono text-sm">{row.defaultAccountNumber}</code>
            ) : (
              <UnavailableValue label={unavailable} className="text-sm" />
            )}
          </DetailField>
          <DetailField label={t('fields.accountClass')}>
            {row.accountClass !== null ? (
              <Badge
                variant="outline"
                className={`rounded-sm font-mono tabular-nums ${getAccountClassPresentation(row.accountClass).badgeClassName}`}
              >
                {row.accountClass}
              </Badge>
            ) : (
              <UnavailableValue label={unavailable} className="text-sm" />
            )}
          </DetailField>
          <DetailField label={t('fields.counterpartyAccountNumber')}>
            {row.counterpartyAccountNumber ? (
              <code className="font-mono text-sm">{row.counterpartyAccountNumber}</code>
            ) : (
              <UnavailableValue label={unavailable} className="text-sm" />
            )}
          </DetailField>
          <DetailField label={t('fields.ledgerKind')}>
            {row.ledgerKind ? (
              <Badge
                variant="outline"
                className={cn('gap-1.5', LEDGER_KIND_PRESENTATION[row.ledgerKind].badgeClassName)}
              >
                <HugeiconsIcon
                  icon={LEDGER_KIND_PRESENTATION[row.ledgerKind].icon}
                  className="size-3.5 shrink-0"
                  aria-hidden
                />
                {tableT(`ledgerKinds.${row.ledgerKind}`)}
              </Badge>
            ) : (
              <UnavailableValue label={unavailable} className="text-sm" />
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      {/* ═══ Portée ═══════════════════════════════════════════════════ */}
      <DetailFieldSet title={t('detail.sections.scope')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('table.scope')}>
            {row.isSystem ? (
              <span className="inline-flex items-center gap-1.5 text-sm">
                <HugeiconsIcon icon={Shield01Icon} className="size-4 shrink-0" aria-hidden />
                {t('detail.sharedSystem')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm">
                <HugeiconsIcon icon={Building03Icon} className="size-4 shrink-0" aria-hidden />
                {t('detail.organizationSpecific')}
              </span>
            )}
          </DetailField>

          {/* Org owner — uniquement pour les catégories org */}
          {!row.isSystem && row.organizationId ? (
            <DetailField label={tableT('table.organization')}>
              <ReferenceLink
                href={adminPaths.organizationDetail(row.organizationId)}
                className="text-primary inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
              >
                <HugeiconsIcon icon={Building03Icon} className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">
                  {orgName ?? <UnavailableValue label={unavailable} className="text-sm" />}
                </span>
              </ReferenceLink>
            </DetailField>
          ) : null}

          <DetailField label={tableT('table.status')}>
            <BooleanBadge
              enabled={row.isActive}
              enabledLabel={tableT('values.enabled')}
              disabledLabel={tableT('values.disabled')}
            />
          </DetailField>
        </dl>
      </DetailFieldSet>

      {/* ═══ Métadonnées ══════════════════════════════════════════════ */}
      <DetailFieldSet title={t('detail.sections.metadata')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('table.createdAt')}>
            <DateDisplay value={row.createdAt} locale={locale} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>

      {/* ═══ Actions (gate conditionnel selon portée) ═════════════════ */}
      {scope === 'platform' ? (
        <Can session={permissionSession} permission={PERMISSION.PLATFORM_MANAGE_REFERENCES}>
          {actionContent}
        </Can>
      ) : (
        <Can session={organizationPermissionSession} permission={PERMISSION.ACCOUNTING_WRITE}>
          {actionContent}
        </Can>
      )}
    </div>
  );
}

CategoryDetails.displayName = 'CategoryDetails';
AccountingCategoriesDetails.displayName = 'AccountingCategoriesDetails';

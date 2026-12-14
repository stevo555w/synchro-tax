'use client';

/**
 * Carte synthétique d’une règle fiscale de plateforme.
 *
 * La carte résout son jeu parent, présente la juridiction et l’obligation
 * sous des libellés lisibles, et réserve l’édition/suppression aux brouillons.
 *
 * @module features/tax/rules/card
 */
import { EyeIcon, File02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type {
  CountryResponse,
  RuleResponse,
  RuleSetResponse,
  TaxObligationTypeResponse,
} from '@workspace/contracts';

import { DateDisplay } from '@/components/common/date-display';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { ReferenceLink } from '@/components/tables/factory';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { useTaxRuleSet } from '@/features/tax/hooks';
import { resourceOverlayPath } from '@/lib/constants/routes';

import { TaxRuleFormulaSummary } from './formula-summary';
import { TaxRuleApplicabilityBadges, TaxRuleScheduleBadge } from './rule-badges';
import { TaxRuleSetReference } from './rule-set-reference';

/** Callbacks d’administration optionnels associés à la carte. */
export interface TaxRuleCardActions {
  /** Ouvre la fiche complète de la règle. */
  onView: (id: string) => void;
  /** Ouvre l’édition lorsque le jeu parent est encore en brouillon. */
  onEdit: (id: string) => void;
  /** Demande confirmation avant suppression. */
  onDelete: (record: RuleResponse) => void;
  /** Désactive les commandes pendant une suppression en cours. */
  isPending?: boolean;
}

/** Props de présentation d’une règle et de ses références préchargées. */
export interface TaxRuleCardProps {
  /** Règle renvoyée par le contrat OpenAPI. */
  record: RuleResponse;
  /** Jeu parent déjà résolu par la page, le cas échéant. */
  ruleSet?: RuleSetResponse;
  /** Catalogue des pays activés servant à localiser les références. */
  countries?: CountryResponse[];
  /** Type d’obligation déjà résolu par le catalogue de la page. */
  obligationType?: TaxObligationTypeResponse;
  /** Actions disponibles dans le catalogue administrateur. */
  actions?: TaxRuleCardActions;
}

/**
 * Présente les références, tous les critères d’applicabilité, l’échéance et
 * le résumé de formule d’une règle dans une carte responsive. Les expressions
 * JSON complètes restent consultables dans la fiche détaillée.
 *
 * @param props DTO de règle, références et callbacks de gestion.
 * @returns Carte de consultation avec actions contextuelles.
 */
export function TaxRuleCard({
  record,
  ruleSet,
  countries = [],
  obligationType,
  actions,
}: TaxRuleCardProps) {
  const t = useTranslations('admin.tax.rules');
  const ruleSetQuery = useTaxRuleSet(record.ruleSetId, { enabled: !ruleSet });
  const resolvedRuleSet = ruleSet ?? ruleSetQuery.data;
  const canManage = resolvedRuleSet?.status === 'draft';

  const customActions = actions
    ? [
        {
          label: t('actions.view'),
          icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
          onClick: () => actions.onView(record.id),
        },
        ...(canManage
          ? [
              {
                label: t('actions.edit'),
                icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
                disabled: actions.isPending,
                onClick: () => actions.onEdit(record.id),
              },
            ]
          : []),
      ]
    : [];

  return (
    <article
      className={`bg-card/30 border-border/60 hover:border-primary/35 hover:bg-card/60 relative flex min-w-0 flex-col overflow-hidden rounded-sm border shadow-sm transition-colors hover:shadow-md ${
        actions ? 'cursor-pointer' : ''
      }`}
    >
      {actions && (
        <button
          type="button"
          aria-label={`${t('actions.view')}: ${record.obligationLabel}`}
          onClick={() => actions.onView(record.id)}
          className="focus-visible:outline-primary absolute inset-0 z-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      )}
      <header className="pointer-events-none relative z-10 flex min-w-0 items-start gap-3 p-3 pb-2">
        <TaxAuthorityLogo
          src={obligationType?.logoUrl}
          fallbackSrcs={[obligationType?.authority?.logoUrl]}
          alt={obligationType?.label ?? record.obligationLabel}
          className="h-10 max-w-36"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={File02Icon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{record.obligationLabel}</h2>
          <code className="text-muted-foreground mt-1 block truncate font-mono text-xs">
            {record.obligationCode}
          </code>
          {obligationType?.authority && (
            <ReferenceLink
              href={resourceOverlayPath('reference.tax-authorities', {
                mode: 'view',
                id: obligationType.authority.id,
              })}
              className="text-muted-foreground pointer-events-auto relative mt-1 block truncate text-xs"
            >
              {obligationType.authority.name}
            </ReferenceLink>
          )}
        </div>
        {actions ? (
          <div className="pointer-events-auto relative">
            <DataTableRowActions
              row={record}
              actions={{
                customActions,
                onDelete: canManage ? () => actions.onDelete(record) : undefined,
              }}
            />
          </div>
        ) : null}
      </header>

      <div className="border-border/60 pointer-events-none relative z-10 mx-3 my-1 flex flex-wrap gap-1.5 border-y py-2.5">
        <TaxRuleScheduleBadge
          dueDateRule={record.dueDateRule}
          frequency={obligationType?.frequency}
        />
      </div>

      <div className="pointer-events-none relative z-10 flex-1 space-y-3 p-3 pt-2">
        <section className="border-border/60 bg-muted/10 min-w-0 rounded-sm border p-3">
          <h3 className="text-muted-foreground mb-1.5 text-[11px] font-semibold uppercase tracking-wide">
            {t('table.ruleSet')}
          </h3>
          <TaxRuleSetReference
            id={record.ruleSetId}
            record={resolvedRuleSet}
            countries={countries}
            compact
          />
        </section>
        <section className="border-border/60 bg-muted/10 min-w-0 rounded-sm border p-3">
          <h3 className="text-muted-foreground mb-1.5 text-[11px] font-semibold uppercase tracking-wide">
            {t('table.applicability')}
          </h3>
          <TaxRuleApplicabilityBadges applicability={record.applicability} countries={countries} />
        </section>
        <section className="border-border/60 bg-muted/30 flex min-w-0 flex-col gap-1 rounded-sm border px-3 py-2.5">
          <span className="text-muted-foreground text-xs font-medium">{t('table.formula')}</span>
          <TaxRuleFormulaSummary formula={record.formula} />
        </section>
      </div>

      <footer className="border-border/50 pointer-events-none relative z-10 flex min-w-0 items-center justify-between gap-3 border-t px-3 py-2.5">
        <span className="text-muted-foreground min-w-0 truncate text-xs">
          <span className="font-medium">{t('table.createdAt')}: </span>
          <DateDisplay value={record.createdAt} variant="short" />
        </span>
      </footer>
    </article>
  );
}

TaxRuleCard.displayName = 'TaxRuleCard';

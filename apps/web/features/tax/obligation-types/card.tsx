'use client';

/**
 * Carte de consultation d’un type dans le catalogue plateforme ou
 * organisationnel.
 *
 * L’administration associée est identifiée par son logo et son code; la
 * juridiction, la périodicité et la disponibilité restent lisibles sans
 * ouvrir une fiche. Les actions de gestion n’existent que dans la portée
 * plateforme; la carte organisationnelle est en lecture seule.
 */
import {
  BankIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  EyeIcon,
  LinkSquare02Icon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { TaxObligationTypeResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { ReferenceLink } from '@/components/tables/factory';
import { resourceOverlayPath } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { useEnabledCountries } from '@/features/reference/hooks';

/** Données communes et actions optionnelles de la carte. */
export interface TaxObligationTypeCardProps {
  /** Type d’obligation renvoyé par le contrat OpenAPI. */
  record: TaxObligationTypeResponse;
  /** Ouvre la fiche en lecture seule de l’organisation, si applicable. */
  onViewDetails?: (id: string) => void;
  /** Actions d’administration; absentes dans la vue en lecture seule. */
  actions?: {
    /** Empêche une autre mutation de statut pendant son enregistrement. */
    isUpdating?: boolean;
    /** Ouvre la fiche détaillée du catalogue plateforme. */
    onViewDetails: (id: string) => void;
    /** Ouvre le formulaire d’édition de l’entrée. */
    onEdit: (id: string) => void;
    /** Demande confirmation avant la suppression définitive. */
    onDelete: (id: string) => void;
    /** Active ou désactive l’entrée selon son état courant. */
    onToggleActive: (record: TaxObligationTypeResponse) => void;
  };
}

/**
 * Présente l’identité, l’applicabilité et les références d’un type
 * d’obligation dans une carte responsive. Sans callbacks d’administration,
 * aucun menu de mutation n’est rendu.
 *
 * @param props Enregistrement OpenAPI et, pour la plateforme, callbacks de gestion.
 * @returns Carte de synthèse adaptée à la portée de consultation.
 */
export function TaxObligationTypeCard({
  record,
  onViewDetails,
  actions,
}: TaxObligationTypeCardProps) {
  const t = useTranslations('admin.tax.obligationTypes');
  const locale = useLocale();
  const countries = useEnabledCountries();
  const viewDetails = actions?.onViewDetails ?? onViewDetails;
  const country = countries.data?.find((item) => item.code === record.countryCode);
  const countryName = record.countryCode
    ? getLocalizedCountryName(record.countryCode, locale, record.countryCode)
    : t('values.global');

  const customActions = actions
    ? [
        {
          label: t('actions.viewDetails'),
          icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
          onClick: () => actions.onViewDetails(record.id),
        },
        {
          label: t('actions.edit'),
          icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
          onClick: () => actions.onEdit(record.id),
        },
        {
          label: t(record.isActive ? 'actions.deactivate' : 'actions.activate'),
          icon: (
            <HugeiconsIcon
              icon={record.isActive ? CancelCircleIcon : CheckmarkCircle02Icon}
              className="size-4"
              aria-hidden
            />
          ),
          className: record.isActive ? 'text-destructive' : undefined,
          disabled: actions.isUpdating,
          onClick: () => actions.onToggleActive(record),
        },
      ]
    : [];

  return (
    <article
      className="bg-card/20 border-border/70 hover:border-primary/40 hover:bg-card/40 group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-sm border shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
      onClick={(event) => {
        if (!viewDetails) return;
        const target = event.target as HTMLElement;
        if (target.closest('a, button')) return;
        viewDetails(record.id);
      }}
    >
      <header className="flex min-w-0 items-start gap-3 p-3">
        <TaxAuthorityLogo
          src={record.logoUrl ?? record.authority?.logoUrl ?? null}
          alt={record.label}
          className="h-10 max-w-36"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={BankIcon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          {actions ? (
            <ReferenceLink
              href={resourceOverlayPath('tax.obligation-types', {
                mode: 'view',
                id: record.id,
              })}
              className="block truncate text-base font-semibold"
            >
              {record.label}
            </ReferenceLink>
          ) : viewDetails ? (
            <button
              type="button"
              onClick={() => viewDetails(record.id)}
              className="block max-w-full truncate text-start text-base font-semibold underline-offset-4 hover:underline"
            >
              {record.label}
            </button>
          ) : (
            <h2 className="truncate text-base font-semibold">{record.label}</h2>
          )}
          <code className="text-muted-foreground mt-1 block truncate font-mono text-xs">
            {record.code}
          </code>
        </div>
        {actions ? (
          <DataTableRowActions
            row={record}
            actions={{
              customActions,
              onDelete: () => actions.onDelete(record.id),
            }}
          />
        ) : null}
      </header>

      <div className="flex flex-wrap gap-2 px-3">
        <BooleanBadge
          enabled={record.isActive}
          enabledLabel={t('values.active')}
          disabledLabel={t('values.inactive')}
        />
        <Badge variant="secondary">{t(`frequencies.${record.frequency}`)}</Badge>
        <Badge variant="outline" className="gap-1.5">
          {record.countryCode && <CountryLogo logoUrl={country?.logoUrl} className="size-4" />}
          {countryName}
        </Badge>
      </div>

      <div className="flex-1 space-y-3 p-3">
        <div className="min-h-12">
          <p className="text-muted-foreground line-clamp-2 text-sm leading-relaxed">
            {record.description || t('cards.noDescription')}
          </p>
        </div>

        <div className="border-border/70 border-t pt-2.5">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('table.authority')}
          </p>
          {record.authority ? (
            <div className="mt-2 flex min-w-0 items-center gap-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{record.authority.name}</span>
                <code className="text-muted-foreground block truncate font-mono text-xs">
                  {record.authority.code}
                </code>
              </span>
            </div>
          ) : (
            <p className="text-muted-foreground mt-2 text-sm">{t('values.notSpecified')}</p>
          )}
        </div>

        {record.sourceReference && (
          <p className="border-border/70 text-muted-foreground line-clamp-2 border-t pt-3 text-xs">
            <span className="font-medium">{t('form.sourceReference')}: </span>
            {record.sourceReference}
          </p>
        )}
      </div>
      {record.sourceUrl ? (
        <footer className="border-border/70 flex justify-end border-t px-3 py-2.5">
          <a
            href={record.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="text-primary inline-flex min-w-0 items-center gap-1.5 text-xs underline underline-offset-4"
          >
            <HugeiconsIcon icon={LinkSquare02Icon} className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{t('actions.openSource')}</span>
          </a>
        </footer>
      ) : null}
    </article>
  );
}

TaxObligationTypeCard.displayName = 'TaxObligationTypeCard';

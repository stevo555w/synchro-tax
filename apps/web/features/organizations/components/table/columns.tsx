'use client';

/**
 * Rôle : Fabrique les colonnes de la table d'administration des
 * organisations plateforme.
 *
 * **Couverture complète** :
 *   - **Avatar + légal name** — logo (`logoUrl`) ou initiale, nom
 *     légal cliquable vers le détail, trade name en sous-titre.
 *   - **Kind** — badge (`individual` / `legal_entity`).
 *   - **Secteur / pays / région / ville** — texte brut avec fallback.
 *   - **Statut de vérification** — badge avec icône.
 *   - **Publication marketplace** — badge + icône (`isMarketplacePublic`).
 *   - **Featured** — badge « mis en avant ».
 *   - **Slug** — lien externe `<slug>.guc.cm` (nouvel onglet).
 *   - **Dates** — `DateDisplay` (createdAt, updatedAt).
 *   - **Actions** — navigateur des ressources scoped à trois niveaux
 *     et menu d'actions de ligne (édition, branding, curation, publication).
 *
 * ⚠️ **Références UUID brutes** — `createdBy`, `taxAuthorityId`,
 *    `taxCentreId`, `accountPlanId`, `closedBy` sont des UUIDs. La
 *    table les rend en tant que liens cliquables vers leur page de
 *    détail. Les noms/logos sont désormais résolus directement par
 *    la réponse API enrichie.
 *
 * ⚠️ **Tri local uniquement** — Le contrat OpenAPI ne propose pas de
 *    tri distant. Les colonnes activent `enableSorting` mais le tri
 *    est local à la page courante (pattern TanStack standard).
 *
 * Dépend de :
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (icônes sections + actions)
 *   - `@workspace/ui/components/badge` (`Badge` — fallback manuel)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/components/common/unavailable-value` (`UnavailableValue`)
 *   - `@/components/tables/data-table-column-header`
 *   - `@/components/tables/data-table-row-actions`
 *   - `@/components/tables/factory` (`createAvatarWithTextColumn`,
 *     `createBadgeColumn`, `createBadgeListColumn`, `getTextInitials`,
 *     `ReferenceLink`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/lib/constants/routes` (`adminPaths`, `overlayPath`)
 *   - `./types` (types locaux)
 *
 * Utilisé par :
 *   - `./table.tsx`
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowUpRight01Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  EyeIcon,
  FileValidationIcon,
  FingerprintScanIcon,
  Globe02Icon,
  InformationCircleIcon,
  Location01Icon,
  Mail01Icon,
  PencilEdit01Icon,
  Shield01Icon,
  StarIcon,
  Tag01Icon,
  TextFontIcon,
  UserCircleIcon,
  UserMultiple02Icon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';

import type { CountryResponse } from '@workspace/contracts';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { OrganizationScopedResourceMenu } from '@/features/organizations/components/scoped-resource-menu';
import {
  createAvatarWithTextColumn,
  createBadgeColumn,
  getTextInitials,
  ReferenceLink,
  UserReferenceCell,
} from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath, resourceOverlayPath } from '@/lib/constants/routes';

import type { OrganizationColumnConfig, OrganizationRow, OrganizationRowActions } from './types';

// ════════════════════════════════════════════════════════════════════════════
// HOOK PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes de la table des organisations.
 *
 * @param actions         Callbacks du menu contextuel (facultatif).
 * @param columnConfig    Inclusions / exclusions de colonnes.
 * @returns Colonnes TanStack typées `ColumnDef<OrganizationRow>[]`.
 *
 * @example
 *   ```tsx
 *   const columns = useOrganizationColumns({
 *     actions: {
 *       onViewDetails: (org) => openUser(org.id),
 *       onViewScopedResource: (org, resource) => navigate(...),
 *     },
 *   });
 *   ```
 */
export function useOrganizationColumns(
  actions?: OrganizationRowActions,
  columnConfig: OrganizationColumnConfig = {},
  countries: CountryResponse[] = [],
  displayLocale = 'fr',
): ColumnDef<OrganizationRow>[] {
  const t = useTranslations('admin.organizations.table');
  const locale = useLocale() as Locale;

  const columns: ColumnDef<OrganizationRow>[] = [];
  const addValueColumn = (
    accessorKey: keyof OrganizationRow,
    title: string,
    icon: IconSvgElement,
    render: (organization: OrganizationRow) => React.ReactNode,
    size = 180,
  ) => {
    columns.push({
      accessorKey,
      header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
      cell: ({ row }) => render(row.original),
      enableSorting: false,
      size,
    });
  };

  // ── Avatar + legal name + trade name ─────────────────────────────
  if (columnConfig.showLegalName !== false) {
    columns.push(
      createAvatarWithTextColumn<OrganizationRow>({
        accessorKey: 'legalName',
        title: t('columns.legalName'),
        icon: UserMultiple02Icon,
        getAvatarUrl: (org) =>
          columnConfig.showLogo === false ? undefined : (org.logoUrl ?? undefined),
        avatarFit: 'cover',
        getInitials: (org) => getTextInitials(org.legalName),
        getPrimaryText: (org) => org.legalName,
        getPrimaryHref: (org) =>
          overlayPath(adminPaths.organizations, {
            mode: 'view',
            id: org.id,
          }),
        getSecondaryContent: (org) =>
          org.tradeName ? (
            <span className="text-muted-foreground block truncate text-xs">{org.tradeName}</span>
          ) : (
            <span className="text-muted-foreground block truncate text-xs">
              {t('values.noTradeName')}
            </span>
          ),
        enableSorting: true,
        size: 260,
      }),
    );
  }

  // ── Kind (badge) ────────────────────────────────────────────────
  if (columnConfig.showKind !== false) {
    columns.push(
      createBadgeColumn<OrganizationRow, OrganizationRow['kind']>({
        accessorKey: 'kind',
        title: t('columns.kind'),
        icon: UserCircleIcon,
        getColor: (kind) => (kind === 'legal_entity' ? 'default' : 'secondary'),
        getIcon: (kind) => (kind === 'legal_entity' ? UserCircleIcon : UserMultiple02Icon),
        getLabel: (kind) => t(`kinds.${kind}`),
        enableSorting: true,
        size: 130,
      }),
    );
  }

  // ── Secteur ─────────────────────────────────────────────────────
  if (columnConfig.showSector !== false) {
    columns.push({
      accessorKey: 'sector',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.sector')} icon={Tag01Icon} />
      ),
      cell: ({ row }) =>
        row.original.sector ? (
          <span className="block max-w-40 truncate text-sm" title={row.original.sector}>
            {row.original.sector}
          </span>
        ) : (
          <UnavailableValue label={t('values.notAvailable')} />
        ),
      enableSorting: false,
      size: 180,
    });
  }

  // ── Pays ────────────────────────────────────────────────────────
  if (columnConfig.showCountryCode !== false) {
    columns.push({
      accessorKey: 'countryCode',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.countryCode')}
          icon={Globe02Icon}
        />
      ),
      cell: ({ row }) => {
        const code = row.original.countryCode;
        const country = countries.find((item) => item.code === code);
        const label = getOrganizationCountryLabel(code, countries, displayLocale);

        return (
          <div className="flex min-w-0 items-center gap-2">
            <Avatar className="size-7 shrink-0 rounded-full">
              <AvatarImage src={country?.logoUrl ?? undefined} alt="" />
              <AvatarFallback className="rounded-full">
                <HugeiconsIcon icon={Globe02Icon} className="size-3.5" aria-hidden />
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <ReferenceLink
                href={overlayPath(adminPaths.referenceCountries, { mode: 'view', id: code })}
                className="text-primary block max-w-40 truncate text-sm underline-offset-4 hover:underline"
                title={`${label} (${code})`}
              >
                {label}
              </ReferenceLink>
              <code className="text-muted-foreground block font-mono text-[10px]">{code}</code>
            </div>
          </div>
        );
      },
      enableSorting: true,
      size: 220,
    });
  }

  // ── Région ──────────────────────────────────────────────────────
  if (columnConfig.showRegion !== false) {
    columns.push({
      accessorKey: 'region',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.region')} icon={Location01Icon} />
      ),
      cell: ({ row }) =>
        row.original.region ? (
          <span className="text-sm">{row.original.region}</span>
        ) : (
          <UnavailableValue label={t('values.notAvailable')} />
        ),
      enableSorting: false,
      size: 140,
    });
  }

  // ── Ville ───────────────────────────────────────────────────────
  if (columnConfig.showCity !== false) {
    columns.push({
      accessorKey: 'city',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.city')} icon={Location01Icon} />
      ),
      cell: ({ row }) => {
        const { city, address } = row.original;
        if (!city && !address) return <UnavailableValue label={t('values.notAvailable')} />;
        return (
          <div className="max-w-64 space-y-1">
            {city && <span className="block truncate text-sm">{city}</span>}
            {columnConfig.showAddress !== false && address && (
              <span className="text-muted-foreground wrap-break-word block whitespace-normal text-xs">
                {address}
              </span>
            )}
          </div>
        );
      },
      enableSorting: false,
      size: 240,
    });
  }

  // ── Statut de vérification ──────────────────────────────────────
  if (columnConfig.showVerificationStatus !== false) {
    columns.push(
      createBadgeColumn<OrganizationRow, OrganizationRow['verificationStatus']>({
        accessorKey: 'verificationStatus',
        title: t('columns.verificationStatus'),
        icon: CheckmarkCircle02Icon,
        getColor: (status) => {
          switch (status) {
            case 'verified':
              return 'default';
            case 'in_verification':
              return 'secondary';
            case 'to_complete':
            case 'to_correct':
              return 'outline';
            case 'suspended':
              return 'destructive';
          }
        },
        getLabel: (status) => t(`verificationStatuses.${status}`),
        getIcon: (status) => {
          switch (status) {
            case 'verified':
              return CheckmarkCircle02Icon;
            case 'in_verification':
              return Clock01Icon;
            case 'to_complete':
            case 'to_correct':
              return FileValidationIcon;
            case 'suspended':
              return CancelCircleIcon;
          }
        },
        enableSorting: true,
        size: 180,
      }),
    );
  }

  // ── Publication marketplace (badge booléen) ─────────────────────
  if (columnConfig.showMarketplacePublic !== false) {
    columns.push(
      createBadgeColumn<OrganizationRow, boolean>({
        accessorKey: 'isMarketplacePublic',
        title: t('columns.marketplacePublic'),
        icon: Globe02Icon,
        getColor: (value) => (value ? 'default' : 'outline'),
        getLabel: (value) => (value ? t('values.published') : t('values.unpublished')),
        getIcon: (value) => (value ? CheckmarkCircle02Icon : CancelCircleIcon),
        enableSorting: true,
        size: 150,
      }),
    );
  }

  // ── Featured (badge conditionnel) ───────────────────────────────
  if (columnConfig.showFeatured !== false) {
    columns.push(
      createBadgeColumn<OrganizationRow, boolean>({
        accessorKey: 'isFeatured',
        title: t('columns.featured'),
        icon: StarIcon,
        getColor: (value) => (value ? 'secondary' : 'outline'),
        getLabel: (value) => (value ? t('values.featured') : t('values.notFeatured')),
        getIcon: (value) => (value ? StarIcon : CancelCircleIcon),
        enableSorting: true,
        size: 130,
      }),
    );
  }

  // ── Slug (lien externe marketplace) ────────────────────────────
  if (columnConfig.showSlug !== false) {
    columns.push({
      accessorKey: 'slug',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.slug')} icon={Globe02Icon} />
      ),
      cell: ({ row }) => {
        const { slug, isMarketplacePublic } = row.original;
        if (!slug) {
          return <UnavailableValue label={t('values.notAvailable')} />;
        }
        if (isMarketplacePublic) {
          return (
            <a
              href={`https://${slug}.guc.cm`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
            >
              <code className="font-mono text-xs">{slug}</code>
              <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-3 shrink-0" aria-hidden />
            </a>
          );
        }
        return <code className="font-mono text-xs">{slug}</code>;
      },
      enableSorting: false,
      size: 160,
    });
  }

  // ── Créateur (avatar + référence utilisateur) ───────────────────
  if (columnConfig.showCreatedBy !== false) {
    columns.push({
      accessorKey: 'createdBy',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.createdBy')}
          icon={UserCircleIcon}
        />
      ),
      cell: ({ row }) =>
        row.original.createdByName ? (
          <ReferenceLink
            href={overlayPath(adminPaths.users, {
              mode: 'view',
              id: row.original.createdBy,
            })}
            className="flex min-w-0 items-center gap-2"
          >
            <Avatar className="size-7 shrink-0 rounded-full">
              <AvatarImage src={row.original.createdByAvatarUrl ?? undefined} alt="" />
              <AvatarFallback className="rounded-full text-[10px]">
                {getTextInitials(row.original.createdByName)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 truncate text-sm">{row.original.createdByName}</span>
          </ReferenceLink>
        ) : (
          <UserReferenceCell
            userId={row.original.createdBy}
            automatedLabel={t('values.automated')}
            unavailableLabel={t('values.notAvailable')}
          />
        ),
      enableSorting: false,
      size: 220,
    });
  }

  // ── Utilisateur ayant fermé l'organisation ───────────────────────
  if (columnConfig.showClosedBy !== false) {
    columns.push({
      accessorKey: 'closedBy',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.closedBy')}
          icon={UserRemove01Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.closedBy ? (
          row.original.closedByName ? (
            <ReferenceLink
              href={overlayPath(adminPaths.users, {
                mode: 'view',
                id: row.original.closedBy,
              })}
              className="flex min-w-0 items-center gap-2"
            >
              <Avatar className="size-7 shrink-0 rounded-full">
                <AvatarImage src={row.original.closedByAvatarUrl ?? undefined} alt="" />
                <AvatarFallback className="rounded-full text-[10px]">
                  {getTextInitials(row.original.closedByName)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 truncate text-sm">{row.original.closedByName}</span>
            </ReferenceLink>
          ) : (
            <UserReferenceCell
              userId={row.original.closedBy}
              automatedLabel={t('values.automated')}
              unavailableLabel={t('values.notAvailable')}
            />
          )
        ) : (
          <UnavailableValue label={t('values.notAvailable')} />
        ),
      enableSorting: false,
      size: 220,
    });
  }

  // ── Administration fiscale (logo + nom + lien) ─────────────────
  if (columnConfig.showTaxAuthority !== false) {
    columns.push({
      accessorKey: 'taxAuthorityId',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.taxAuthority')}
          icon={Shield01Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.taxAuthorityId ? (
          <ReferenceLink
            href={overlayPath(adminPaths.referenceTaxAuthorities, {
              mode: 'view',
              id: row.original.taxAuthorityId,
            })}
            className="flex min-w-0 items-center gap-2"
            ariaLabel={row.original.taxAuthorityName ?? undefined}
          >
            {row.original.taxAuthorityLogoUrl ? (
              <Avatar className="size-7 shrink-0 rounded-md bg-white">
                <AvatarImage
                  src={row.original.taxAuthorityLogoUrl}
                  alt=""
                  className="rounded-md object-contain"
                />
                <AvatarFallback className="rounded-md text-[10px]">
                  {getTextInitials(
                    row.original.taxAuthorityName ?? row.original.taxAuthorityCode ?? 'TA',
                  )}
                </AvatarFallback>
              </Avatar>
            ) : (
              <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold">
                {getTextInitials(
                  row.original.taxAuthorityName ?? row.original.taxAuthorityCode ?? 'TA',
                )}
              </span>
            )}
            <span className="min-w-0 truncate text-sm">
              {row.original.taxAuthorityName ??
                row.original.taxAuthorityCode ??
                row.original.taxAuthorityId}
            </span>
          </ReferenceLink>
        ) : (
          <UnavailableValue label={t('values.notAvailable')} />
        ),
      enableSorting: false,
      size: 240,
    });
  }

  // ── Centre fiscal (nom + lien sous l'administration parente) ───
  if (columnConfig.showTaxCentre !== false) {
    columns.push({
      accessorKey: 'taxCentreId',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.taxCentre')}
          icon={Location01Icon}
        />
      ),
      cell: ({ row }) => {
        const centre = row.original;
        if (!centre.taxCentreId) {
          return <UnavailableValue label={t('values.notAvailable')} />;
        }

        const content = (
          <>
            {centre.taxAuthorityLogoUrl ? (
              <Avatar className="size-7 shrink-0 rounded-md bg-white">
                <AvatarImage
                  src={centre.taxAuthorityLogoUrl}
                  alt=""
                  className="rounded-md object-contain"
                />
                <AvatarFallback className="rounded-md text-[10px]">
                  {getTextInitials(centre.taxAuthorityName ?? centre.taxAuthorityCode ?? 'TA')}
                </AvatarFallback>
              </Avatar>
            ) : (
              <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold">
                {getTextInitials(centre.taxAuthorityName ?? centre.taxAuthorityCode ?? 'TA')}
              </span>
            )}
            <span className="min-w-0 truncate text-sm">
              {centre.taxCentreName ?? centre.taxCentreCode ?? centre.taxCentreId}
            </span>
          </>
        );

        return centre.taxAuthorityId ? (
          <ReferenceLink
            href={resourceOverlayPath(
              'reference.tax-centres',
              { mode: 'view', id: centre.taxCentreId },
              centre.taxAuthorityId,
            )}
            className="flex min-w-0 items-center gap-2"
          >
            {content}
          </ReferenceLink>
        ) : (
          <span className="flex min-w-0 items-center gap-2">{content}</span>
        );
      },
      enableSorting: false,
      size: 200,
    });
  }

  // ── Plan comptable (nom + lien) ─────────────────────────────────
  if (columnConfig.showAccountPlan !== false) {
    columns.push({
      accessorKey: 'accountPlanId',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.accountPlan')}
          icon={TextFontIcon}
        />
      ),
      cell: ({ row }) =>
        row.original.accountPlanId ? (
          <ReferenceLink
            href={adminPaths.accountPlanDetail(row.original.accountPlanId)}
            className="min-w-0 truncate text-sm"
          >
            {row.original.accountPlanName ??
              row.original.accountPlanCode ??
              row.original.accountPlanId}
          </ReferenceLink>
        ) : (
          <UnavailableValue label={t('values.notAvailable')} />
        ),
      enableSorting: false,
      size: 220,
    });
  }

  // ── Champs complémentaires / détails configurables ─────────────
  addValueColumn(
    'id',
    t('columns.id'),
    FingerprintScanIcon,
    (organization) => (
      <code className="block max-w-56 truncate text-xs" title={organization.id}>
        {organization.id}
      </code>
    ),
    240,
  );
  addValueColumn(
    'tradeName',
    t('columns.tradeName'),
    TextFontIcon,
    (organization) =>
      organization.tradeName ? (
        <span className="block max-w-48 truncate text-sm" title={organization.tradeName}>
          {organization.tradeName}
        </span>
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    190,
  );
  addValueColumn(
    'address',
    t('columns.address'),
    Location01Icon,
    (organization) =>
      organization.address ? (
        <span className="wrap-break-word block max-w-64 whitespace-normal text-sm">
          {organization.address}
        </span>
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    260,
  );
  addValueColumn(
    'baseCurrency',
    t('columns.baseCurrency'),
    TextFontIcon,
    (organization) => <code className="font-mono text-xs">{organization.baseCurrency}</code>,
    110,
  );
  addValueColumn(
    'verifiedAt',
    t('columns.verifiedAt'),
    CheckmarkCircle02Icon,
    (organization) =>
      organization.verifiedAt ? (
        <DateDisplay value={organization.verifiedAt} variant="datetime" locale={locale} />
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    185,
  );
  addValueColumn(
    'requireDeclarationReview',
    t('columns.requireDeclarationReview'),
    Shield01Icon,
    (organization) => (organization.requireDeclarationReview ? t('values.yes') : t('values.no')),
    180,
  );
  addValueColumn(
    'closedAt',
    t('columns.closedAt'),
    Calendar03Icon,
    (organization) =>
      organization.closedAt ? (
        <DateDisplay value={organization.closedAt} variant="datetime" locale={locale} />
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    185,
  );
  addValueColumn(
    'closedReason',
    t('columns.closedReason'),
    UserRemove01Icon,
    (organization) =>
      organization.closedReason ? (
        <span className="wrap-break-word block max-w-64 whitespace-normal text-sm">
          {organization.closedReason}
        </span>
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    260,
  );
  addValueColumn(
    'fiscalYearStartMonth',
    t('columns.fiscalYearStartMonth'),
    Calendar03Icon,
    (organization) => String(organization.fiscalYearStartMonth),
    150,
  );
  addValueColumn(
    'rowVersion',
    t('columns.rowVersion'),
    InformationCircleIcon,
    (organization) => String(organization.rowVersion),
    110,
  );
  addValueColumn(
    'coverUrl',
    t('columns.coverUrl'),
    Globe02Icon,
    (organization) => renderUrl(organization.coverUrl, t('values.notAvailable')),
    240,
  );
  addValueColumn(
    'websiteUrl',
    t('columns.websiteUrl'),
    Globe02Icon,
    (organization) => renderUrl(organization.websiteUrl, t('values.notAvailable')),
    240,
  );
  addValueColumn(
    'contactEmail',
    t('columns.contactEmail'),
    Mail01Icon,
    (organization) =>
      organization.contactEmail ? (
        <a
          href={`mailto:${organization.contactEmail}`}
          className="block max-w-56 truncate text-sm underline-offset-4 hover:underline"
          title={organization.contactEmail}
        >
          {organization.contactEmail}
        </a>
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    240,
  );
  addValueColumn(
    'contactPhone',
    t('columns.contactPhone'),
    Mail01Icon,
    (organization) =>
      organization.contactPhone ? (
        <a
          href={`tel:${organization.contactPhone}`}
          className="text-sm underline-offset-4 hover:underline"
        >
          {organization.contactPhone}
        </a>
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    180,
  );
  addValueColumn(
    'shortDescription',
    t('columns.shortDescription'),
    TextFontIcon,
    (organization) => renderLongText(organization.shortDescription, t('values.notAvailable')),
    260,
  );
  addValueColumn(
    'longDescription',
    t('columns.longDescription'),
    TextFontIcon,
    (organization) => renderLongText(organization.longDescription, t('values.notAvailable')),
    300,
  );
  addValueColumn(
    'loginHeroText',
    t('columns.loginHeroText'),
    TextFontIcon,
    (organization) => renderLongText(organization.loginHeroText, t('values.notAvailable')),
    260,
  );
  addValueColumn(
    'loginBackgroundUrl',
    t('columns.loginBackgroundUrl'),
    Globe02Icon,
    (organization) => renderUrl(organization.loginBackgroundUrl, t('values.notAvailable')),
    260,
  );
  addValueColumn(
    'theme',
    t('columns.theme'),
    TextFontIcon,
    (organization) => (
      <code
        className="block max-w-56 truncate font-mono text-xs"
        title={JSON.stringify(organization.theme)}
      >
        {JSON.stringify(organization.theme)}
      </code>
    ),
    240,
  );
  addValueColumn(
    'sortOrder',
    t('columns.sortOrder'),
    StarIcon,
    (organization) => String(organization.sortOrder),
    110,
  );
  addValueColumn(
    'marketplacePublishedAt',
    t('columns.marketplacePublishedAt'),
    Calendar03Icon,
    (organization) =>
      organization.marketplacePublishedAt ? (
        <DateDisplay
          value={organization.marketplacePublishedAt}
          variant="datetime"
          locale={locale}
        />
      ) : (
        <UnavailableValue label={t('values.notAvailable')} />
      ),
    200,
  );

  // ── Created at ──────────────────────────────────────────────────
  if (columnConfig.showCreatedAt !== false) {
    columns.push({
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.createdAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.createdAt} variant="datetime" locale={locale} />
      ),
      enableSorting: true,
      size: 185,
    });
  }

  // ── Updated at ──────────────────────────────────────────────────
  if (columnConfig.showUpdatedAt !== false) {
    columns.push({
      accessorKey: 'updatedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.updatedAt')}
          icon={PencilEdit01Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.updatedAt} variant="datetime" locale={locale} />
      ),
      enableSorting: true,
      size: 185,
    });
  }

  // ── Actions ─────────────────────────────────────────────────────
  if (columnConfig.showActions !== false && actions && hasRowActions(actions)) {
    const rowActions = actions;
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => {
        const organization = row.original;
        const customActions: Array<{
          label: string;
          icon: React.ReactNode;
          onClick?: (row: OrganizationRow) => void;
          submenu?: Array<{
            label: string;
            icon: React.ReactNode;
            onClick: (row: OrganizationRow) => void;
          }>;
          className?: string;
        }> = [];

        // ── Voir le détail ─────────────────────────────────────
        if (rowActions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewDetails,
          });
        }

        // ── Voir la page publique ──────────────────────────────
        if (rowActions.onViewPublicPage && organization.isMarketplacePublic && organization.slug) {
          customActions.push({
            label: t('actions.viewPublicPage'),
            icon: <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewPublicPage,
          });
        }

        // ── Éditer (profil) ────────────────────────────────────
        if (rowActions.onEdit) {
          customActions.push({
            label: t('actions.editProfile'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onEdit,
          });
        }

        // ── Éditer branding ────────────────────────────────────
        if (rowActions.onEditBranding) {
          customActions.push({
            label: t('actions.editBranding'),
            icon: <HugeiconsIcon icon={TextFontIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onEditBranding,
          });
        }

        // ── Curation (feature) ─────────────────────────────────
        if (rowActions.onUpdateFeature) {
          customActions.push({
            label: t('actions.updateFeature'),
            icon: <HugeiconsIcon icon={StarIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onUpdateFeature,
          });
        }

        // ── Force unpublish ────────────────────────────────────
        if (rowActions.onForceUnpublish && organization.isMarketplacePublic) {
          customActions.push({
            label: t('actions.forceUnpublish'),
            icon: <HugeiconsIcon icon={Globe02Icon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: rowActions.onForceUnpublish,
          });
        }

        // ── Fermer (soft-close terminal) ───────────────────────
        if (rowActions.onClose && !organization.closedAt) {
          customActions.push({
            label: t('actions.closeOrganization'),
            icon: <HugeiconsIcon icon={UserRemove01Icon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: rowActions.onClose,
          });
        }

        return (
          <div className="flex items-center justify-end gap-1">
            {rowActions.onViewScopedResource && (
              <OrganizationScopedResourceMenu
                organizationId={organization.id}
                variant="action"
                onResourceSelect={(resourceId) =>
                  rowActions.onViewScopedResource?.(organization, resourceId)
                }
              />
            )}
            <DataTableRowActions row={organization} actions={{ customActions }} />
          </div>
        );
      },
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  const columnOrder = new Map<string, number>(
    ORGANIZATION_COLUMN_ORDER.map((columnId, index) => [columnId, index] as const),
  );
  columns.sort(
    (left, right) =>
      (columnOrder.get(getOrganizationColumnKey(left)) ?? ORGANIZATION_COLUMN_ORDER.length) -
      (columnOrder.get(getOrganizationColumnKey(right)) ?? ORGANIZATION_COLUMN_ORDER.length),
  );

  return columns;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Indique si au moins un callback d'action est disponible.
 */
function hasRowActions(actions: OrganizationRowActions | undefined): boolean {
  return Boolean(
    actions?.onViewDetails ||
    actions?.onViewScopedResource ||
    actions?.onEdit ||
    actions?.onEditBranding ||
    actions?.onUpdateFeature ||
    actions?.onForceUnpublish ||
    actions?.onClose ||
    actions?.onViewPublicPage,
  );
}

const ORGANIZATION_COLUMN_ORDER = [
  'legalName',
  'createdBy',
  'kind',
  'tradeName',
  'sector',
  'countryCode',
  'region',
  'city',
  'address',
  'verificationStatus',
  'verifiedAt',
  'requireDeclarationReview',
  'isMarketplacePublic',
  'isFeatured',
  'slug',
  'taxAuthorityId',
  'taxCentreId',
  'accountPlanId',
  'baseCurrency',
  'fiscalYearStartMonth',
  'contactEmail',
  'contactPhone',
  'websiteUrl',
  'shortDescription',
  'longDescription',
  'createdAt',
  'updatedAt',
  'closedAt',
  'closedBy',
  'closedReason',
  'marketplacePublishedAt',
  'sortOrder',
  'coverUrl',
  'loginHeroText',
  'loginBackgroundUrl',
  'theme',
  'rowVersion',
  'id',
  'actions',
] as const;

function getOrganizationColumnKey(column: ColumnDef<OrganizationRow>): string {
  if ('id' in column && column.id) return column.id;
  return 'accessorKey' in column && column.accessorKey ? String(column.accessorKey) : '';
}

/**
 * Résout le nom de pays depuis le référentiel, avec un nom localisé par
 * `Intl.DisplayNames` pour les langues absentes du DTO pays.
 */
export function getOrganizationCountryLabel(
  code: string,
  countries: Array<Pick<CountryResponse, 'code' | 'nameFr' | 'nameEn'>>,
  locale: string,
): string {
  const country = countries.find((item) => item.code === code);
  if (locale === 'fr' || locale === 'sg')
    return country?.nameFr ?? getIntlCountryName(code, locale);
  if (locale === 'en') return country?.nameEn ?? getIntlCountryName(code, locale);
  return getIntlCountryName(code, locale) ?? country?.nameEn ?? country?.nameFr ?? code;
}

function getIntlCountryName(code: string, locale: string): string {
  return (
    new Intl.DisplayNames([locale === 'sg' ? 'fr' : locale], { type: 'region' }).of(code) ?? code
  );
}

function renderUrl(value: string | null | undefined, unavailableLabel: string): React.ReactNode {
  if (!value) return <UnavailableValue label={unavailableLabel} />;
  return (
    <a
      href={value}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary block max-w-56 truncate text-sm underline-offset-4 hover:underline"
      title={value}
    >
      {value}
    </a>
  );
}

function renderLongText(
  value: string | null | undefined,
  unavailableLabel: string,
): React.ReactNode {
  if (!value) return <UnavailableValue label={unavailableLabel} />;
  return (
    <span className="wrap-break-word block max-w-64 whitespace-normal text-sm" title={value}>
      {value}
    </span>
  );
}

/**
 * Détermine la visibilité initiale des colonnes.
 *
 * ⚠️ **Défaut** — `id`, `updatedAt` masquées (activables via column
 *    selector). Les autres visibles sauf si `show<Column>: false`.
 */
export function getOrganizationInitialColumnVisibility(
  columnConfig: OrganizationColumnConfig = {},
  hiddenColumns: Array<keyof OrganizationRow | 'actions'> = [],
): Record<string, boolean> {
  const hidden = new Set<string>([
    'id',
    'tradeName',
    'address',
    'verifiedAt',
    'requireDeclarationReview',
    'closedAt',
    'closedBy',
    'closedReason',
    'baseCurrency',
    'fiscalYearStartMonth',
    'updatedAt',
    'coverUrl',
    'websiteUrl',
    'contactEmail',
    'contactPhone',
    'shortDescription',
    'longDescription',
    'loginHeroText',
    'loginBackgroundUrl',
    'theme',
    'sortOrder',
    'marketplacePublishedAt',
    'rowVersion',
    ...hiddenColumns,
  ]);
  const visibility: Record<string, boolean> = {};
  for (const columnId of hidden) visibility[columnId] = false;

  if (columnConfig.showId === false) visibility.id = false;
  if (columnConfig.showLegalName === false) visibility.legalName = false;
  if (columnConfig.showTradeName === false) visibility.tradeName = false;
  if (columnConfig.showKind === false) visibility.kind = false;
  if (columnConfig.showSector === false) visibility.sector = false;
  if (columnConfig.showCountryCode === false) visibility.countryCode = false;
  if (columnConfig.showRegion === false) visibility.region = false;
  if (columnConfig.showCity === false) visibility.city = false;
  if (columnConfig.showAddress === false) visibility.address = false;
  if (columnConfig.showVerificationStatus === false) visibility.verificationStatus = false;
  if (columnConfig.showMarketplacePublic === false) visibility.isMarketplacePublic = false;
  if (columnConfig.showFeatured === false) visibility.isFeatured = false;
  if (columnConfig.showSlug === false) visibility.slug = false;
  if (columnConfig.showCreatedBy === false) visibility.createdBy = false;
  if (columnConfig.showClosedBy === false) visibility.closedBy = false;
  if (columnConfig.showTaxAuthority === false) visibility.taxAuthorityId = false;
  if (columnConfig.showTaxCentre === false) visibility.taxCentreId = false;
  if (columnConfig.showAccountPlan === false) visibility.accountPlanId = false;
  if (columnConfig.showCreatedAt === false) visibility.createdAt = false;
  if (columnConfig.showUpdatedAt === false) visibility.updatedAt = false;
  if (columnConfig.showVerifiedAt === false) visibility.verifiedAt = false;
  if (columnConfig.showRequireDeclarationReview === false)
    visibility.requireDeclarationReview = false;
  if (columnConfig.showClosedAt === false) visibility.closedAt = false;
  if (columnConfig.showClosedReason === false) visibility.closedReason = false;
  if (columnConfig.showBaseCurrency === false) visibility.baseCurrency = false;
  if (columnConfig.showFiscalYearStartMonth === false) visibility.fiscalYearStartMonth = false;
  if (columnConfig.showRowVersion === false) visibility.rowVersion = false;
  if (columnConfig.showCoverUrl === false) visibility.coverUrl = false;
  if (columnConfig.showWebsiteUrl === false) visibility.websiteUrl = false;
  if (columnConfig.showContactEmail === false) visibility.contactEmail = false;
  if (columnConfig.showContactPhone === false) visibility.contactPhone = false;
  if (columnConfig.showShortDescription === false) visibility.shortDescription = false;
  if (columnConfig.showLongDescription === false) visibility.longDescription = false;
  if (columnConfig.showLoginHeroText === false) visibility.loginHeroText = false;
  if (columnConfig.showLoginBackgroundUrl === false) visibility.loginBackgroundUrl = false;
  if (columnConfig.showTheme === false) visibility.theme = false;
  if (columnConfig.showSortOrder === false) visibility.sortOrder = false;
  if (columnConfig.showMarketplacePublishedAt === false) visibility.marketplacePublishedAt = false;

  return visibility;
}

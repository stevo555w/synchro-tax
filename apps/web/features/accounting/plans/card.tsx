'use client';

/**
 * @module features/accounting/account-plans/card
 *
 * @description Carte visuelle d'un **plan comptable** — vue éditoriale
 * réutilisée par la page admin (`platform`), la page organisation
 * (`organization`) et le sélecteur d'onboarding (`selectable`).
 *
 * **Structure** :
 *   - **Bandeau coloré** — palette `status` avec le logo du pays dans une
 *     pastille ronde (aucune pastille d'identité pour un plan supranational)
 *     + badges de statut et de portée.
 *   - **Corps** — nom du plan + `code@version` monospace.
 *   - **Section géographique** — image + nom localisé du pays, ou
 *     « 🌐 Supranational » pour les plans `countryCode: null`.
 *   - **Source** — référence tronquée avec tooltip (visible en
 *     platform uniquement via `showSource`).
 *   - **Footer** — date de création, date de validation (si
 *     `validated`), badge « Courant » si `selected === true`.
 *   - **Accès plateforme** — lien distinct vers les comptes du plan,
 *     sans ancre imbriquée avec le lien principal vers le détail.
 *   - **Case à cocher** optionnelle (mode sélection) — pour les
 *     scopes `organization`/`selectable` où l'utilisateur peut choisir
 *     un plan.
 *
 * ════════════════════════════════════════════════════════════════════════
 * PALETTE
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - **`draft`** — ambre/orange (rédaction en cours, à compléter).
 *   - **`validated`** — emerald/vert (approuvé, sélectionnable).
 *   - **`retired`** — muted/gris (archivé).
 *
 * Réutilise `ACCOUNT_PLAN_STATUS_PRESENTATION` de `./table/columns` —
 * source unique de vérité pour la palette (cohérent entre card,
 * table, details, form).
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `next/image` (`Image`)
 *   - `@hugeicons/core-free-icons` (`ArrowRight01Icon`, `BookOpen01Icon`,
 *     `Calendar03Icon`, `CheckmarkSquare02Icon`, `Globe02Icon`, `Tick02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@workspace/contracts` (`AccountPlanResponse`)
 *   - `@workspace/ui/components/{badge,checkbox}`
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/lib/utils/country` (`getLocalizedCountryName`)
 *   - `./table/columns` (`ACCOUNT_PLAN_STATUS_PRESENTATION`)
 *   - `./table/types` (`getAccountPlanIdentity`)
 *
 * Utilisé par :
 *   - `./list.tsx` (`<AccountPlansList>`)
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans)
 *   - `0034_account_plan_validation` (draft/validated/retired)
 */

import {
  BookOpen01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  CheckmarkSquare02Icon,
  Globe02Icon,
  Tick02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { AccountPlanResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { Checkbox } from '@workspace/ui/components/checkbox';
import { cn } from '@workspace/ui/lib/utils';

import { DateDisplay } from '@/components/common/date-display';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { ACCOUNT_PLAN_STATUS_PRESENTATION } from './table/columns';
import { getAccountPlanIdentity } from './table/types';

// ════════════════════════════════════════════════════════════════════════════
// PROPS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<AccountPlanCard>`.
 */
export interface AccountPlanCardProps {
  /** Plan représenté. */
  plan: AccountPlanResponse;
  /**
   * Vrai si ce plan est le plan **courant** de l'organisation.
   *
   * Affiche un badge « Courant » dans le footer + une bordure primaire.
   */
  selected?: boolean;
  /**
   * URL localisée ouvrant la fiche dans un overlay.
   *
   * Si absent, la carte n'est pas cliquable (mode `selectable` sans
   * navigation, par exemple).
   */
  href?: string;
  /** Route localisée de la liste des comptes de ce plan. */
  accountsHref?: string;
  /**
   * Afficher la section « Référence source ».
   *
   * Par défaut `true` en mode plateforme (audit), `false` en mode
   * organization/selectable (bruit visuel).
   */
  showSource?: boolean;
  /**
   * Afficher la date de création dans le footer.
   *
   * Défaut `true`.
   */
  showCreatedAt?: boolean;
  /**
   * Case à cocher de sélection (mode `organization`/`selectable`).
   *
   * Si absent, pas de case — la carte est purement informative ou
   * cliquable via `href`.
   */
  selection?: {
    /** État coché. */
    checked: boolean;
    /** Désactive la case (action interdite ou en cours). */
    disabled?: boolean;
    /** Libellé accessible. */
    label: string;
    /** Appelé au clic. */
    onCheckedChange: (checked: boolean) => void;
  };
  /**
   * Nom du pays localisé (pré-résolu via `useEnabledCountries` côté
   * parent).
   *
   * ⚠️ **Évite un fetch par carte** — le parent batch-fetch les pays
   *    et passe le nom résolu. Fallback : code brut si absent.
   */
  countryName?: string | null;
  /** URL du drapeau provenant du référentiel pays, s'il est renseigné. */
  countryFlagUrl?: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Carte d'un plan comptable.
 *
 * @param props Voir `AccountPlanCardProps`.
 * @returns Carte responsive avec bandeau coloré + informations du plan.
 */
export function AccountPlanCard({
  plan,
  selected = false,
  href,
  accountsHref,
  showSource = true,
  showCreatedAt = true,
  selection,
  countryName = null,
  countryFlagUrl = null,
}: AccountPlanCardProps): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');
  const locale = useLocale() as Locale;
  const presentation = ACCOUNT_PLAN_STATUS_PRESENTATION[plan.status];
  const identity = getAccountPlanIdentity(plan);

  // ── Contenu principal (indépendant du lien) ──────────────────────
  const content = (
    <div className="pointer-events-none relative z-10 flex min-h-40 flex-1 flex-col">
      {/* ═══ Bandeau coloré (status + pays) ═════════════════════════ */}
      <div
        className={cn('relative flex min-h-16 items-center gap-2 px-3 py-3', presentation.iconBg)}
      >
        {plan.countryCode ? <CountryLogo logoUrl={countryFlagUrl} className="size-9" /> : null}
        <div className="min-w-0 flex-1">
          <Badge variant="outline" className={cn('gap-1.5', presentation.badgeClassName)}>
            <HugeiconsIcon icon={presentation.icon} className="size-3 shrink-0" aria-hidden />
            {t(`statuses.${plan.status}`)}
          </Badge>
        </div>
        {/* Badge pays / supranational */}
        {plan.countryCode ? (
          <Badge variant="outline" className="shrink-0 gap-1.5">
            <CountryLogo logoUrl={countryFlagUrl} className="size-4" />
            {countryName ?? getLocalizedCountryName(plan.countryCode, locale, plan.countryCode)}
          </Badge>
        ) : (
          <Badge variant="outline" className="shrink-0 gap-1.5">
            <HugeiconsIcon icon={Globe02Icon} className="size-3 shrink-0" aria-hidden />
            {t('detail.supranational')}
          </Badge>
        )}
      </div>

      {/* ═══ Corps — nom + identité ═════════════════════════════════ */}
      <div className="flex flex-1 flex-col space-y-2.5 p-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold" title={plan.name}>
            {plan.name}
          </h3>
          <code
            className="text-muted-foreground mt-0.5 block truncate font-mono text-xs"
            title={identity}
          >
            {identity}
          </code>
        </div>

        {/* Source (optionnel) */}
        {showSource && plan.sourceReference ? (
          <p
            className="text-muted-foreground line-clamp-2 text-xs leading-relaxed"
            title={plan.sourceReference}
          >
            {plan.sourceReference}
          </p>
        ) : null}

        {/* Footer métadonnées */}
        <div className="border-border/70 mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <div className="text-muted-foreground flex min-w-0 items-center gap-1.5">
              <HugeiconsIcon icon={Calendar03Icon} className="size-3.5 shrink-0" aria-hidden />
              <DateDisplay value={plan.createdAt} locale={locale} variant="short" />
            </div>
            {plan.validatedAt ? (
              <div className="flex min-w-0 items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <HugeiconsIcon
                  icon={CheckmarkSquare02Icon}
                  className="size-3.5 shrink-0"
                  aria-hidden
                />
                <DateDisplay value={plan.validatedAt} locale={locale} variant="short" />
              </div>
            ) : null}
            {selected ? (
              <Badge variant="default" className="gap-1 text-[10px]">
                <HugeiconsIcon icon={Tick02Icon} className="size-3 shrink-0" aria-hidden />
                {t('detail.currentPlan')}
              </Badge>
            ) : null}
          </div>
          {accountsHref ? (
            <Link
              href={accountsHref}
              className="text-primary hover:text-primary/80 focus-visible:ring-ring pointer-events-auto relative z-20 inline-flex shrink-0 items-center gap-1 rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2"
              aria-label={t('table.actions.viewAccountsForPlan', { name: plan.name })}
            >
              <HugeiconsIcon icon={BookOpen01Icon} className="size-4" aria-hidden />
              {t('table.actions.viewAccounts')}
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                className="size-4 transition-transform group-hover/card:translate-x-0.5"
                aria-hidden
              />
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );

  // ── Wrapper (lien + sélection) ───────────────────────────────────
  return (
    <div className="min-w-0">
      <article
        className={cn(
          'group/card bg-card/20 border-border/70 hover:border-primary/40 hover:bg-card/40 relative isolate flex min-h-40 flex-col overflow-hidden rounded-sm border shadow-sm transition-colors',
          selected && 'border-primary ring-primary/30 ring-2',
        )}
      >
        {href ? (
          <Link
            href={href}
            aria-label={plan.name}
            className="focus-visible:ring-ring absolute inset-0 z-0 rounded-sm focus-visible:outline-none focus-visible:ring-2"
          />
        ) : null}
        {content}
      </article>

      {selection ? (
        <label
          className={cn(
            'mt-3 flex items-start gap-3 rounded-md border px-3 py-3 transition-colors',
            selection.disabled
              ? 'cursor-not-allowed opacity-60'
              : 'hover:border-primary/50 hover:bg-muted/40 cursor-pointer',
            selection.checked ? 'border-primary/40 bg-primary/5' : 'border-border',
          )}
        >
          <Checkbox
            checked={selection.checked}
            disabled={selection.disabled}
            aria-label={selection.label}
            className="mt-0.5 size-5"
            onCheckedChange={(checked) => selection.onCheckedChange(checked === true)}
          />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{selection.label}</span>
          </span>
        </label>
      ) : null}
    </div>
  );
}

AccountPlanCard.displayName = 'AccountPlanCard';

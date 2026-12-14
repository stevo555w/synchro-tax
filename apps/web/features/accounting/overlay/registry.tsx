/**
 * @module features/accounting/overlay/registry
 *
 * @description Registres ResourceOverlay du module Accounting. Ils associent
 * les ressources présentes sous les routes Accounting à leurs composants de
 * détail et, lorsque l'écriture est autorisée, à leurs formulaires.
 *
 * **Portées montées par les layouts** :
 *   - `accountingRegistry` — `/admin/accounting`, catalogue plateforme;
 *   - `accountingOrganizationRegistry` — `/o/:organizationId/accounting`,
 *     contexte de l'organisation active.
 *
 * **Ressource plans** — la clé est `plans` (le dernier segment de
 * `/accounting/plans`), et non `account-plans`. Le registre plateforme
 * expose le détail et le formulaire de plan; le registre organisationnel
 * expose seulement le détail et la sélection initiale. La sélection
 * pré-création d'organisation reste dans son parcours dédié et ne passe pas
 * par un troisième registre d'overlay.
 *
 * **Contrat ResourceOverlay** — chaque entrée suit le type partagé
 * `ResourceRegistry`; ses composants reçoivent les props génériques du
 * composant d'overlay. Les wrappers ci-dessous injectent le scope métier
 * requis par `AccountPlanDetails` et dirigent `form=validate` vers son
 * formulaire spécialisé.
 *
 * Dépend de :
 *   - `@/components/layout/resource-overlay` (`ResourceRegistry` et props);
 *   - `../categories/*` pour les détails/formulaires de catégories;
 *   - `../account-plans/*` pour l'administration des plans.
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/accounting/layout.tsx`;
 *   - `app/[locale]/(app)/o/[organizationId]/accounting/layout.tsx`.
 *
 * Les endpoints des plans restent sous `/v1/platform/ledger/...` et
 * `/v1/ledger/...`; leur code client est détenu par `features/accounting`.
 */

import type {
  ResourceDetailsProps,
  ResourceFormProps,
  ResourceRegistry,
} from '@/components/layout/resource-overlay';
import {
  AccountingCategoriesDetails,
  OrganizationAccountingCategoriesDetails,
} from '../categories/details';
import { AccountingCategoriesForm, OrganizationAccountingCategoriesForm } from '../categories/form';
import { AccountPlanDetails } from '../plans/details';
import { AccountPlanForm } from '../plans/form';
import { AccountPlanValidationForm } from '../plans/validation-form';
import { LedgerAccountDetails } from '@/features/ledger/accounts/details';
import { LedgerAccountForm } from '@/features/ledger/accounts/form';

/**
 * Injecte le scope plateforme dans le détail d'un plan.
 *
 * @param props Props génériques de `ResourceOverlay`.
 * @returns Le composant de détail configuré pour le catalogue plateforme,
 *   avec les sources, métadonnées de validation et actions d'administration.
 */
function PlatformAccountPlanDetails(props: ResourceDetailsProps): React.JSX.Element {
  return <AccountPlanDetails {...props} scope="platform" />;
}

/**
 * Injecte le scope plateforme dans le formulaire d'un plan.
 *
 * @param props Props du formulaire générique de `ResourceOverlay`.
 * @returns Le formulaire de création/édition ou, pour `form=validate`,
 *   le formulaire de validation dédié.
 */
function PlatformAccountPlanForm(props: ResourceFormProps): React.JSX.Element {
  if (props.formView === 'validate') {
    return <AccountPlanValidationForm {...props} />;
  }

  return <AccountPlanForm {...props} scope="platform" />;
}

/**
 * Injecte le scope organisation dans le détail d'un plan compatible.
 *
 * @param props Props génériques de `ResourceOverlay`.
 * @returns Le détail avec l'état du plan courant et, si l'organisation n'a
 *   pas encore de plan, l'action de sélection protégée par `accounting.write`.
 */
function OrganizationAccountPlanDetails(props: ResourceDetailsProps): React.JSX.Element {
  return <AccountPlanDetails {...props} scope="organization" />;
}

/** Injecte la portée plateforme dans le détail d'un compte du grand livre. */
function PlatformLedgerAccountDetails(props: ResourceDetailsProps): React.JSX.Element {
  return <LedgerAccountDetails {...props} scope="platform" />;
}

/** Injecte la portée plateforme dans le formulaire d'un compte global. */
function PlatformLedgerAccountForm(props: ResourceFormProps): React.JSX.Element {
  return <LedgerAccountForm {...props} scope="platform" />;
}

/** Injecte la portée organisation dans le détail d'un compte visible du tenant. */
function OrganizationLedgerAccountDetails(props: ResourceDetailsProps): React.JSX.Element {
  return <LedgerAccountDetails {...props} scope="organization" />;
}

/** Injecte la portée organisation dans le formulaire d'un compte auxiliaire. */
function OrganizationLedgerAccountForm(props: ResourceFormProps): React.JSX.Element {
  return <LedgerAccountForm {...props} scope="organization" />;
}

// ════════════════════════════════════════════════════════════════════════════
// REGISTRY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Registre plateforme des ressources Accounting.
 *
 * La ressource `plans` fournit détail et formulaire. Les catégories ont
 * leurs propres composants de détail et formulaire plateforme.
 */
export const accountingRegistry: ResourceRegistry = {
  categories: {
    labelKey: 'admin.reference.accountingCategories.singular',
    Details: AccountingCategoriesDetails,
    Form: AccountingCategoriesForm,
  },
  plans: {
    labelKey: 'admin.reference.accountPlans.singular',
    Details: PlatformAccountPlanDetails,
    Form: PlatformAccountPlanForm,
  },
  accounts: {
    labelKey: 'navigation.sidebar.referenceResources.ledgerAccounts.singular',
    Details: PlatformLedgerAccountDetails,
    Form: PlatformLedgerAccountForm,
  },
};

/**
 * Registre des ressources accessibles dans le contexte organisationnel.
 *
 * Les plans restent gérés par la plateforme; l'organisation peut consulter
 * les plans compatibles et effectuer leur affectation initiale. Aucun
 * formulaire de plan n'est exposé à cette portée.
 */
export const accountingOrganizationRegistry: ResourceRegistry = {
  categories: {
    labelKey: 'admin.reference.accountingCategories.singular',
    Details: OrganizationAccountingCategoriesDetails,
    Form: OrganizationAccountingCategoriesForm,
  },
  plans: {
    labelKey: 'admin.reference.accountPlans.singular',
    Details: OrganizationAccountPlanDetails,
  },
  accounts: {
    labelKey: 'navigation.sidebar.referenceResources.ledgerAccounts.singular',
    Details: OrganizationLedgerAccountDetails,
    Form: OrganizationLedgerAccountForm,
  },
};

/**
 * Registre étroit des références de plans ouvertes depuis une route
 * extérieure au module Accounting, dans le contexte d'une organisation.
 */
export const foreignAccountingOrganizationRegistry: ResourceRegistry = {
  plans: {
    labelKey: 'admin.reference.accountPlans.singular',
    Details: OrganizationAccountPlanDetails,
  },
};

/** Entrées étrangères permettant de référencer directement les comptes Ledger. */
export const foreignLedgerAccountRegistry: ResourceRegistry = {
  accounts: {
    labelKey: 'navigation.sidebar.referenceResources.ledgerAccounts.singular',
    Details: PlatformLedgerAccountDetails,
    Form: PlatformLedgerAccountForm,
  },
};

/** Entrées étrangères limitées aux comptes accessibles par l'organisation. */
export const foreignLedgerOrganizationAccountRegistry: ResourceRegistry = {
  accounts: {
    labelKey: 'navigation.sidebar.referenceResources.ledgerAccounts.singular',
    Details: OrganizationLedgerAccountDetails,
    Form: OrganizationLedgerAccountForm,
  },
};

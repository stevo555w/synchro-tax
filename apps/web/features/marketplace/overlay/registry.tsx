/**
 * Registres des ressources Marketplace prises en charge par l'overlay partagé.
 *
 * Le registre plateforme centralise les définitions d'attributs, les
 * catégories globales, les types produits globaux et la fiche de curation
 * des organisations publiées. Les identifiants des types produits sont
 * leurs codes stables, transmis au composant Details via
 * `ResourceDetailsProps.id`.
 * L'espace organisationnel ne peut ni créer ni gérer les définitions
 * globales; il dispose uniquement des catégories de son organisation.
 *
 * Dépend de :
 *   - `CategoryDetails`, `CategoryForm` et `OrganizationCategoryDetails` ;
 *   - `AttributeDefinitionDetails` et `AttributeDefinitionForm` pour les définitions globales ;
 *   - `ProductTypeDetails` et `ProductTypeForm` pour administrer les types ;
 *   - `PublishedMarketplaceDetails` pour la curation des organisations ;
 *   - `ResourceRegistry` pour le contrat de l'overlay.
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/marketplace/layout.tsx` ;
 *   - le layout Marketplace organisationnel.
 */

import type { ResourceRegistry } from '@/components/layout/resource-overlay';

import { AttributeDefinitionDetails } from '../attributes/details';
import { AttributeDefinitionForm } from '../attributes/form';
import { CategoryDetails, OrganizationCategoryDetails } from '../categories/details';
import { CategoryForm } from '../categories/form';
import { ProductTypeDetails } from '../product-types/details';
import { ProductTypeForm } from '../product-types/form';
import { PublishedMarketplaceDetails } from '../components/details';
import { OrganizationForm } from '@/features/organizations/components/form';

/** Fiche et formulaire des définitions d'attributs partagés par scope. */
export const marketplaceAttributesRegistry: ResourceRegistry = {
  attributes: {
    labelKey: 'marketplace.attributes.singular',
    Details: AttributeDefinitionDetails,
    Form: AttributeDefinitionForm,
  },
};

/** Fiches et formulaires disponibles dans l'administration globale Marketplace. */
export const marketplaceGlobalRegistry: ResourceRegistry = {
  ...marketplaceAttributesRegistry,
  categories: {
    labelKey: 'marketplace.categories.singular',
    Details: CategoryDetails,
    Form: CategoryForm,
  },
  'product-types': {
    labelKey: 'marketplace.productTypes.singular',
    Details: ProductTypeDetails,
    Form: ProductTypeForm,
  },
  published: {
    labelKey: 'admin.organizationAudits.organizations.singular',
    Details: PublishedMarketplaceDetails,
    Form: OrganizationForm,
  },
};

/** Ressources consultables depuis l'espace Marketplace d'une organisation. */
export const marketplaceOrganizationRegistry: ResourceRegistry = {
  categories: {
    labelKey: 'marketplace.categories.singular',
    Details: OrganizationCategoryDetails,
  },
};

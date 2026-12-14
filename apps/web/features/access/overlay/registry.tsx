/**
 * Registry des ressources Access Control pour l’overlay partagé.
 *
 * Les composants enregistrés implémentent les fiches et formulaires métier
 * de chaque ressource et empêchent le fallback générique de l’overlay.
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/access/layout.tsx`.
 */

import type { ResourceRegistry } from '@/components/layout/resource-overlay';

import { PermissionsDetails } from '../permissions/details';
import { PermissionsForm } from '../permissions/form';
import { GrantsDetails } from '../grants/details';
import { GrantsForm } from '../grants/form';
import { RolesDetails } from '../roles/details';
import { RolesForm } from '../roles/form';

/** Correspondance route ressource → label et composants d’overlay. */
export const accessControlRegistry: ResourceRegistry = {
  permissions: {
    labelKey: 'admin.accessControl.resources.permissions.singular',
    Details: PermissionsDetails,
    Form: PermissionsForm,
  },
  roles: {
    labelKey: 'admin.accessControl.resources.roles.singular',
    Details: RolesDetails,
    Form: RolesForm,
  },
  grants: {
    labelKey: 'admin.accessControl.resources.grants.singular',
    Details: GrantsDetails,
    Form: GrantsForm,
  },
};

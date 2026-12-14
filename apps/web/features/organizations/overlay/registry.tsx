/**
 * Registre des ressources affichées dans l'overlay d'administration des
 * organisations.
 *
 * Les détails restent en lecture seule. La curation Marketplace utilise
 * des formulaires dédiés dans l'overlay; les ressources scoppées gardent
 * leurs routes de consultation.
 */

import type { ResourceRegistry } from '@/components/layout/resource-overlay';

import { OrganizationDetails } from '../components/details';
import { OrganizationForm } from '../components/form';
import { OrganizationAuthorityDetails } from '../authorities/details';
import { OrganizationAuthorityForm } from '../authorities/form';
import { OrganizationFiscalYearDetails } from '../fiscal-years/details';
import { OrganizationGrantDetails } from '../grants/details';
import { OrganizationIdentifierDetails } from '../identifiers/details';
import { OrganizationInvitationDetails } from '../invitations/details';
import { OrganizationMembershipDetails } from '../memberships/details';
import { OrganizationVerificationDetails } from '../verifications/details';

/** Correspondance des routes organisationnelles → fiches de consultation. */
export const organizationsRegistry: ResourceRegistry = {
  organizations: {
    labelKey: 'admin.organizationAudits.organizations.singular',
    Details: OrganizationDetails,
    Form: OrganizationForm,
    allowCreate: false,
  },
  authorities: {
    labelKey: 'admin.organizationAudits.authorities.title',
    Details: OrganizationAuthorityDetails,
    Form: OrganizationAuthorityForm,
    descriptions: { view: '', create: '' },
    allowCreate: true,
  },
  identifiers: {
    labelKey: 'admin.organizationAudits.identifiers.title',
    Details: OrganizationIdentifierDetails,
    descriptions: { view: '' },
    allowCreate: false,
  },
  memberships: {
    labelKey: 'admin.organizationAudits.memberships.title',
    Details: OrganizationMembershipDetails,
    descriptions: { view: '' },
    allowCreate: false,
  },
  invitations: {
    labelKey: 'admin.organizationAudits.invitations.title',
    Details: OrganizationInvitationDetails,
    descriptions: { view: '' },
    allowCreate: false,
  },
  'fiscal-years': {
    labelKey: 'admin.organizationAudits.fiscalYears.title',
    Details: OrganizationFiscalYearDetails,
    descriptions: { view: '' },
    allowCreate: false,
  },
  grants: {
    labelKey: 'admin.organizationAudits.grants.title',
    Details: OrganizationGrantDetails,
    descriptions: { view: '' },
    allowCreate: false,
  },
  verifications: {
    labelKey: 'admin.organizationAudits.verifications.title',
    Details: OrganizationVerificationDetails,
    descriptions: { view: '' },
    allowCreate: false,
  },
};

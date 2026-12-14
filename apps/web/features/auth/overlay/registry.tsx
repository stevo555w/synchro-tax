/**
 * Registre central des ressources d’authentification exposées dans les
 * overlays d’administration des utilisateurs.
 *
 * Les détails et formulaires restent dans leurs features respectives;
 * ce fichier est l’unique point d’enregistrement Auth. Les sessions et
 * consentements sont consultables dans le contexte d’un utilisateur et
 * n’autorisent ni création ni modification depuis cet overlay.
 *
 * Utilisé par le layout `/admin/users`, qui couvre les listes et les pages
 * scoppées `/admin/users/{userId}/sessions` et
 * `/admin/users/{userId}/consents`.
 */

import type { ResourceRegistry } from '@/components/layout/resource-overlay';

import { UserConsentDetails } from '../consents/detail';
import { UserSessionDetails } from '../sessions/detail';
import { UsersDetails } from '../users/details';
import { UsersForm } from '../users/form';

/** Correspondance route Auth → libellé et composants d’overlay métier. */
export const authRegistry: ResourceRegistry = {
  users: {
    labelKey: 'auth.platformUsers.table.singular',
    Details: UsersDetails,
    Form: UsersForm,
    allowCreate: false,
  },
  sessions: {
    labelKey: 'auth.userAdministration.sessions.singular',
    Details: UserSessionDetails,
    allowCreate: false,
  },
  consents: {
    labelKey: 'auth.userAdministration.consents.singular',
    Details: UserConsentDetails,
    allowCreate: false,
  },
};

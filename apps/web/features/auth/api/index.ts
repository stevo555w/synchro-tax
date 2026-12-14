/**
 * Entrée des façades auth et plateforme.
 *
 * `authApi` regroupe l'authentification et le self-service du compte courant.
 * `platformApi` contient les opérations d'administration globale, qui
 * disposent de leurs propres routes et permissions backend.
 */
export { authApi, type AuthApi, type MyOrganization, type OAuthAuthorizeOptions } from './api';
export { devicesApi, type DevicesApi } from '../devices/api';
export { mfaFactorsApi, type MfaFactorsApi } from '../mfa-factors/api';
export { oauthApi, type OAuthApi } from '../oauth/api';
export { userConsentsApi, type UserConsentsApi } from '../consents/api';
export { userSessionsApi, type UserSessionsApi } from '../sessions/api';
export { platformUsersApi, type PlatformUsersApi } from '../users/api';

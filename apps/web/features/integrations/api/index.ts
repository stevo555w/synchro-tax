/**
 * Façade HTTP prévue pour les ressources d’intégration.
 *
 * État actuel : aucun appel ne doit être branché ici tant que les contrôleurs ne sont pas
 * activés et que leurs permissions/portées n’ont pas été alignées. Les contrats proposés sont
 * décrits dans `apps/api/src/features/integrations/README.md`.
 *
 * Méthodes à ajouter à l’activation :
 *
 * Plateforme (`platform.manage_integrations`) :
 * - providers: list({ limit, cursor }), get(providerId), create(dto), update(providerId, dto),
 *   disable(providerId);
 * - capabilityTypes: list({ limit, cursor }), get(code), create(dto), update(code, dto),
 *   disable(code);
 * - connections: list(providerId, { limit, cursor }), get(providerId, connectionId),
 *   create(providerId, dto), update(providerId, connectionId, dto), disable(...);
 * - plans: list(providerId, { limit, cursor }), get(providerId, planId), create(...), update(...),
 *   disable(...);
 * - capabilities: list(providerId, connectionId, { limit, cursor }),
 *   get(providerId, connectionId, capabilityId), create(...), update(...), disable(...);
 * - health: get(providerId, connectionId, capabilityId) — lecture seule;
 * - routes: list({ scope, countryCode, limit, cursor }), get(routeId), create(dto), update(...),
 *   disable(routeId);
 * - exchanges/inboundEvents: list par connexion et get par identifiant — journaux en lecture seule.
 *
 * Organisation (`integrations.manage`) :
 * - routes: list(organizationId, ...), get(organizationId, routeId), create/update/disable
 *   uniquement pour `route_scope=organization`;
 * - subscriptions: list(organizationId, ...), get(organizationId, subscriptionId),
 *   subscribe(organizationId, dto), update(...), cancel(...).
 *
 * Toutes les listes utilisent `limit`/`cursor`; mutations en création utilisent une clé
 * `Idempotency-Key`. Les secrets ne sont jamais renvoyés. Les fonctions HTTP doivent déléguer
 * à `lib/api/client.ts`, propager les erreurs RFC 9457 et ne contenir aucune règle métier.
 */

/** Marqueur temporaire : aucune API d’intégration n’est encore exposée au frontend. */
export function notImplemented(): never {
  throw new Error(
    'Integration API is not enabled. See apps/api/src/features/integrations/README.md.',
  );
}

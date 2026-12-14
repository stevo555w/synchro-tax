/**
 * Contrat futur des hooks TanStack Query d’intégration.
 *
 * État actuel : les contrôleurs ne sont pas enregistrés, donc ne créer aucune query/mutation qui
 * simule des données ou un succès. Voir `apps/api/src/features/integrations/README.md` pour les
 * routes, les permissions et la classification des ressources.
 *
 * Hooks de lecture à ajouter lorsque l’API sera activée :
 * - `useIntegrationProviders`, `useIntegrationProvider`;
 * - `useIntegrationCapabilityTypes`, `useIntegrationCapabilityType`;
 * - `useIntegrationConnections(providerId)`, `useIntegrationConnection(providerId, connectionId)`;
 * - `useIntegrationPlans(providerId)`, `useIntegrationPlan(providerId, planId)`;
 * - `useIntegrationCapabilities(providerId, connectionId)`,
 *   `useIntegrationCapability(providerId, connectionId, capabilityId)`;
 * - `useIntegrationHealth(providerId, connectionId, capabilityId)`;
 * - `useIntegrationRoutes(scope, parentId)`;
 * - `useIntegrationExchanges(providerId, connectionId)` et
 *   `useIntegrationInboundEvents(providerId, connectionId)`;
 * - `useIntegrationSubscriptions(organizationId)` et
 *   `useIntegrationSubscription(organizationId, subscriptionId)`.
 *
 * Mutations prévues : create/update/disable pour les référentiels plateforme modifiables,
 * subscribe/update/cancel pour les abonnements, et mutations des seules routes organisationnelles.
 * La santé et les journaux sont en lecture seule; les payloads d’événements doivent être masqués.
 *
 * Les query keys doivent intégrer la portée et tous les IDs parents. Après mutation, invalider
 * uniquement la ressource et ses vues parentes/enfants affectées; ne jamais partager le cache
 * plateforme avec le cache organisation. Une query ne doit pas démarrer sans ses IDs requis.
 */

/** Marqueur temporaire : les hooks sont en attente de l’activation du contrat backend. */
export function notImplemented(): never {
  throw new Error(
    'Integration hooks are not enabled. See apps/api/src/features/integrations/README.md.',
  );
}

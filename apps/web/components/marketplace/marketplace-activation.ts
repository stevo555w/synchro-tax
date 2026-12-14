export const MARKETPLACE_ACTIVATION_EVENT = 'guc:marketplace:activate';

export function requestMarketplaceActivation(organizationId: string): void {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(
    new CustomEvent<{ organizationId: string }>(MARKETPLACE_ACTIVATION_EVENT, {
      detail: { organizationId },
    }),
  );
}

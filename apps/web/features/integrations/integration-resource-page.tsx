import { getTranslations } from 'next-intl/server';

import {
  IntegrationResourcePlaceholder,
  type IntegrationResourcePlaceholderProps,
} from '@/components/layout/integration-resource-placeholder';

type IntegrationScope = 'platform' | 'organization';
type ResourceKey =
  | 'integrationProviders'
  | 'integrationCapabilityTypes'
  | 'integrationConnections'
  | 'integrationCapabilities'
  | 'integrationHealth'
  | 'integrationExchanges'
  | 'integrationInboundEvents'
  | 'integrationPlans'
  | 'integrationSubscriptions';

const RESOURCE_TRANSLATIONS: Record<ResourceKey, [ResourceKey, `${ResourceKey}Description`]> = {
  integrationProviders: ['integrationProviders', 'integrationProvidersDescription'],
  integrationCapabilityTypes: [
    'integrationCapabilityTypes',
    'integrationCapabilityTypesDescription',
  ],
  integrationConnections: ['integrationConnections', 'integrationConnectionsDescription'],
  integrationCapabilities: ['integrationCapabilities', 'integrationCapabilitiesDescription'],
  integrationHealth: ['integrationHealth', 'integrationHealthDescription'],
  integrationExchanges: ['integrationExchanges', 'integrationExchangesDescription'],
  integrationInboundEvents: ['integrationInboundEvents', 'integrationInboundEventsDescription'],
  integrationPlans: ['integrationPlans', 'integrationPlansDescription'],
  integrationSubscriptions: ['integrationSubscriptions', 'integrationSubscriptionsDescription'],
};

export async function IntegrationResourceByKey({
  resource,
  ...props
}: Omit<
  IntegrationResourcePlaceholderProps,
  'title' | 'description' | 'scope' | 'statusLabel' | 'statusDescription' | 'identifier'
> & {
  resource: ResourceKey;
  scope: IntegrationScope;
  identifier?: string;
}) {
  const nav = await getTranslations('navigation.sidebar');
  const [titleKey, descriptionKey] = RESOURCE_TRANSLATIONS[resource];

  return (
    <IntegrationResourcePage
      {...props}
      title={nav(titleKey)}
      description={nav(descriptionKey)}
      scope={props.scope}
      identifier={props.identifier}
    />
  );
}

export async function IntegrationResourcePage(
  props: Omit<
    IntegrationResourcePlaceholderProps,
    'scope' | 'statusLabel' | 'statusDescription' | 'identifier'
  > & {
    scope: IntegrationScope;
    identifier?: string;
  },
) {
  const t = await getTranslations('common.integrationPlaceholder');
  const { scope, identifier, ...placeholderProps } = props;

  return (
    <IntegrationResourcePlaceholder
      {...placeholderProps}
      scope={t(scope === 'platform' ? 'platformScope' : 'organizationScope')}
      statusLabel={t('status')}
      statusDescription={t('description')}
      identifier={
        identifier
          ? {
              label: t('identifier'),
              value: identifier,
            }
          : undefined
      }
    />
  );
}

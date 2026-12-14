/**
 * Rôle : gérer la visibilité Marketplace de l'organisation. La publication
 * initiale passe par le dialogue guidé; la dépublication reste disponible ici.
 */

'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import type { OrganizationResponse } from '@workspace/contracts';

import { DetailField } from '@/components/common/detail-field';
import { FormAlert } from '@/components/form/form-alert';
import { FormSubmitButton } from '@/components/form/form-submit-button';
import { MarketplaceActivationButton } from '@/components/marketplace/marketplace-activation-button';
import {
  useOrganization,
  useUnpublishOrganizationMarketplace,
} from '@/features/organizations/hooks';
import { toApiError } from '@/lib/api/errors';

export default function MarketplaceSettingsPage() {
  const t = useTranslations('organizations.marketplaceActivation');
  const { organizationId } = useParams<{ organizationId: string }>();
  const queryClient = useQueryClient();
  const organizationQuery = useOrganization(organizationId);
  const publication = useUnpublishOrganizationMarketplace({
    onSuccess: (result) => {
      queryClient.setQueryData<OrganizationResponse>(
        ['organizations', 'detail', organizationId],
        (current) =>
          current
            ? {
                ...current,
                slug: result.slug,
                isMarketplacePublic: result.isMarketplacePublic,
                isFeatured: result.isFeatured,
                sortOrder: result.sortOrder,
                marketplacePublishedAt: result.marketplacePublishedAt,
              }
            : current,
      );
    },
  });

  if (organizationQuery.isPending) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-10" role="status">
        Chargement des paramètres marketplace…
      </div>
    );
  }

  if (organizationQuery.error || !organizationQuery.data) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-10">
        <FormAlert
          alert={
            organizationQuery.error
              ? toApiError(organizationQuery.error)
              : 'Organisation introuvable.'
          }
        />
      </div>
    );
  }

  const organization = organizationQuery.data;
  const isPublished = organization.isMarketplacePublic;
  return (
    <div className="container mx-auto max-w-2xl px-4 py-10">
      <h1 className="mb-2 text-2xl font-bold">Marketplace</h1>
      <p className="text-muted-foreground mb-6 text-sm">
        La curation éditoriale reste réservée à l’équipe plateforme.
      </p>

      {isPublished ? (
        <div className="space-y-5">
          <label className="block">
            <span className="text-sm font-medium">Slug public</span>
            <input
              type="text"
              value={organization.slug ?? ''}
              readOnly
              className="bg-muted/40 mt-1 w-full rounded-md border p-2"
            />
            <span className="text-muted-foreground mt-1 block text-xs">
              Dépubliez d’abord l’organisation pour modifier son slug.
            </span>
          </label>

          <dl className="space-y-4 rounded-md border p-4 text-sm">
            <DetailField label="Mise en avant" value={organization.isFeatured ? 'Oui' : 'Non'} />
            <DetailField label="Ordre de tri" value={organization.sortOrder} />
          </dl>

          <FormAlert alert={publication.error ? toApiError(publication.error) : null} />
          <FormSubmitButton
            type="button"
            isPending={publication.isPending}
            pendingLabel="Mise à jour…"
            onClick={() => publication.mutate({ id: organizationId })}
            className="h-auto rounded-md px-4 py-2 text-sm"
          >
            Dépublier
          </FormSubmitButton>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-dashed p-5">
          <p className="text-muted-foreground text-sm">{t('homeSetupDescription')}</p>
          <MarketplaceActivationButton organizationId={organizationId}>
            {t('openActivation')}
          </MarketplaceActivationButton>
        </div>
      )}
    </div>
  );
}

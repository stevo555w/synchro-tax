'use client';

/**
 * État de transition des identités OAuth d’un compte précis.
 *
 * Next.js affiche ce composant pendant la navigation vers
 * `/admin/users/{id}/oauth-identities`, avant le chargement du profil et de son
 * historique. Les erreurs et le chargement après l’hydratation restent
 * gérés dans `oauth-identities/page.tsx`. Les libellés viennent de
 * `auth.userAdministration.loading.oauthIdentities`.
 *
 * Dépend de `useTranslations`, `PageContainer` et `LoadingState`.
 */
import { useTranslations } from 'next-intl';

import { PageContainer } from '@/components/layout/page-container';
import { LoadingState } from '@/components/layout/loading-state';

/**
 * Présente le chargement de la route scoppée au compte.
 *
 * @returns Conteneur admin avec un état de chargement localisé.
 */
export default function UserConsentsLoading() {
  const t = useTranslations('auth.userAdministration.loading.oauthIdentities');

  return (
    <PageContainer as="main" size="wide">
      <LoadingState variant="centered" label={t('title')} description={t('description')} />
    </PageContainer>
  );
}

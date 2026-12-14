'use client';

/**
 * État de transition de la page des sessions d’un compte.
 *
 * Next.js affiche ce composant pendant la navigation vers
 * `/admin/users/{id}/sessions`, avant le chargement du compte et de ses
 * sessions. Les erreurs et le chargement après l’hydratation restent gérés
 * dans `sessions/page.tsx`. Les libellés viennent de
 * `auth.userAdministration.loading.sessions`.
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
export default function UserSessionsLoading() {
  const t = useTranslations('auth.userAdministration.loading.sessions');

  return (
    <PageContainer as="main" size="wide">
      <LoadingState variant="centered" label={t('title')} description={t('description')} />
    </PageContainer>
  );
}

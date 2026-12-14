'use client';

/**
 * État de transition de la page des permissions d’un compte.
 *
 * Next.js affiche ce composant pendant la navigation vers
 * `/admin/users/{id}/permissions`, avant la résolution des rôles et de leurs
 * permissions. Les erreurs et le chargement après l’hydratation restent
 * gérés dans `permissions/page.tsx`.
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
export default function UserPermissionsLoading() {
  const t = useTranslations('auth.userAdministration.loading.permissions');

  return (
    <PageContainer as="main" size="wide">
      <LoadingState variant="centered" label={t('title')} description={t('description')} />
    </PageContainer>
  );
}

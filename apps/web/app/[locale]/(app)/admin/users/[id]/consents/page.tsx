'use client';

/**
 * Page scoppée des consentements d’un compte plateforme.
 *
 * La route et la liste en cartes sont regroupées dans ce fichier. Le layout
 * Auth monte l’overlay de détail depuis le registre central. Chaque requête
 * porte l’identifiant du compte; le client n’interroge jamais une liste
 * globale de consentements.
 *
 * La liste utilise le contrat OpenAPI `PlatformUsersControllerListUserConsentsResponse`.
 * Elle présente les versions et dates dans des cartes accessibles, et ouvre
 * le détail d’un type dans l’overlay de la même route. Le détail relit le
 * consentement depuis le résultat scoppé du compte parent.
 *
 * Les états de chargement et d’erreur sont prioritaires sur l’en-tête afin
 * de ne pas afficher de nom provisoire. Une réponse vide reste distincte
 * d’une erreur réseau.
 *
 * Dépend de :
 *   - `react` (`Suspense`, `use`, `useMemo`)
 *   - `next/navigation` (`notFound`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@workspace/contracts` (réponse plateforme générée depuis OpenAPI)
 *   - `@hugeicons/core-free-icons` (`File02Icon`, `Shield01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`, `PageHeaderValue`)
 *   - `@/components/layout/route-loading-state` (`LoadingState`)
 *   - `@/features/auth/hooks/platform/use-users` (`useAdminUserConsents`)
 *   - `@/features/auth/hooks/platform/use-users` (`usePlatformUser`)
 *   - `@/features/auth/users/user-picker` (`UserPicker`)
 *
 * Contrat backend : `GET /v1/platform/users/{id}/consents`; autorisation,
 * existence et filtrage du propriétaire restent vérifiés côté API.
 *
 * Utilisé par la route `/admin/users/{userId}/consents`.
 */

import { use } from 'react';
import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { File02Icon, Shield01Icon } from '@hugeicons/core-free-icons';

import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { ConsentCard } from '@/features/auth/consents/consent-card';
import { useAdminUserConsents } from '@/features/auth/hooks/platform/use-users';
import { usePlatformUser } from '@/features/auth/hooks/platform/use-users';
import { UserPicker } from '@/features/auth/users/user-picker';
import { setOverlayTarget } from '@/lib/constants/routes';

/** Paramètres asynchrones de la route dynamique Next.js. */
interface PageProps {
  /** UUID du compte utilisateur dans le segment `[id]`. */
  params: Promise<{ id: string }>;
}

/**
 * Vérifie la forme UUID avant de lancer les requêtes de page.
 *
 * @param id Segment utilisateur reçu dans l’URL.
 * @returns `true` si l’identifiant respecte le format attendu par l’API.
 */
function isUserId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

/**
 * Affiche la page scoppée des consentements; le layout Auth monte l’overlay.
 *
 * @param props Paramètres asynchrones de la route.
 * @returns Page scoppée ou 404 si le segment utilisateur est mal formé.
 */
export default function ScopedUserConsentsPage({ params }: PageProps) {
  const { id } = use(params);
  if (!isUserId(id)) notFound();

  return <AdminUserConsentsPage userId={id} />;
}

/**
 * Charge et présente les cartes de consentements d’un seul utilisateur.
 *
 * @param props Identifiant parent utilisé par les requêtes API.
 * @returns Chargement, erreur récupérable, état vide ou liste de cartes.
 */
function AdminUserConsentsPage({ userId }: { userId: string }) {
  const t = useTranslations('auth.userAdministration.consents');
  const tLoading = useTranslations('auth.userAdministration.loading.consents');
  const user = usePlatformUser(userId);
  const consents = useAdminUserConsents(userId);

  if (user.isError || consents.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={user.error ?? consents.error}
          onRetry={() => {
            void user.refetch();
            void consents.refetch();
          }}
          isPending={user.isFetching || consents.isFetching}
          variant="inline"
        />
      </PageContainer>
    );
  }

  if (user.isPending || consents.isPending) {
    return (
      <PageContainer as="main" size="wide">
        <LoadingState
          variant="centered"
          label={tLoading('title')}
          description={tLoading('description')}
        />
      </PageContainer>
    );
  }

  const items = consents.data.items;

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={Shield01Icon}
        title={t.rich('title', {
          name: user.data.fullName,
          userName: (chunks) => <PageHeaderValue>{chunks}</PageHeaderValue>,
        })}
        description={t('description')}
        badges={[{ label: t('count', { count: items.length }) }]}
        actions={<UserPicker userId={userId} mode="consents" compact />}
        className="mb-6"
      />
      {items.length === 0 ? (
        <EmptyState
          icon={File02Icon}
          title={t('empty.title')}
          description={t('empty.description')}
          className="bg-card min-h-56 w-full max-w-none rounded-xl border border-dashed"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <ConsentCard
              key={item.consent}
              item={item}
              onViewDetails={() => setOverlayTarget({ mode: 'view', id: item.consent })}
            />
          ))}
        </div>
      )}
    </PageContainer>
  );
}

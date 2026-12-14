'use client';

/**
 * @module admin/users/[id]/sessions/page
 * @description Page scoppée des sessions d’un compte plateforme.
 *
 * Cette page porte le contenu de la route et son chargement client. Le
 * layout Auth monte l’overlay de détail depuis le registre central. La
 * liste reste limitée à l’identifiant utilisateur de la route; elle
 * n’expose jamais les secrets de session.
 *
 * Le compte et ses sessions sont chargés en parallèle via les hooks
 * TanStack Query. Une erreur de l’une des requêtes remplace la page par un
 * état récupérable; un titre de compte provisoire n’est jamais affiché.
 * L’horloge locale est initialisée après l’hydratation pour éviter les
 * différences serveur/client et rafraîchir le statut d’expiration.
 *
 * L’overlay est ancré sur `/admin/users/{userId}/sessions`; le layout
 * extrait l’identifiant utilisateur comme parent pour relire la session
 * dans son périmètre.
 *
 * Dépend de :
 *   - `react` (`Suspense`, `use`, `useEffect`, `useState`)
 *   - `next/navigation` (`notFound`)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`LaptopIcon`, `Shield01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`, `PageHeaderValue`)
 *   - `@/components/layout/route-loading-state` (`LoadingState`)
 *   - `@/features/auth/hooks/platform/use-users` (`usePlatformUser` , `useUserSessions)
 *   - `@/features/auth/sessions/table/table` (`AdminUserSessionsTable`)
 *   - `@/features/auth/users/user-picker` (`UserPicker`)
 *   - `@/lib/constants/routes` (`setOverlayTarget`)
 *
 * Contrats backend : opérations de lecture de sessions plateforme générées
 * depuis OpenAPI (`PlatformUsersController_listSessions` et
 * `PlatformUsersController_getSession`). L’autorisation et le périmètre du
 * compte sont appliqués par l’API; le client ne reconstruit pas ces DTO.
 *
 * Utilisé par la route `/admin/users/{userId}/sessions`.
 */

import { use, useEffect, useRef, useState } from 'react';
import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { LaptopIcon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { useUserSessions } from '@/features/auth/hooks/platform/use-users';
import { usePlatformUser } from '@/features/auth/hooks/platform/use-users';
import { AdminUserSessionsTable } from '@/features/auth/sessions/table/table';
import { UserPicker } from '@/features/auth/users/user-picker';
import { setOverlayTarget } from '@/lib/constants/routes';
import { Button } from '@workspace/ui/components/button';

/** Props Next.js de la route; les paramètres suivent le contrat async Next. */
interface PageProps {
  /** Paramètres dynamiques fournis sous forme de promesse par Next.js. */
  params: Promise<{ id: string }>;
}

/**
 * Valide la forme de l’identifiant avant toute requête réseau.
 *
 * @param id Segment utilisateur de la route.
 * @returns `true` uniquement pour un UUID canonique accepté par l’API.
 */
function isUserId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

/**
 * Rend la page scoppée des sessions; le layout Auth monte l’overlay.
 *
 * @param props Paramètres asynchrones contenant l’identifiant du compte.
 * @returns Page scoppée, état transitoire géré par `loading.tsx` ou 404 si
 *   le paramètre d’URL n’est pas un UUID.
 */
export default function UserSessionsPage({ params }: PageProps) {
  const { id } = use(params);
  if (!isUserId(id)) notFound();

  return <SessionsView userId={id} />;
}

/**
 * Charge et présente les sessions d’un compte précis.
 *
 * @param props Identifiant du compte utilisé pour les deux requêtes scoppées.
 * @returns État d’erreur, chargement, page complète ou table vide.
 */
function SessionsView({ userId }: { userId: string }) {
  const t = useTranslations('auth.userAdministration.sessions');
  const tLoading = useTranslations('auth.userAdministration.loading.sessions');
  const [includeRevoked, setIncludeRevoked] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const hasScrolledToTableRef = useRef(false);

  const user = usePlatformUser(userId);
  const sessions = useUserSessions(userId, {
    includeRevoked: String(includeRevoked),
  });

  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    updateTime();
    const intervalId = window.setInterval(updateTime, 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (
      user.isPending ||
      sessions.isPending ||
      user.isError ||
      sessions.isError ||
      hasScrolledToTableRef.current
    ) {
      return;
    }

    hasScrolledToTableRef.current = true;
    window.requestAnimationFrame(() => {
      tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [sessions.isError, sessions.isPending, user.isError, user.isPending]);

  if (user.isError || sessions.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={user.error ?? sessions.error}
          onRetry={() => {
            void user.refetch();
            void sessions.refetch();
          }}
          isPending={user.isFetching || sessions.isFetching}
          variant="inline"
        />
      </PageContainer>
    );
  }

  if (user.isPending || sessions.isPending) {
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

  const sessionRows = sessions.data ?? [];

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
        badges={[{ label: t('count', { count: sessionRows.length }) }]}
        actions={<UserPicker userId={userId} mode="sessions" compact />}
        className="mb-6"
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <HugeiconsIcon icon={LaptopIcon} className="size-4" aria-hidden />
          <span>{t('tableDescription')}</span>
        </div>
        <Button
          type="button"
          variant={includeRevoked ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => {
            setIncludeRevoked((value) => !value);
            tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        >
          {includeRevoked ? t('actions.hideHistory') : t('actions.showHistory')}
        </Button>
      </div>

      <div ref={tableRef} className="scroll-mt-6">
        <AdminUserSessionsTable
          userId={userId}
          data={sessionRows}
          now={now}
          onRowClick={(session) => setOverlayTarget({ mode: 'view', id: session.id })}
          actions={{
            onViewDetails: (session) => setOverlayTarget({ mode: 'view', id: session.id }),
          }}
          emptyTitle={t('empty.title')}
          emptyDescription={t('empty.description')}
          skeletonRows={5}
        />
      </div>
    </PageContainer>
  );
}

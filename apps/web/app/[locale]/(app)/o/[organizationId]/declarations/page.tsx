import { getTranslations } from 'next-intl/server';
import { ModuleIndex } from '@/components/layout/module-index';
import { PageContainer } from '@/components/layout/page-container';
import {
  listDeclarationCases,
  listOrganizationDeclarationEvents,
  listOrganizationDeclarationReviewFlags,
} from '@/features/declarations/declaration-cases/api';
import { orgPaths } from '@/lib/constants/routes';

export default async function DeclarationsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const [t, cases, events, flags] = await Promise.all([
    getTranslations('navigation.sidebar'),
    listDeclarationCases(organizationId, { limit: 200 }),
    listOrganizationDeclarationEvents(organizationId, 100),
    listOrganizationDeclarationReviewFlags(organizationId, true),
  ]);
  const org = orgPaths(organizationId);

  return (
    <PageContainer as="main" size="wide">
      <section className="mb-8 grid gap-4 sm:grid-cols-3">
        <Indicator
          label="Dossiers chargés"
          value={`${cases.items.length}${cases.nextCursor ? '+' : ''}`}
          detail="Première page, limite 200"
        />
        <Indicator
          label="Événements récupérés"
          value={String(events.length)}
          detail="Historique récent · maximum 100"
        />
        <Indicator
          label="Alertes ouvertes"
          value={String(flags.length)}
          detail="Résultats API · maximum 100"
        />
      </section>
      <ModuleIndex
        title={t('declarations')}
        links={[
          { label: t('cases'), href: org.declarationCases },
          { label: 'Historique des déclarations', href: `${org.declarations}/declaration-events` },
          { label: 'Alertes de revue', href: `${org.declarations}/declaration-review-flags` },
        ]}
      />
    </PageContainer>
  );
}

function Indicator({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <article className="bg-card rounded-xl border p-5">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-muted-foreground mt-1 text-xs">{detail}</p>
    </article>
  );
}

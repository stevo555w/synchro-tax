import { ArrowRight, Activity, BookOpenCheck, PlugZap, ShieldCheck } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { Card, CardContent } from '@workspace/ui/components/card';

const tutorials = [
  {
    number: '01',
    icon: PlugZap,
    title: { en: 'Start with providers', fr: 'Commencer par les fournisseurs' },
    description: {
      en: 'A provider represents an external service available to GUC. Review the provider catalog before configuring its connections.',
      fr: 'Un fournisseur représente un service externe disponible dans GUC. Consultez le catalogue avant de configurer ses connexions.',
    },
    link: adminPaths.integrationProviders,
    linkLabel: { en: 'Open providers', fr: 'Voir les fournisseurs' },
  },
  {
    number: '02',
    icon: BookOpenCheck,
    title: { en: 'Understand capabilities', fr: 'Comprendre les capacités' },
    description: {
      en: 'Capabilities describe what an integration can do. Check the capability types to understand the operations exposed by each connector.',
      fr: 'Les capacités décrivent les fonctions d’une intégration. Consultez leurs types pour comprendre les opérations proposées par chaque connecteur.',
    },
    link: adminPaths.integrationCapabilityTypes,
    linkLabel: { en: 'Explore capability types', fr: 'Explorer les types de capacités' },
  },
  {
    number: '03',
    icon: ShieldCheck,
    title: { en: 'Review connections and health', fr: 'Suivre les connexions et leur état' },
    description: {
      en: 'Use a connection record to follow its enabled capabilities and health checks. These screens show the live configuration and current status.',
      fr: 'Depuis une connexion, consultez ses capacités activées et ses contrôles de santé. Ces écrans affichent la configuration et l’état actuels.',
    },
    link: adminPaths.integrationConnections,
    linkLabel: { en: 'Open connections', fr: 'Voir les connexions' },
  },
  {
    number: '04',
    icon: Activity,
    title: { en: 'Investigate exchanges and events', fr: 'Analyser les échanges et événements' },
    description: {
      en: 'When an integration does not behave as expected, inspect its exchanges and inbound events to review the recorded activity.',
      fr: 'Si une intégration ne fonctionne pas comme prévu, examinez ses échanges et événements entrants pour consulter l’activité enregistrée.',
    },
    link: adminPaths.integrationExchanges,
    linkLabel: { en: 'Review activity', fr: 'Consulter l’activité' },
  },
] as const;

const quickLinks = [
  { label: { en: 'Providers', fr: 'Fournisseurs' }, href: adminPaths.integrationProviders },
  {
    label: { en: 'Capability types', fr: 'Types de capacités' },
    href: adminPaths.integrationCapabilityTypes,
  },
  { label: { en: 'Connections', fr: 'Connexions' }, href: adminPaths.integrationConnections },
  { label: { en: 'Capabilities', fr: 'Capacités' }, href: adminPaths.integrationCapabilities },
  { label: { en: 'Health', fr: 'État de santé' }, href: adminPaths.integrationHealth },
  { label: { en: 'Exchanges', fr: 'Échanges' }, href: adminPaths.integrationExchanges },
  {
    label: { en: 'Inbound events', fr: 'Événements entrants' },
    href: adminPaths.integrationInboundEvents,
  },
  { label: { en: 'Plans', fr: 'Forfaits' }, href: adminPaths.integrationPlans },
] as const;

export default async function AdminIntegrationsGuidePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const language = locale === 'en' ? 'en' : 'fr';

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={
          language === 'en' ? 'Administration · Integrations' : 'Administration · Intégrations'
        }
        title={language === 'en' ? 'Integration guide' : 'Guide des intégrations'}
        description={
          language === 'en'
            ? 'Learn how providers, capabilities and connections fit together, and where to review their activity.'
            : 'Comprenez le rôle des fournisseurs, des capacités et des connexions, et où consulter leur activité.'
        }
      />

      <section
        aria-label={language === 'en' ? 'Integration tutorials' : 'Tutoriels sur les intégrations'}
        className="grid gap-4 lg:grid-cols-2"
      >
        {tutorials.map(({ number, icon: Icon, title, description, link, linkLabel }) => (
          <Card key={number} className="border-border/70 h-full">
            <CardContent className="flex h-full flex-col p-6">
              <div className="flex items-start gap-4">
                <span className="bg-primary/10 text-primary grid size-11 shrink-0 place-items-center rounded-xl">
                  <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-muted-foreground text-xs font-semibold tracking-[0.16em]">
                    {number}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight">{title[language]}</h2>
                </div>
              </div>
              <p className="text-muted-foreground mt-4 flex-1 text-sm leading-6">
                {description[language]}
              </p>
              <Link
                href={link}
                className="text-primary mt-5 inline-flex w-fit items-center gap-2 text-sm font-medium hover:underline"
              >
                {linkLabel[language]}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="space-y-3" aria-labelledby="integration-tools-title">
        <div>
          <h2 id="integration-tools-title" className="text-lg font-semibold">
            {language === 'en' ? 'Administration screens' : 'Écrans d’administration'}
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {language === 'en'
              ? 'Open a screen to view or manage the corresponding integration data.'
              : 'Ouvrez un écran pour consulter ou gérer les données correspondantes.'}
          </p>
        </div>
        <nav
          aria-label={
            language === 'en'
              ? 'Integration administration screens'
              : 'Écrans d’administration des intégrations'
          }
          className="flex flex-wrap gap-2"
        >
          {quickLinks.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              className="bg-card hover:border-primary/40 hover:bg-primary/5 hover:text-primary rounded-full border px-3.5 py-2 text-sm font-medium transition-colors"
            >
              {label[language]}
            </Link>
          ))}
        </nav>
      </section>
    </PageContainer>
  );
}

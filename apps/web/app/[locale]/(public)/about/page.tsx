import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  ClipboardList,
  Code2,
  Database,
  FileCheck2,
  Fingerprint,
  Globe,
  Headphones,
  Landmark,
  LockKeyhole,
  Monitor,
  Network,
  Server,
  ShieldCheck,
  Smartphone,
  Users,
  Workflow,
  XCircle,
} from 'lucide-react';

import { Link } from '@/i18n/navigation';
import { PublicSiteHeader } from '@/components/layout/public-site-header';
import { AppFooter } from '@/components/layout/app-footer';
import { cn } from '@workspace/ui/lib/utils';

const PILLARS: {
  icon: LucideIcon;
  number: string;
  title: string;
  description: string;
  detail: string;
}[] = [
  {
    icon: ClipboardList,
    number: 'PILIER 01',
    title: 'Mission réglementaire',
    description:
      "Simplifier l'accomplissement des obligations déclaratives et contributives des personnes physiques et morales au Cameroun.",
    detail: 'Des téléprocédures accessibles et traçables',
  },
  {
    icon: Globe,
    number: 'PILIER 02',
    title: 'Vision Cameroun 2035',
    description:
      'Bâtir un écosystème économique sans rupture entre les entreprises, les administrations et le système bancaire.',
    detail: 'Un meilleur accès aux marchés et financements',
  },
  {
    icon: LockKeyhole,
    number: 'PILIER 03',
    title: 'Souveraineté numérique',
    description:
      'Protéger les données comptables et commerciales grâce à une infrastructure de confiance opérée au Cameroun.',
    detail: 'Confidentialité et intégrité des données',
  },
];

const OLD_PROCESS = [
  'Déplacements physiques et dossiers papier',
  'Saisies répétées entre plusieurs services',
  'Délais de traitement difficiles à anticiper',
  'Suivi fragmenté des paiements et justificatifs',
];

const GUC_PROCESS = [
  'Un espace numérique accessible à tout moment',
  'Des informations partagées entre les services habilités',
  'Un suivi clair des démarches et de leur avancement',
  'Des justificatifs centralisés dans un coffre sécurisé',
];

const LAYERS: {
  icon: LucideIcon;
  number: string;
  title: string;
  description: string;
  tags: string[];
}[] = [
  {
    icon: Monitor,
    number: '01',
    title: 'Usagers & accès sécurisé',
    description: 'Un point d’entrée pour les contribuables et leurs mandataires.',
    tags: ['Portail web', 'Mobile', 'Identité numérique'],
  },
  {
    icon: Server,
    number: '02',
    title: 'Plateforme centrale GUC',
    description: 'Les services fiscaux et les échanges pilotés par le MINFI.',
    tags: ['Services DGI', 'Données unifiées', 'Journalisation'],
  },
  {
    icon: Network,
    number: '03',
    title: 'Règlement interbancaire & Trésor',
    description: 'Des passerelles pour le règlement et la confirmation des opérations.',
    tags: ['BEAC SYGMA', 'Mobile Money', 'Trésor public'],
  },
  {
    icon: Workflow,
    number: '04',
    title: 'Marketplace SaaS connectée',
    description: 'Des outils de gestion compatibles avec les services du guichet.',
    tags: ['Éditeurs agréés', 'API ouvertes', 'Facturation'],
  },
];

const COMMITMENTS: {
  icon: LucideIcon;
  title: string;
  description: string;
  detail: string;
}[] = [
  {
    icon: BadgeCheck,
    title: 'Transparence & équité',
    description:
      'Des règles lisibles et un suivi traçable pour que chaque contribuable bénéficie des mêmes procédures.',
    detail: 'Procédures documentées',
  },
  {
    icon: Fingerprint,
    title: 'Sécurité des données',
    description:
      'Des contrôles d’accès et des mécanismes de protection adaptés aux informations fiscales.',
    detail: 'Protection à chaque étape',
  },
  {
    icon: Headphones,
    title: 'Proximité usagers',
    description:
      'Un accompagnement pensé pour guider les contribuables dans leurs démarches numériques.',
    detail: 'Assistance multicanale',
  },
  {
    icon: Code2,
    title: 'Innovation locale',
    description:
      'Des services numériques conçus pour les réalités des entreprises et administrations camerounaises.',
    detail: 'Un écosystème connecté',
  },
];

const PARTNERS = [
  { icon: Landmark, name: 'MINFI', description: 'Ministère des Finances' },
  { icon: Building2, name: 'DGI', description: 'Direction Générale des Impôts' },
  { icon: ClipboardList, name: 'DGDDI', description: 'Douanes' },
  { icon: ShieldCheck, name: 'ANTIC', description: 'Cybersécurité & confiance' },
  { icon: Network, name: 'BEAC', description: 'Banque des États de l’Afrique Centrale' },
  { icon: FileCheck2, name: 'ONECCA', description: 'Experts-comptables' },
];

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mx-auto mb-8 max-w-3xl text-center md:mb-12">
      <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">{eyebrow}</p>
      <h2 className="text-foreground mt-2 text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
        {title}
      </h2>
      {description && (
        <p className="text-muted-foreground mx-auto mt-3 max-w-2xl text-sm leading-6 sm:text-base sm:leading-7">
          {description}
        </p>
      )}
    </div>
  );
}

function IconTile({ icon: Icon, className = '' }: { icon: LucideIcon; className?: string }) {
  return (
    <span
      className={cn(
        'bg-secondary text-secondary-foreground shadow-2xs flex size-10 shrink-0 items-center justify-center rounded-xl',
        className,
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </span>
  );
}

export default function AboutPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col transition-colors">
      {/* Navigation principale unifiée et responsive */}
      <PublicSiteHeader currentPath="/about" />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="border-border bg-muted/40 relative overflow-hidden border-b py-10 md:py-16 lg:py-20">
          <div className="bg-primary/10 pointer-events-none absolute -right-32 -top-32 size-96 rounded-full blur-3xl" />
          <div className="bg-primary/5 pointer-events-none absolute -left-20 top-1/3 size-80 rounded-full blur-3xl" />

          <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
            {/* Fil d'Ariane */}
            <nav
              aria-label="Fil d’Ariane"
              className="text-muted-foreground mb-6 flex items-center gap-2 text-xs"
            >
              <Link href="/" className="hover:text-primary transition-colors">
                Accueil
              </Link>
              <span aria-hidden="true" className="text-border">
                /
              </span>
              <span className="text-foreground font-semibold" aria-current="page">
                À propos du GUC
              </span>
            </nav>

            <div className="grid items-center gap-8 lg:grid-cols-[1.3fr_0.9fr] lg:gap-14">
              <div>
                <div className="mb-4 flex flex-wrap gap-2">
                  {['Institution publique', 'Stratégie nationale', 'Cameroun · CEMAC'].map(
                    (tag) => (
                      <span
                        key={tag}
                        className="border-border bg-card/90 text-primary shadow-2xs rounded-md border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide"
                      >
                        {tag}
                      </span>
                    ),
                  )}
                </div>
                <h1 className="text-foreground max-w-3xl text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl lg:leading-[1.15]">
                  L’infrastructure numérique au service de la transparence et de la compétitivité
                  économique du Cameroun.
                </h1>
                <p className="text-muted-foreground mt-5 max-w-2xl text-sm leading-6 sm:text-base sm:leading-7">
                  Sous la tutelle du Ministère des Finances (MINFI) et de la Direction Générale des
                  Impôts (DGI), le Guichet Unique du Contribuable simplifie et sécurise les
                  interactions fiscales des acteurs économiques.
                </p>
                <div className="text-muted-foreground mt-5 flex items-center gap-2 text-xs font-medium">
                  <span className="bg-primary size-2 rounded-full" />
                  Une plateforme nationale d’excellence pensée pour tous les contribuables
                </div>
              </div>

              {/* Aside Indicateurs */}
              <aside className="border-border bg-card rounded-2xl border p-6 shadow-sm backdrop-blur-sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-[0.12em]">
                    Indicateurs clés
                  </p>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    Plateforme opérationnelle
                  </span>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="border-border/50 bg-muted/40 rounded-xl border p-3.5">
                    <p className="text-muted-foreground text-xs">Disponibilité cible</p>
                    <p className="text-foreground mt-1 text-2xl font-bold tabular-nums">99,98%</p>
                  </div>
                  <div className="border-border/50 bg-muted/40 rounded-xl border p-3.5">
                    <p className="text-muted-foreground text-xs">Couverture nationale</p>
                    <p className="text-foreground mt-1 text-2xl font-bold tabular-nums">10 / 10</p>
                  </div>
                  <div className="border-primary/20 bg-primary/10 col-span-2 flex items-center gap-3 rounded-xl border p-3.5">
                    <ShieldCheck className="text-primary size-5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-foreground text-sm font-semibold">
                        Souveraineté des données
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        Services et hébergement sécurisés opérés sur le territoire camerounais.
                      </p>
                    </div>
                  </div>
                </div>
              </aside>
            </div>

            {/* Repères chiffrés */}
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {[
                { icon: FileCheck2, value: '2024', label: 'Modernisation des téléprocédures DGI' },
                { icon: Globe, value: '10 / 10', label: 'Régions du Cameroun interconnectées' },
                { icon: LockKeyhole, value: '100%', label: 'Conformité légale MINFI / ANTIC' },
              ].map(({ icon: Icon, value, label }) => (
                <div
                  key={label}
                  className="border-border bg-card p-4.5 shadow-2xs hover:shadow-xs flex items-center gap-3.5 rounded-2xl border transition-shadow"
                >
                  <IconTile icon={Icon} />
                  <div>
                    <p className="text-foreground text-xl font-bold tabular-nums">{value}</p>
                    <p className="text-muted-foreground text-xs leading-5">{label}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section Piliers Stratégiques */}
        <section className="px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            <SectionHeading
              eyebrow="Engagements républicains"
              title="Mission, vision & piliers stratégiques"
              description="Une démarche de modernisation des services fiscaux alignée sur les priorités nationales de développement."
            />
            <div className="grid gap-6 md:grid-cols-3">
              {PILLARS.map(({ icon: Icon, number, title, description, detail }) => (
                <article
                  key={title}
                  className="border-border bg-card shadow-2xs flex flex-col justify-between rounded-2xl border p-6 transition-all hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <IconTile icon={Icon} />
                      <span className="text-muted-foreground text-[11px] font-semibold uppercase tracking-[0.12em]">
                        {number}
                      </span>
                    </div>
                    <h3 className="text-foreground mt-5 text-lg font-bold">{title}</h3>
                    <p className="text-muted-foreground mt-2.5 text-sm leading-relaxed">
                      {description}
                    </p>
                  </div>
                  <div className="border-border text-primary mt-6 flex items-center justify-between border-t pt-4 text-xs font-semibold">
                    <span>{detail}</span>
                    <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section Comparatif Traditionnel vs GUC */}
        <section className="border-border bg-muted/30 border-y px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            <SectionHeading
              eyebrow="L’usager au centre"
              title="Une démarche simplifiée, de bout en bout"
              description="Le GUC rapproche les démarches fiscales des contribuables et rend leur suivi plus fluide et transparent."
            />
            <div className="grid gap-6 lg:grid-cols-2">
              <article className="border-border bg-card shadow-2xs rounded-2xl border p-6 md:p-8">
                <div className="flex items-center gap-3">
                  <span className="bg-destructive/10 text-destructive flex size-10 items-center justify-center rounded-xl">
                    <XCircle className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-destructive text-[11px] font-semibold uppercase tracking-[0.12em]">
                      Modèle traditionnel
                    </p>
                    <h3 className="text-foreground text-base font-bold">Avant le guichet unique</h3>
                  </div>
                </div>
                <ul className="mt-6 space-y-3.5">
                  {OLD_PROCESS.map((item) => (
                    <li key={item} className="text-muted-foreground flex gap-3 text-sm leading-5">
                      <XCircle
                        className="text-destructive/80 mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="border-primary/30 bg-card ring-primary/20 relative rounded-2xl border p-6 shadow-sm ring-1 md:p-8">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-600 dark:text-emerald-400">
                      Guichet Unique du Contribuable
                    </p>
                    <h3 className="text-foreground text-base font-bold">Une expérience unifiée</h3>
                  </div>
                </div>
                <ul className="mt-6 space-y-3.5">
                  {GUC_PROCESS.map((item) => (
                    <li
                      key={item}
                      className="text-foreground/90 flex gap-3 text-sm font-medium leading-5"
                    >
                      <CheckCircle2
                        className="mt-0.5 size-4 shrink-0 text-emerald-500"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Section Architecture en Couches */}
        <section className="px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            <SectionHeading
              eyebrow="Architecture fonctionnelle"
              title="Un écosystème connecté autour du GUC"
              description="Une infrastructure en plusieurs couches reliant les contribuables, les administrations et les services de paiement."
            />
            <div className="space-y-3.5">
              {LAYERS.map(({ icon: Icon, number, title, description, tags }, index) => {
                const isCore = index === LAYERS.length - 1;
                return (
                  <div key={number}>
                    <article
                      className={cn(
                        'flex flex-col gap-4 rounded-2xl border p-5 transition-all sm:flex-row sm:items-center sm:justify-between sm:px-6',
                        isCore
                          ? 'border-primary bg-primary text-primary-foreground shadow-md'
                          : 'border-border bg-card shadow-2xs hover:border-primary/40',
                      )}
                    >
                      <div className="flex items-center gap-3.5">
                        <span
                          className={cn(
                            'flex size-11 shrink-0 items-center justify-center rounded-xl',
                            isCore
                              ? 'bg-primary-foreground/15 text-primary-foreground'
                              : 'bg-secondary text-secondary-foreground',
                          )}
                        >
                          <Icon className="size-5" aria-hidden="true" />
                        </span>
                        <span
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                            isCore
                              ? 'bg-primary-foreground/15 text-primary-foreground'
                              : 'bg-muted text-foreground',
                          )}
                        >
                          {number}
                        </span>
                        <div>
                          <p
                            className={cn(
                              'text-[10px] font-semibold uppercase tracking-wider',
                              isCore ? 'text-primary-foreground/80' : 'text-muted-foreground',
                            )}
                          >
                            Couche {number}
                          </p>
                          <h3
                            className={cn(
                              'text-sm font-bold',
                              isCore ? 'text-primary-foreground' : 'text-foreground',
                            )}
                          >
                            {title}
                          </h3>
                          <p
                            className={cn(
                              'mt-0.5 text-xs',
                              isCore ? 'text-primary-foreground/85' : 'text-muted-foreground',
                            )}
                          >
                            {description}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 sm:justify-end">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className={cn(
                              'rounded-lg px-2.5 py-1 text-xs font-medium',
                              isCore
                                ? 'bg-primary-foreground/15 text-primary-foreground'
                                : 'bg-muted text-foreground/80',
                            )}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </article>
                    {index < LAYERS.length - 1 && (
                      <div className="text-muted-foreground/50 flex h-6 items-center justify-center">
                        <ArrowDown className="size-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section Marketplace Connectée */}
        <section className="border-border bg-muted/30 border-y px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mx-auto grid w-full min-w-0 max-w-[1440px] items-center gap-10 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="min-w-0">
              <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">
                Innovation fiscale
              </p>
              <h2 className="text-foreground mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                Des logiciels connectés à la plateforme publique
              </h2>
              <p className="text-muted-foreground mt-4 text-sm leading-6">
                La marketplace met en relation les entreprises et des éditeurs de solutions de
                gestion certifiés et compatibles avec les services du GUC.
              </p>
              <p className="text-muted-foreground mt-3 text-sm leading-6">
                Les échanges automatisés limitent les ressaisies et aident les entreprises à
                préparer leurs opérations comptables et déclarations fiscales depuis leurs outils
                habituels.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="border-border bg-card p-4.5 shadow-2xs rounded-2xl border">
                  <FileCheck2 className="text-primary size-5" aria-hidden="true" />
                  <h3 className="text-foreground mt-3 text-sm font-bold">Moins de ressaisies</h3>
                  <p className="text-muted-foreground mt-1 text-xs leading-5">
                    Les outils certifiés synchronisent directement vos factures et liasses.
                  </p>
                </div>
                <div className="border-border bg-card p-4.5 shadow-2xs rounded-2xl border">
                  <Fingerprint className="text-primary size-5" aria-hidden="true" />
                  <h3 className="text-foreground mt-3 text-sm font-bold">Échanges maîtrisés</h3>
                  <p className="text-muted-foreground mt-1 text-xs leading-5">
                    Toutes les transmissions s’appuient sur des clés API sécurisées par l’État.
                  </p>
                </div>
              </div>
              <Link
                href="/marketplace"
                className="text-primary mt-6 inline-flex items-center gap-2 text-sm font-semibold transition-colors hover:underline"
              >
                Découvrir la marketplace <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="border-border bg-card min-w-0 rounded-3xl border p-5 shadow-sm sm:p-6">
              <div className="border-border flex items-center justify-between border-b pb-4">
                <div className="flex items-center gap-3">
                  <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-xl">
                    <Database className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-foreground text-sm font-bold">Éditeurs partenaires</p>
                    <p className="text-muted-foreground text-xs">Catalogue de démonstration</p>
                  </div>
                </div>
                <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  Connecté
                </span>
              </div>
              <div className="space-y-3 pt-4">
                {[
                  {
                    icon: Building2,
                    name: 'NovaBooks Cloud ERP',
                    category: 'Comptabilité & facturation SYSCOHADA',
                    status: 'Certifié',
                  },
                  {
                    icon: Database,
                    name: 'StockPilot Distribution',
                    category: 'Gestion commerciale & stocks',
                    status: 'Disponible',
                  },
                  {
                    icon: Smartphone,
                    name: 'ComptaCEMAC Mobile',
                    category: 'Micro-entreprises & TPE',
                    status: 'Disponible',
                  },
                ].map(({ icon: Icon, name, category, status }) => (
                  <div
                    key={name}
                    className="border-border/70 bg-muted/20 hover:bg-muted/40 flex items-center gap-3.5 rounded-xl border p-3.5 transition-colors"
                  >
                    <IconTile icon={Icon} className="size-9 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-foreground truncate text-sm font-semibold">{name}</p>
                      <p className="text-muted-foreground mt-0.5 text-xs">{category}</p>
                    </div>
                    <span className="bg-secondary text-secondary-foreground shrink-0 rounded-md px-2.5 py-1 text-xs font-medium">
                      {status}
                    </span>
                  </div>
                ))}
              </div>
              <div className="bg-muted/50 text-muted-foreground mt-5 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs">
                <Network className="text-primary size-4 shrink-0" aria-hidden="true" />
                <span>
                  Des intégrations modulaires pensées pour accélérer votre mise en conformité.
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Section Engagements d'Excellence */}
        <section className="px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            <SectionHeading
              eyebrow="Éthique publique"
              title="Les engagements d’excellence du GUC"
              description="Chaque service est pensé autour de la confiance, de la sécurité et de l’accompagnement des usagers."
            />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {COMMITMENTS.map(({ icon: Icon, title, description, detail }) => (
                <article
                  key={title}
                  className="border-border bg-card shadow-2xs hover:shadow-xs flex flex-col justify-between rounded-2xl border p-6 transition-shadow"
                >
                  <div>
                    <IconTile icon={Icon} />
                    <h3 className="text-foreground mt-4 text-base font-bold">{title}</h3>
                    <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                      {description}
                    </p>
                  </div>
                  <p className="border-border text-primary mt-5 border-t pt-3 text-xs font-semibold">
                    {detail}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section Tutelle & Partenaires */}
        <section className="border-border bg-muted/30 border-y px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            <SectionHeading
              eyebrow="Tutelle & alliances"
              title="Autorités et partenaires de confiance"
              description="Le GUC s’inscrit dans l’action des institutions publiques camerounaises et de ses partenaires régionaux."
            />
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
              {PARTNERS.map(({ icon: Icon, name, description }) => (
                <div
                  key={name}
                  className="border-border bg-card shadow-2xs hover:shadow-xs hover:border-primary/40 flex min-h-28 flex-col items-center justify-center rounded-2xl border px-3 py-4 text-center transition-all"
                >
                  <Icon className="text-primary size-6" aria-hidden="true" />
                  <p className="text-foreground mt-2.5 text-sm font-bold">{name}</p>
                  <p className="text-muted-foreground mt-1 text-[11px] leading-4">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section Équipe & Infrastructure */}
        <section className="px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="border-border bg-card mx-auto grid max-w-[1440px] overflow-hidden rounded-3xl border shadow-md lg:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col justify-between p-6 sm:p-9 lg:p-12">
              <div>
                <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">
                  Une équipe au service du numérique public
                </p>
                <h2 className="text-foreground mt-3 max-w-xl text-2xl font-bold tracking-tight sm:text-3xl">
                  Une infrastructure humaine et technologique au Cameroun
                </h2>
                <p className="text-muted-foreground mt-4 max-w-xl text-sm leading-relaxed">
                  Le guichet s’appuie sur des équipes pluridisciplinaires et des services numériques
                  conçus pour accompagner les contribuables partout dans le pays.
                </p>
              </div>
              <div className="mt-8 flex flex-wrap gap-2.5 text-xs">
                <span className="bg-muted text-foreground inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-medium">
                  <Building2 className="text-primary size-4" aria-hidden="true" />
                  Yaoundé &amp; Douala
                </span>
                <span className="bg-muted text-foreground inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-medium">
                  <ShieldCheck className="text-primary size-4" aria-hidden="true" />
                  Surveillance continue
                </span>
                <span className="bg-muted text-foreground inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-medium">
                  <Users className="text-primary size-4" aria-hidden="true" />
                  Accompagnement usagers
                </span>
              </div>
            </div>

            <div className="relative flex min-h-64 flex-col justify-between overflow-hidden bg-slate-950 p-6 text-white sm:p-8">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(40,120,184,0.35),transparent_60%)]" />
              <div className="p-4.5 relative flex h-full min-h-56 flex-col justify-between rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
                    Supervision des services
                  </span>
                  <span className="text-primary-foreground flex size-8 items-center justify-center rounded-lg bg-white/10">
                    <Activity className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="my-4 grid grid-cols-3 gap-2.5">
                  {[
                    { value: '10', label: 'Régions' },
                    { value: '24/7', label: 'Services' },
                    { value: '1', label: 'Guichet unique' },
                  ].map(({ value, label }) => (
                    <div
                      key={label}
                      className="rounded-xl border border-white/10 bg-white/5 p-3 text-center"
                    >
                      <p className="text-xl font-bold tabular-nums text-white">{value}</p>
                      <p className="mt-1 text-[11px] text-slate-300">{label}</p>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-xl bg-black/40 px-3.5 py-2.5 text-xs">
                  <span className="text-slate-300">Portail contribuable</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Opérationnel
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section Appel à l'action final */}
        <section className="px-4 pb-16 sm:px-6 md:pb-20 lg:px-8">
          <div className="border-border from-primary/10 via-background to-secondary/30 shadow-xs mx-auto max-w-[1440px] rounded-3xl border bg-gradient-to-br px-6 py-12 text-center sm:px-12 sm:py-16">
            <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">
              Rejoindre le guichet unique
            </p>
            <h2 className="text-foreground mx-auto mt-2.5 max-w-2xl text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
              Prenez part à la nouvelle ère de la fiscalité d’entreprise au Cameroun
            </h2>
            <p className="text-muted-foreground mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed sm:text-base">
              Découvrez l’ensemble des démarches en ligne et choisissez les parcours adaptés à votre
              structure.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/register"
                className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold shadow-sm transition-all"
              >
                Créer un compte <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/marketplace"
                className="border-border bg-card text-foreground shadow-2xs hover:bg-muted inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-6 py-2.5 text-sm font-semibold transition-all"
              >
                Explorer la marketplace <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer majestueux unifié */}
      <AppFooter variant="compact" />
    </div>
  );
}

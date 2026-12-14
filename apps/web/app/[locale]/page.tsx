import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  BookOpen,
  Boxes,
  Calculator,
  Check,
  CheckCircle2,
  CircleHelp,
  FileCheck,
  FileText,
  FolderOpen,
  Headphones,
  Landmark,
  LockKeyhole,
  Menu,
  PlayCircle,
  Receipt,
  ShieldCheck,
  Smartphone,
  Star,
  UserRound,
  WalletCards,
  Workflow,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Link, redirect } from '@/i18n/navigation';
import { PublicSiteHeader } from '@/components/layout/public-site-header';
import { AppFooter } from '@/components/layout/app-footer';
import { getAuthenticatedHomePath } from '@/lib/auth/session';
import { hasLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import { ApprovedAppsSection } from '@/features/app-platform/public-marketplace/approved-apps-section';

const FEATURES: { icon: LucideIcon; title: string; description: string; action: string }[] = [
  {
    icon: BookOpen,
    title: 'Gestion comptable SYSCOHADA',
    description:
      'Intégration du plan comptable OHADA et génération des liasses fiscales DSF au format homologué DGI.',
    action: 'Conformité OHADA',
  },
  {
    icon: Receipt,
    title: 'Facturation certifiée SIF-DGI',
    description:
      "Factures avec QR code infalsifiable et horodatage d'État pour sécuriser vos droits à déduction TVA.",
    action: 'Module SIF Direct',
  },
  {
    icon: Calculator,
    title: 'Déclarations fiscales',
    description:
      'Calcul de la TVA, des acomptes IS et du précompte, avec émission de vos avis d’imposition.',
    action: 'Télé-déclaration en un clic',
  },
  {
    icon: Banknote,
    title: 'Règlements et télépaiements',
    description:
      'Paiement sécurisé via BEAC SYGMA et Mobile Money, avec quittance officielle dès validation.',
    action: 'Passerelle BEAC SYGMA',
  },
  {
    icon: FolderOpen,
    title: 'Coffre-fort et documents',
    description:
      'Accédez à vos attestations, quittances et relevés fiscaux archivés dans un espace sécurisé.',
    action: 'Coffre-fort ANTIC',
  },
  {
    icon: Boxes,
    title: 'Écosystème SaaS et marketplace',
    description:
      'Connectez vos logiciels de gestion certifiés à la plateforme fiscale gouvernementale.',
    action: 'Catalogue de logiciels',
  },
];

const STEPS: {
  icon: LucideIcon;
  number: string;
  title: string;
  description: string;
  detail: string;
}[] = [
  {
    icon: BadgeCheck,
    number: '01',
    title: 'Créez votre compte',
    description: 'Renseignez votre NIU et vérifiez votre identité avec un code sécurisé.',
    detail: 'Vérification DGI instantanée',
  },
  {
    icon: WalletCards,
    number: '02',
    title: 'Connectez vos moyens de paiement',
    description: 'Associez votre compte professionnel BEAC SYGMA ou votre compte Mobile Money.',
    detail: 'Paiement certifié',
  },
  {
    icon: FileCheck,
    number: '03',
    title: 'Déclarez et facturez',
    description: 'Émettez vos factures normalisées et transmettez vos déclarations en ligne.',
    detail: 'Calcul fiscal en direct',
  },
  {
    icon: Workflow,
    number: '04',
    title: 'Étendez votre espace',
    description: 'Activez des logiciels SaaS compatibles pour connecter vos outils de gestion.',
    detail: 'Interopérabilité simplifiée',
  },
];

const METRICS = [
  { value: '18 500+', label: 'Entreprises camerounaises actives' },
  { value: '100%', label: 'Conformité légale MINFI / DGI', accent: true },
  { value: '99,98%', label: 'Disponibilité des passerelles' },
  { value: '0 FCFA', label: 'Frais de tenue de compte fiscal', accent: true },
];

const TESTIMONIALS = [
  {
    quote:
      'La fin des retards de déclaration et une visibilité parfaite sur nos quitus fiscaux. Notre direction financière pilote désormais les déclarations de quatre filiales depuis un seul tableau de bord.',
    initials: 'JM',
    name: 'M. Jean-Paul Mbarga',
    role: 'DAF · Société Forestière du Cameroun SA',
  },
  {
    quote:
      "Le télépaiement direct BEAC nous a fait économiser des heures de démarches. La génération de l'Attestation de Non-Redevance en ligne est un vrai atout.",
    initials: 'SE',
    name: 'Mme Sophie Ebanda',
    role: 'Directrice générale · Douala Logistique Express',
  },
  {
    quote:
      'La facturation normalisée avec QR code SIF et le raccordement avec NovaBooks sont devenus indispensables pour notre PME.',
    initials: 'IB',
    name: 'M. Ibrahim Bello',
    role: 'Fondateur · Bâtisseurs Réunis SARL',
  },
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
    <div className="mx-auto mb-10 max-w-3xl text-center md:mb-12">
      <p className="text-primary text-xs font-semibold uppercase tracking-[0.12em]">{eyebrow}</p>
      <h2 className="text-foreground mt-2 text-3xl font-bold md:text-4xl">{title}</h2>
      {description && (
        <p className="text-muted-foreground mt-4 text-base leading-7">{description}</p>
      )}
    </div>
  );
}

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) return null;

  const homePath = await getAuthenticatedHomePath(locale);
  if (homePath) {
    redirect({ href: homePath, locale });
  }

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col transition-colors">
      <PublicSiteHeader currentPath="/" />

      <main className="flex-1">
        <section
          id="accueil"
          className="from-background via-muted/30 to-background border-border overflow-hidden border-b bg-gradient-to-b px-4 pb-16 pt-16 md:px-6 md:pb-24 md:pt-20"
        >
          <div className="mx-auto max-w-[1440px]">
            <div className="mx-auto flex max-w-5xl flex-col items-center text-center">
              <div className="bg-secondary text-secondary-foreground shadow-2xs inline-flex max-w-full items-center gap-2 rounded-full px-4 py-2 text-[11px] font-semibold uppercase sm:text-xs">
                <span className="bg-primary size-2 shrink-0 rounded-full" />
                <span>Portail officiel du Cameroun · MINFI &amp; DGI</span>
              </div>
              <h1 className="text-foreground mt-7 max-w-5xl text-3xl font-bold leading-tight sm:text-4xl md:text-[44px] md:leading-[1.18]">
                La plateforme unifiée pour piloter votre entreprise et sécuriser vos obligations
                fiscales
              </h1>
              <p className="text-muted-foreground mt-5 max-w-4xl text-base leading-7 md:text-lg">
                Centralisez votre comptabilité, facturation certifiée SIF-DGI, déclarations d’impôts
                et télépaiements sécurisés BEAC SYGMA au sein d’un guichet unique moderne et
                intuitif.
              </p>
              <div className="mt-7 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
                <Link
                  className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold shadow-sm transition-all"
                  href="/register"
                >
                  Commencer maintenant <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <a
                  className="border-border bg-card text-foreground shadow-2xs hover:bg-muted inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-6 py-3 text-sm font-semibold transition-all"
                  href="#features"
                >
                  <PlayCircle className="text-primary size-5" aria-hidden="true" /> Découvrir la
                  plateforme
                </a>
              </div>
              <div className="text-muted-foreground mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-medium sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="text-primary size-4" aria-hidden="true" /> Conforme CGI
                  2025
                </span>
                <span className="text-border hidden sm:inline" aria-hidden="true">
                  •
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <LockKeyhole className="text-primary size-4" aria-hidden="true" /> Chiffrement
                  ANTIC
                </span>
                <span className="text-border hidden sm:inline" aria-hidden="true">
                  •
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="text-primary size-4" aria-hidden="true" /> 0 FCFA de
                  frais cachés
                </span>
              </div>
            </div>

            <div className="border-border bg-card mx-auto mt-12 max-w-5xl overflow-hidden rounded-2xl border p-4 shadow-sm md:mt-16 md:p-6">
              <div className="bg-muted/40 border-border -mx-4 -mt-4 mb-5 flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 md:-mx-6 md:-mt-6 md:px-6">
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wide sm:text-xs">
                  <span className="bg-destructive size-2.5 rounded-full" />
                  <span className="bg-secondary size-2.5 rounded-full" />
                  <span className="bg-primary size-2.5 rounded-full" />
                  <span className="text-foreground ml-1">
                    Console contribuable · NIU M021912984189K
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-[10px] font-semibold sm:text-xs">
                  <span className="bg-secondary text-secondary-foreground rounded-md px-2 py-1">
                    Exercice fiscal 2025
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    <span className="size-1.5 rounded-full bg-emerald-500" /> SIF connecté
                  </span>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="border-border/70 bg-muted/30 flex min-h-40 flex-col justify-between rounded-xl border p-4">
                  <div className="text-muted-foreground flex items-start justify-between gap-2 text-[10px] font-semibold uppercase">
                    <span>Déclaration TVA janvier</span>
                    <span className="bg-secondary text-secondary-foreground rounded px-1.5 py-1">
                      Échéance 15 fév.
                    </span>
                  </div>
                  <div className="my-3">
                    <p className="text-foreground text-xl font-bold tabular-nums">
                      14 820 450{' '}
                      <span className="text-muted-foreground text-xs font-normal">FCFA</span>
                    </p>
                    <p className="text-primary mt-1 flex items-center gap-1 text-xs font-medium">
                      <Check className="size-4" aria-hidden="true" /> Pré-remplie automatiquement
                    </p>
                  </div>
                  <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                    <div className="bg-primary h-full w-[85%] rounded-full" />
                  </div>
                </div>
                <div className="border-border/70 bg-muted/30 flex min-h-40 flex-col justify-between rounded-xl border p-4">
                  <div className="text-muted-foreground flex items-start justify-between gap-2 text-[10px] font-semibold uppercase">
                    <span>Facturation normalisée SIF</span>
                    <span className="bg-secondary text-secondary-foreground rounded px-1.5 py-1">
                      En direct
                    </span>
                  </div>
                  <div className="my-3">
                    <p className="text-foreground text-xl font-bold tabular-nums">
                      1 284{' '}
                      <span className="text-muted-foreground text-xs font-normal">
                        factures émises
                      </span>
                    </p>
                    <p className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
                      <Receipt className="text-primary size-4" aria-hidden="true" /> Horodatage
                      cryptographique DGI
                    </p>
                  </div>
                  <div className="text-muted-foreground flex justify-between text-[10px] font-medium">
                    <span>Rejet SIF : 0,00 %</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      100 % validé
                    </span>
                  </div>
                </div>
                <div className="border-border/70 bg-muted/30 flex min-h-40 flex-col justify-between rounded-xl border p-4">
                  <div className="text-muted-foreground flex items-start justify-between gap-2 text-[10px] font-semibold uppercase">
                    <span>Attestation non-redevance</span>
                    <span className="bg-secondary text-secondary-foreground rounded px-1.5 py-1">
                      Valide
                    </span>
                  </div>
                  <div className="my-3">
                    <p className="text-foreground flex items-center gap-2 text-lg font-bold">
                      ANR active <BadgeCheck className="text-primary size-5" aria-hidden="true" />
                    </p>
                    <p className="text-muted-foreground mt-1 text-xs">Expire le 31 mars 2025</p>
                  </div>
                  <button
                    className="bg-secondary text-secondary-foreground hover:bg-secondary/80 flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors"
                    type="button"
                  >
                    <FileText className="size-4" aria-hidden="true" /> Télécharger la quittance
                  </button>
                </div>
              </div>

              <div className="border-border/70 bg-muted/30 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-foreground mr-1 font-bold uppercase">
                    Passerelles actives :
                  </span>
                  <span className="border-border bg-card text-foreground shadow-2xs inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium">
                    <Landmark className="text-primary size-4" aria-hidden="true" /> BEAC SYGMA
                  </span>
                  <span className="border-border bg-card text-foreground shadow-2xs inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium">
                    <Smartphone className="text-primary size-4" aria-hidden="true" /> Orange Money
                  </span>
                  <span className="border-border bg-card text-foreground shadow-2xs inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium">
                    <Smartphone className="text-primary size-4" aria-hidden="true" /> MTN MoMo
                  </span>
                </div>
                <span className="text-muted-foreground inline-flex items-center gap-2 text-xs">
                  <span className="size-2 rounded-full bg-emerald-500" /> Synchronisation DGI active
                </span>
              </div>
            </div>
          </div>
        </section>

        <section id="about" className="bg-card border-border border-b px-4 py-16 md:px-6 md:py-20">
          <div className="mx-auto max-w-[1440px]">
            <div className="mb-8 max-w-3xl">
              <p className="text-primary text-xs font-semibold uppercase tracking-[0.12em]">
                Une nouvelle ère administrative
              </p>
              <h2 className="text-foreground mt-2 text-3xl font-bold md:text-4xl">
                Pourquoi le Guichet Unique du Contribuable ?
              </h2>
              <p className="text-muted-foreground mt-4 text-base leading-7">
                Le GUC rassemble les démarches fiscales et comptables dans une infrastructure
                numérique sécurisée, conçue pour les entreprises camerounaises.
              </p>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="border-border bg-muted/30 shadow-2xs rounded-2xl border p-6 md:p-8">
                <div className="mb-6 flex items-center gap-3">
                  <span className="bg-destructive/10 text-destructive flex size-11 items-center justify-center rounded-xl">
                    <CircleHelp className="size-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-foreground font-semibold">
                      Les défis des démarches traditionnelles
                    </h3>
                    <p className="text-muted-foreground text-sm">
                      Des processus fragmentés et contraignants
                    </p>
                  </div>
                </div>
                <ul className="space-y-4">
                  {[
                    [
                      'Files d’attente physiques',
                      'Déplacements répétés pour déposer les documents et retirer les quittances.',
                    ],
                    [
                      'Déclarations papier',
                      'Saisies manuelles et risques d’erreurs dans vos démarches fiscales.',
                    ],
                    [
                      'Pénalités de retard',
                      'Des échéances difficiles à suivre sans calendrier centralisé.',
                    ],
                    [
                      'Rapprochements laborieux',
                      'Des opérations bancaires isolées et des échanges qui s’accumulent.',
                    ],
                  ].map(([title, description]) => (
                    <li className="flex items-start gap-3" key={title}>
                      <span
                        className="text-destructive mt-0.5 text-lg font-bold"
                        aria-hidden="true"
                      >
                        ×
                      </span>
                      <div>
                        <p className="text-foreground text-sm font-semibold">{title}</p>
                        <p className="text-muted-foreground mt-0.5 text-sm leading-6">
                          {description}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="border-border/60 bg-card text-muted-foreground mt-6 rounded-lg border p-3 text-center text-xs font-medium">
                  Jusqu’à 42 heures de gestion administrative par mois
                </p>
              </div>
              <div className="border-primary/30 bg-card ring-primary/20 flex flex-col rounded-2xl border p-6 shadow-sm ring-1 md:p-8">
                <div className="mb-6 flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-foreground font-bold">La solution Guichet Unique GUC</h3>
                    <p className="text-primary text-sm">Une infrastructure numérique unifiée</p>
                  </div>
                </div>
                <ul className="space-y-4">
                  {[
                    [
                      'Tout en ligne',
                      'Réalisez vos opérations depuis votre bureau ou votre téléphone, à tout moment.',
                    ],
                    [
                      'Calcul fiscal automatisé',
                      'Préparez vos opérations avec des règles adaptées aux référentiels locaux.',
                    ],
                    [
                      'Télépaiement sécurisé',
                      'Réglez vos obligations et retrouvez vos justificatifs dans un seul espace.',
                    ],
                    [
                      'Archivage numérique',
                      'Conservez vos documents et consultez votre historique en toute simplicité.',
                    ],
                  ].map(([title, description]) => (
                    <li className="flex items-start gap-3" key={title}>
                      <CheckCircle2
                        className="mt-0.5 size-5 shrink-0 text-emerald-500"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-foreground text-sm font-semibold">{title}</p>
                        <p className="text-muted-foreground mt-0.5 text-sm leading-6">
                          {description}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="border-primary/20 bg-primary/10 text-primary mt-auto rounded-lg border p-3 text-center text-xs font-semibold">
                  Des formalités accessibles en quelques étapes
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          id="features"
          className="bg-muted/30 border-border border-b px-4 py-16 md:px-6 md:py-20"
        >
          <div className="mx-auto max-w-[1440px]">
            <SectionHeading
              eyebrow="Fonctionnalités centrales"
              title="Les piliers de l’écosystème GUC"
              description="Des outils connectés pour fluidifier et fiabiliser la vie financière des entreprises au Cameroun."
            />
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, description, action }) => (
                <article
                  className="border-border bg-card shadow-2xs flex min-h-60 flex-col rounded-2xl border p-6 transition-all hover:shadow-md"
                  key={title}
                >
                  <span className="text-primary bg-secondary text-secondary-foreground shadow-2xs flex size-12 items-center justify-center rounded-xl">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                  <h3 className="text-foreground mt-4 font-bold">{title}</h3>
                  <p className="text-muted-foreground mt-2 text-sm leading-6">{description}</p>
                  <span className="text-primary mt-auto inline-flex items-center gap-2 pt-5 text-sm font-semibold">
                    {action}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-card border-border border-b px-4 py-16 md:px-6 md:py-20">
          <div className="mx-auto max-w-[1440px]">
            <SectionHeading
              eyebrow="Processus simplifié"
              title="Comment fonctionne le Guichet Unique ?"
              description="Démarrez en toute conformité en quelques étapes transparentes et sécurisées."
            />
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(({ icon: Icon, number, title, description, detail }) => (
                <article
                  className="border-border bg-muted/30 shadow-2xs flex min-h-60 flex-col rounded-2xl border p-6"
                  key={number}
                >
                  <div className="mb-5 flex items-center justify-between">
                    <span className="text-primary text-3xl font-bold tabular-nums">{number}</span>
                    <Icon className="text-foreground size-6" aria-hidden="true" />
                  </div>
                  <h3 className="text-foreground font-bold">{title}</h3>
                  <p className="text-muted-foreground mt-2 text-sm leading-6">{description}</p>
                  <span className="text-primary mt-auto pt-5 text-xs font-semibold uppercase">
                    {detail}
                  </span>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="marketplace"
          className="bg-muted/30 border-border border-b px-4 py-16 md:px-6 md:py-20"
        >
          <div className="mx-auto max-w-[1440px]">
            <ApprovedAppsSection limit={3} showViewAll />
          </div>
        </section>

        <section className="bg-card border-border border-b px-4 py-16 md:px-6 md:py-20">
          <div className="mx-auto max-w-[1440px]">
            <div className="mb-14 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {METRICS.map(({ value, label, accent }) => (
                <div
                  className="border-border bg-muted/30 shadow-2xs rounded-2xl border px-4 py-6 text-center md:px-6 md:py-7"
                  key={label}
                >
                  <p
                    className={`${accent ? 'text-primary' : 'text-foreground'} text-2xl font-bold tabular-nums md:text-3xl`}
                  >
                    {value}
                  </p>
                  <p className="text-muted-foreground mt-2 text-xs leading-5 md:text-sm">{label}</p>
                </div>
              ))}
            </div>
            <SectionHeading
              eyebrow="Retours d’expérience"
              title="Adopté par les entreprises du Cameroun"
            />
            <div className="grid gap-6 md:grid-cols-3">
              {TESTIMONIALS.map(({ quote, initials, name, role }) => (
                <figure
                  className="border-border bg-card shadow-2xs flex min-h-56 flex-col justify-between rounded-2xl border p-6"
                  key={name}
                >
                  <div>
                    <div className="mb-3 flex gap-1 text-amber-500" aria-label="5 étoiles sur 5">
                      {Array.from({ length: 5 }, (_, index) => (
                        <Star className="size-4 fill-current" key={index} aria-hidden="true" />
                      ))}
                    </div>
                    <blockquote className="text-foreground text-sm leading-6">“{quote}”</blockquote>
                  </div>
                  <figcaption className="mt-6 flex items-center gap-3">
                    <span className="bg-primary text-primary-foreground shadow-2xs flex size-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold">
                      {initials}
                    </span>
                    <span>
                      <strong className="text-foreground block text-sm">{name}</strong>
                      <span className="text-muted-foreground text-xs">{role}</span>
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" className="bg-muted/30 px-4 py-16 md:px-6 md:py-20">
          <div className="border-border bg-card relative mx-auto max-w-[1440px] overflow-hidden rounded-3xl border p-8 shadow-md md:p-14">
            <div className="relative max-w-4xl">
              <div className="bg-secondary text-secondary-foreground shadow-2xs mb-5 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold">
                <ShieldCheck className="text-primary size-4" aria-hidden="true" /> Portail national
                certifié DGI &amp; MINFI
              </div>
              <h2 className="text-foreground text-3xl font-bold leading-tight md:text-4xl">
                Prêt à moderniser la gestion fiscale de votre entreprise ?
              </h2>
              <p className="text-muted-foreground mt-4 max-w-2xl text-base leading-7">
                Rejoignez les entreprises qui sécurisent leurs opérations sur le portail officiel et
                simplifiez vos démarches.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link
                  className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold shadow-sm transition-all"
                  href="/register"
                >
                  Créer un compte contribuable <UserRound className="size-4" aria-hidden="true" />
                </Link>
                <a
                  className="border-border bg-card text-foreground shadow-2xs hover:bg-muted inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-6 py-3 text-sm font-semibold transition-all"
                  href="#features"
                >
                  Consulter les fonctionnalités <FileText className="size-4" aria-hidden="true" />
                </a>
              </div>
              <div className="border-border text-muted-foreground mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t pt-5 text-xs">
                <a
                  className="hover:text-foreground inline-flex items-center gap-2 transition-colors"
                  href="tel:8200"
                >
                  <Headphones className="text-primary size-4" aria-hidden="true" /> Assistance
                  dédiée : <strong className="text-foreground">8200 (gratuit)</strong>
                </a>
                <a
                  className="hover:text-foreground inline-flex items-center gap-2 transition-colors"
                  href="tel:+237222201800"
                >
                  <Smartphone className="text-primary size-4" aria-hidden="true" /> Standard MINFI :{' '}
                  <strong className="text-foreground">+237 222 20 18 00</strong>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <AppFooter variant="compact" />
    </div>
  );
}

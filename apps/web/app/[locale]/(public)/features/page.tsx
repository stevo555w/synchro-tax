import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Cloud,
  Database,
  FileCheck2,
  FileText,
  Fingerprint,
  Landmark,
  LockKeyhole,
  Network,
  QrCode,
  Receipt,
  ShieldCheck,
  Smartphone,
  Users,
  WalletCards,
  Workflow,
  XCircle,
} from 'lucide-react';

import { Link } from '@/i18n/navigation';
import { PublicSiteHeader } from '@/components/layout/public-site-header';
import { AppFooter } from '@/components/layout/app-footer';
import { cn } from '@workspace/ui/lib/utils';

type Module = {
  id: string;
  number: string;
  category: string;
  title: string;
  description: string;
  benefits: { title: string; description: string }[];
  tags: string[];
  icon: LucideIcon;
  preview: 'accounting' | 'invoice' | 'declarations' | 'payments' | 'vault' | 'marketplace';
};

const MODULES: Module[] = [
  {
    id: 'comptabilite',
    number: '01',
    category: 'Comptabilité & DSF',
    title: 'Gestion comptable SYSCOHADA et liasses DSF',
    description:
      'Structurez vos opérations selon le plan comptable OHADA et préparez vos liasses fiscales au format attendu par la DGI.',
    benefits: [
      {
        title: 'Plan comptable OHADA',
        description: 'Organisation de vos comptes selon les standards régionaux.',
      },
      {
        title: 'Liasses DSF',
        description: 'Génération de fichiers structurés pour vos déclarations annuelles.',
      },
      {
        title: 'Contrôles d’équilibre',
        description: 'Vérifications automatiques pour limiter les incohérences de saisie.',
      },
    ],
    tags: ['SYSCOHADA', 'Liasses DSF', 'Bilan & Compte de résultat', 'Grand livre'],
    icon: Building2,
    preview: 'accounting',
  },
  {
    id: 'facturation',
    number: '02',
    category: 'Facturation certifiée',
    title: 'Facturation électronique normalisée SIF-DGI',
    description:
      'Émettez des factures conformes intégrant les mentions légales et le QR code de traçabilité validé par l’administration.',
    benefits: [
      {
        title: 'QR code de sécurité',
        description: 'Traçabilité des factures pour faciliter vos démarches de déduction.',
      },
      {
        title: 'Mentions obligatoires',
        description: 'Présence systématique du NIU et des informations légales.',
      },
      {
        title: 'Historique des factures',
        description: 'Conservation et consultation simplifiée de vos pièces commerciales.',
      },
    ],
    tags: ['QR Code SIF', 'Traçabilité DGI', 'TVA déductible', 'Mentions obligatoires'],
    icon: Receipt,
    preview: 'invoice',
  },
  {
    id: 'declarations',
    number: '03',
    category: 'Déclarations fiscales',
    title: 'Préparation et suivi des obligations fiscales',
    description:
      'Suivez vos échéances de TVA, d’acomptes et de retenues à la source dans un tableau de bord lisible.',
    benefits: [
      {
        title: 'Échéances claires',
        description: 'Calendrier des déclarations pour anticiper vos obligations.',
      },
      {
        title: 'Synthèse des calculs',
        description: 'Récapitulatif des montants estimés avant confirmation.',
      },
      {
        title: 'Historique des dépôts',
        description: 'Accès rapide à l’état de vos déclarations passées.',
      },
    ],
    tags: ['TVA mensuelle', 'Acomptes IS', 'Précompte sur achats', 'Calendrier fiscal'],
    icon: FileText,
    preview: 'declarations',
  },
  {
    id: 'telepaiement',
    number: '04',
    category: 'Paiements & Trésor',
    title: 'Règlement sécurisé des obligations fiscales',
    description:
      'Effectuez vos télépaiements via les canaux bancaires et mobiles agréés, avec confirmation des opérations.',
    benefits: [
      {
        title: 'Canaux diversifiés',
        description: 'Virements bancaires et solutions de paiement mobile compatibles.',
      },
      {
        title: 'Confirmation des paiements',
        description: 'Génération de quittances pour justifier vos règlements.',
      },
      {
        title: 'Suivi de trésorerie',
        description: 'Visibilité sur l’historique de vos opérations fiscales.',
      },
    ],
    tags: ['BEAC SYGMA', 'Mobile Money', 'Quittances officielles', 'Traçabilité bancaire'],
    icon: WalletCards,
    preview: 'payments',
  },
  {
    id: 'coffrefort',
    number: '05',
    category: 'Documents & Justificatifs',
    title: 'Archivage sécurisé de vos pièces fiscales',
    description:
      'Retrouvez vos attestations de non-redevance, déclarations et quittances dans un espace centralisé.',
    benefits: [
      {
        title: 'Attestations ANR',
        description: 'Téléchargement et consultation de vos attestations disponibles.',
      },
      {
        title: 'Centralisation des pièces',
        description: 'Moins de dispersion dans le suivi de vos documents.',
      },
      {
        title: 'Espace structuré',
        description: 'Organisation pensée pour simplifier les vérifications.',
      },
    ],
    tags: ['Attestation ANR', 'Quittances', 'Coffre sécurisé', 'Conformité ANTIC'],
    icon: ShieldCheck,
    preview: 'vault',
  },
  {
    id: 'marketplace',
    number: '06',
    category: 'Solutions compatibles',
    title: 'Catalogue d’outils de gestion connectables',
    description:
      'Découvrez des logiciels de gestion conçus par des éditeurs pour échanger avec les services du GUC.',
    benefits: [
      {
        title: 'Outils complémentaires',
        description: 'Solutions adaptées aux besoins de gestion courante des entreprises.',
      },
      {
        title: 'Échanges simplifiés',
        description: 'Possibilité de lier vos applications habituelles au guichet.',
      },
      {
        title: 'Écosystème transparent',
        description: 'Présentation des caractéristiques de chaque solution.',
      },
    ],
    tags: ['ERP connectés', 'API ouvertes', 'Éditeurs tiers', 'Gestion commerciale'],
    icon: Workflow,
    preview: 'marketplace',
  },
];

const METRICS = [
  { icon: Clock3, value: '5 min', label: 'Dépôt DSF certifié*' },
  { icon: QrCode, value: '100%', label: 'Factures SIF traçables*' },
  { icon: LockKeyhole, value: '10 ans', label: 'Archivage selon le cadre prévu*' },
  { icon: Network, value: '120+', label: 'Solutions dans le catalogue*' },
];

const COMPARISON = [
  {
    criterion: 'Préparation d’une déclaration',
    classic: 'Documents et saisies dispersés',
    guc: 'Un espace pour suivre vos démarches',
  },
  {
    criterion: 'Suivi des justificatifs',
    classic: 'Recherche dans plusieurs dossiers',
    guc: 'Documents regroupés dans votre espace',
  },
  {
    criterion: 'Échéances fiscales',
    classic: 'Suivi manuel des dates',
    guc: 'Vue centralisée des échéances',
  },
  {
    criterion: 'Historique des opérations',
    classic: 'Consultation auprès de plusieurs services',
    guc: 'Éléments liés à vos démarches accessibles au même endroit',
  },
  {
    criterion: 'Outils de gestion',
    classic: 'Logiciels utilisés séparément',
    guc: 'Catalogue de solutions de gestion consultable',
  },
];

function PageHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mx-auto mb-8 max-w-3xl text-center md:mb-12">
      <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">{eyebrow}</p>
      <h2 className="text-foreground mt-2 text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
        {title}
      </h2>
      <p className="text-muted-foreground mx-auto mt-3 max-w-2xl text-sm leading-6 sm:text-base sm:leading-7">
        {description}
      </p>
    </div>
  );
}

function DemoLabel() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
      <span className="size-1.5 rounded-full bg-amber-500" />
      Données de démonstration
    </span>
  );
}

function ModulePreview({ preview }: { preview: Module['preview'] }) {
  if (preview === 'accounting') {
    return (
      <div className="border-border bg-card shadow-2xs rounded-2xl border p-5 sm:p-6">
        <div className="border-border flex items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-3">
            <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-xl text-xs font-bold">
              DSF
            </span>
            <div>
              <p className="text-foreground text-sm font-bold">Générateur DSF</p>
              <p className="text-muted-foreground text-xs">Exercice de démonstration</p>
            </div>
          </div>
          <DemoLabel />
        </div>
        <div className="border-border/70 bg-muted/30 mt-4 flex items-center justify-between gap-4 rounded-xl border p-3.5">
          <div>
            <p className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wide">
              Grand livre
            </p>
            <p className="text-foreground mt-1 text-sm font-bold">Équilibre vérifié</p>
          </div>
          <span className="flex size-9 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Check className="size-5" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-3 space-y-2">
          {[
            ['Classe 1 · Capitaux propres', '145 000 000 XAF'],
            ['Classe 2 · Immobilisations', '82 450 000 XAF'],
            ['Classe 3 · Stocks', '21 300 000 XAF'],
          ].map(([label, amount]) => (
            <div
              key={label}
              className="border-border/50 flex items-center justify-between gap-3 border-b py-2 text-xs"
            >
              <span className="text-muted-foreground">{label}</span>
              <span className="text-foreground shrink-0 font-medium tabular-nums">{amount}</span>
            </div>
          ))}
        </div>
        <div className="bg-muted/40 mt-4 flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
          <span className="text-muted-foreground text-xs">État de préparation</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Prêt à vérifier
          </span>
        </div>
      </div>
    );
  }

  if (preview === 'invoice') {
    return (
      <div className="border-border bg-card shadow-2xs rounded-2xl border p-5 sm:p-6">
        <div className="border-border/70 bg-muted/30 flex items-center justify-between gap-3 rounded-xl border p-3.5">
          <div className="flex items-center gap-3">
            <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-xl text-xs font-bold">
              SIF
            </span>
            <div>
              <p className="text-foreground text-sm font-bold">Facture de démonstration</p>
              <p className="text-muted-foreground text-xs">Référence F-2025-00482</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Émise
          </span>
        </div>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-foreground text-sm font-bold">Cameroun Solutions SARL</p>
            <p className="text-muted-foreground mt-1 text-xs">Document fictif · Douala</p>
          </div>
          <div className="border-border bg-muted/40 text-primary flex size-14 items-center justify-center rounded-xl border">
            <QrCode className="size-9" aria-hidden="true" />
          </div>
        </div>
        <div className="bg-muted/40 mt-4 space-y-2 rounded-xl p-3.5 text-xs">
          <div className="text-muted-foreground flex justify-between gap-3">
            <span>Prestation de services</span>
            <span className="text-foreground font-medium tabular-nums">450 000 XAF</span>
          </div>
          <div className="text-muted-foreground flex justify-between gap-3">
            <span>Taxes estimées</span>
            <span className="text-foreground font-medium tabular-nums">86 625 XAF</span>
          </div>
          <div className="border-border text-foreground flex justify-between gap-3 border-t pt-2 font-bold">
            <span>Total indicatif</span>
            <span className="tabular-nums">536 625 XAF</span>
          </div>
        </div>
        <p className="text-muted-foreground mt-3 flex items-center gap-2 text-[10px]">
          <Fingerprint className="text-primary size-4 shrink-0" aria-hidden="true" />
          Aperçu visuel uniquement — aucune facture réelle n’est émise.
        </p>
      </div>
    );
  }

  if (preview === 'declarations') {
    return (
      <div className="border-border bg-card shadow-2xs rounded-2xl border p-5 sm:p-6">
        <div className="border-border flex items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="text-primary size-5" aria-hidden="true" />
            <div>
              <p className="text-foreground text-sm font-bold">Échéances fiscales</p>
              <p className="text-muted-foreground text-xs">Calendrier de démonstration</p>
            </div>
          </div>
          <DemoLabel />
        </div>
        <div className="mt-3 space-y-2">
          {[
            { name: 'TVA · Déclaration mensuelle', due: '15 mars', status: 'À préparer' },
            { name: 'Acompte IS · 1er trimestre', due: '20 mars', status: 'À venir' },
            { name: 'Déclaration sociale', due: '25 mars', status: 'À venir' },
          ].map(({ name, due, status }, index) => (
            <div
              key={name}
              className="border-border/70 bg-muted/30 flex items-center gap-3 rounded-xl border p-3"
            >
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                  index === 0
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-foreground truncate text-xs font-semibold">{name}</p>
                <p className="text-muted-foreground mt-0.5 text-[10px]">Échéance : {due}</p>
              </div>
              <span className="border-border bg-card text-foreground shrink-0 rounded-md border px-2 py-1 text-[10px] font-medium">
                {status}
              </span>
            </div>
          ))}
        </div>
        <div className="bg-muted/40 text-foreground mt-3 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs">
          <CheckCircle2 className="text-primary size-4 shrink-0" aria-hidden="true" />
          Vos échéances regroupées dans un seul espace.
        </div>
      </div>
    );
  }

  if (preview === 'payments') {
    return (
      <div className="border-border bg-card shadow-2xs rounded-2xl border p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Banknote className="text-primary size-5" aria-hidden="true" />
            <div>
              <p className="text-foreground text-sm font-bold">Moyens de règlement</p>
              <p className="text-muted-foreground text-xs">Exemples présentés</p>
            </div>
          </div>
          <DemoLabel />
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { icon: Landmark, name: 'BEAC', detail: 'Virement' },
            { icon: Smartphone, name: 'Orange', detail: 'Money' },
            { icon: Smartphone, name: 'MTN', detail: 'MoMo' },
          ].map(({ icon: Icon, name, detail }) => (
            <div
              key={name}
              className="border-border/60 bg-muted/30 flex flex-col items-center rounded-xl border px-2 py-3 text-center"
            >
              <Icon className="text-primary size-5" aria-hidden="true" />
              <span className="text-foreground mt-2 text-xs font-bold">{name}</span>
              <span className="text-muted-foreground text-[10px]">{detail}</span>
            </div>
          ))}
        </div>
        <div className="border-border/70 bg-muted/30 mt-3 rounded-xl border p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-foreground text-xs font-bold">Reçu de démonstration</p>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              Exemple
            </span>
          </div>
          <div className="text-muted-foreground mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <span>Référence : DEMO-2025-00491</span>
            <span>Montant : 125 000 XAF</span>
            <span>Statut : réglé (fictif)</span>
            <span>Justificatif : aperçu uniquement</span>
          </div>
        </div>
      </div>
    );
  }

  if (preview === 'vault') {
    return (
      <div className="border-border bg-card shadow-2xs rounded-2xl border p-5 sm:p-6">
        <div className="border-border flex items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-3">
            <span className="bg-secondary text-secondary-foreground flex size-9 items-center justify-center rounded-xl">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-foreground text-sm font-bold">Documents de l’espace</p>
              <p className="text-muted-foreground text-xs">Aperçu de démonstration</p>
            </div>
          </div>
          <DemoLabel />
        </div>
        <div className="border-border bg-muted/30 mt-3 rounded-xl border p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="border-border bg-card text-primary flex size-8 shrink-0 items-center justify-center rounded-lg border">
                <FileCheck2 className="size-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-foreground text-xs font-bold">Attestation de non-redevance</p>
                <p className="text-muted-foreground mt-0.5 text-[10px]">
                  ANR-DEMO-2025-0142 · Exemple
                </p>
              </div>
            </div>
            <span className="rounded-md bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
              Valide*
            </span>
          </div>
        </div>
        <div className="mt-2 space-y-2">
          {[
            ['Déclaration fiscale', 'PDF · Démonstration'],
            ['Justificatif de paiement', 'PDF · Démonstration'],
          ].map(([name, meta]) => (
            <div
              key={name}
              className="border-border/70 flex items-center gap-2 rounded-xl border px-3 py-2.5"
            >
              <FileText className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
              <span className="text-foreground min-w-0 flex-1 truncate text-xs font-medium">
                {name}
              </span>
              <span className="text-muted-foreground text-[10px]">{meta}</span>
            </div>
          ))}
        </div>
        <p className="text-muted-foreground mt-3 text-[10px] leading-4">
          *État fictif affiché à titre d’illustration.
        </p>
      </div>
    );
  }

  return (
    <div className="border-border bg-card shadow-2xs rounded-2xl border p-5 sm:p-6">
      <div className="border-border flex items-center justify-between gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-xl">
            <Cloud className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-foreground text-sm font-bold">Solutions de gestion</p>
            <p className="text-muted-foreground text-xs">Catalogue de démonstration</p>
          </div>
        </div>
        <DemoLabel />
      </div>
      <div className="mt-3 space-y-2">
        {[
          { icon: Database, name: 'NovaBooks Cloud ERP', category: 'Comptabilité' },
          { icon: Building2, name: 'StockPilot Distribution', category: 'Stocks & logistique' },
          { icon: Users, name: 'ComptaCEMAC Mobile', category: 'Gestion simplifiée' },
        ].map(({ icon: Icon, name, category }) => (
          <div
            key={name}
            className="border-border/70 hover:bg-muted/40 flex items-center gap-3 rounded-xl border p-3 transition-colors"
          >
            <span className="bg-secondary text-secondary-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-foreground truncate text-xs font-bold">{name}</p>
              <p className="text-muted-foreground mt-0.5 text-[10px]">{category}</p>
            </div>
            <BadgeCheck className="text-primary size-4 shrink-0" aria-label="Solution présentée" />
          </div>
        ))}
      </div>
      <Link
        href="/marketplace"
        className="bg-secondary text-secondary-foreground hover:bg-secondary/80 mt-3 flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors"
      >
        Parcourir la marketplace <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
}

function ModuleSection({ module, index }: { module: Module; index: number }) {
  const Icon = module.icon;
  const visualFirst = index % 2 === 1;

  const content = (
    <div className={`flex flex-col gap-4 ${visualFirst ? 'lg:order-2' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="bg-secondary text-secondary-foreground shadow-2xs rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">
          Module {module.number}
        </span>
        <span className="text-muted-foreground text-xs">· {module.category}</span>
      </div>
      <div className="flex items-start gap-3.5">
        <span className="bg-secondary text-secondary-foreground shadow-2xs mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-xl">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <h2 className="text-foreground text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
          {module.title}
        </h2>
      </div>
      <p className="text-muted-foreground text-sm leading-relaxed">{module.description}</p>
      <div className="border-border bg-card shadow-2xs rounded-2xl border p-5">
        <h3 className="text-foreground flex items-center gap-2 text-sm font-bold">
          <BadgeCheck className="text-primary size-4" aria-hidden="true" />
          Bénéfices pour votre organisation
        </h3>
        <ul className="mt-3.5 space-y-3">
          {module.benefits.map((benefit) => (
            <li key={benefit.title} className="flex items-start gap-2.5">
              <CheckCircle2 className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="text-muted-foreground text-xs leading-5">
                <span className="text-foreground font-semibold">{benefit.title} :</span>{' '}
                {benefit.description}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        {module.tags.map((tag) => (
          <span
            key={tag}
            className="bg-muted text-foreground/80 rounded-full px-3 py-1 text-xs font-medium"
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );

  const visual = (
    <div className={`min-w-0 ${visualFirst ? 'lg:order-1' : ''}`}>
      <ModulePreview preview={module.preview} />
    </div>
  );

  return (
    <section
      id={module.id}
      key={module.id}
      className="grid scroll-mt-28 items-center gap-8 lg:grid-cols-2 lg:gap-12"
    >
      {visualFirst ? (
        <>
          {visual}
          {content}
        </>
      ) : (
        <>
          {content}
          {visual}
        </>
      )}
    </section>
  );
}

export default function FeaturesPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col transition-colors">
      <PublicSiteHeader currentPath="/features" />

      <main className="flex-1">
        <section className="border-border bg-muted/40 relative overflow-hidden border-b py-10 md:py-16">
          <div className="bg-primary/10 pointer-events-none absolute -left-32 -top-32 size-96 rounded-full blur-3xl" />
          <div className="bg-primary/5 pointer-events-none absolute -right-32 top-1/3 size-[32rem] rounded-full blur-3xl" />
          <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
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
                Fonctionnalités
              </span>
            </nav>
            <div className="max-w-4xl">
              <span className="bg-secondary text-secondary-foreground shadow-2xs inline-flex rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em]">
                Fonctionnalités complètes de la suite GUC
              </span>
              <h1 className="text-foreground mt-4 text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-[44px] lg:leading-[1.18]">
                Une suite intégrée d’outils fiscaux, comptables et commerciaux
              </h1>
              <p className="text-muted-foreground mt-4 max-w-3xl text-sm leading-6 sm:text-base sm:leading-7">
                Découvrez les services du Guichet Unique du Contribuable, conçus pour regrouper vos
                démarches administratives et vous aider à suivre vos obligations fiscales.
              </p>
            </div>

            {/* Accès rapide */}
            <div className="mt-7 flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground mr-1 text-[11px] font-semibold uppercase tracking-wide">
                Accès rapide :
              </span>
              {MODULES.map((module) => (
                <a
                  key={module.id}
                  href={`#${module.id}`}
                  className="border-border bg-card text-foreground shadow-2xs hover:bg-primary hover:text-primary-foreground inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors"
                >
                  <module.icon className="size-3.5" aria-hidden="true" />
                  {module.number === '01'
                    ? 'Comptabilité & DSF'
                    : module.number === '02'
                      ? 'Facturation SIF'
                      : module.number === '03'
                        ? 'Télé-déclarations'
                        : module.number === '04'
                          ? 'Télépaiement'
                          : module.number === '05'
                            ? 'Documents & ANR'
                            : 'Marketplace SaaS'}
                </a>
              ))}
            </div>

            {/* Indicateurs clés */}
            <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {METRICS.map(({ icon: Icon, value, label }) => (
                <div
                  key={label}
                  className="border-border bg-card shadow-2xs hover:shadow-xs flex items-center gap-3.5 rounded-2xl border p-4 transition-shadow"
                >
                  <span className="bg-secondary text-secondary-foreground flex size-10 shrink-0 items-center justify-center rounded-xl">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-foreground text-xl font-bold tabular-nums">{value}</p>
                    <p className="text-muted-foreground text-xs leading-4">{label}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground mt-3 text-xs leading-4">
              *Indicateurs illustratifs issus du design de démonstration.
            </p>
          </div>
        </section>

        {/* Modules détaillés */}
        <div className="mx-auto flex max-w-[1440px] flex-col gap-16 px-4 py-16 sm:px-6 md:gap-24 md:py-20 lg:px-8">
          {MODULES.map((module, index) => (
            <ModuleSection key={module.id} module={module} index={index} />
          ))}
        </div>

        {/* Comparatif de productivité */}
        <section className="border-border bg-muted/30 border-y px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            <PageHeading
              eyebrow="Productivité & suivi"
              title="Une gestion centralisée pour vos démarches fiscales"
              description="Comparez le suivi manuel de démarches dispersées avec les avantages d’un espace numérique organisé."
            />
            <div className="border-border bg-card overflow-hidden rounded-2xl border shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left">
                  <thead>
                    <tr className="border-border bg-muted/50 border-b">
                      <th className="text-foreground px-6 py-4 text-xs font-bold uppercase tracking-wider">
                        Critère d’évaluation
                      </th>
                      <th className="text-muted-foreground px-6 py-4 text-xs font-bold uppercase tracking-wider">
                        Gestion traditionnelle
                      </th>
                      <th className="text-primary px-6 py-4 text-xs font-bold uppercase tracking-wider">
                        Plateforme GUC
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y text-xs sm:text-sm">
                    {COMPARISON.map(({ criterion, classic, guc }) => (
                      <tr key={criterion} className="hover:bg-muted/30 transition-colors">
                        <td className="text-foreground px-6 py-4 font-semibold">{criterion}</td>
                        <td className="text-muted-foreground px-6 py-4">
                          <span className="flex items-center gap-2">
                            <XCircle className="text-destructive/80 size-4 shrink-0" />
                            {classic}
                          </span>
                        </td>
                        <td className="text-foreground px-6 py-4 font-medium">
                          <span className="text-primary flex items-center gap-2 font-semibold">
                            <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                            {guc}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Bannière d'accès direct */}
        <section className="px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="border-border from-primary/10 via-background to-secondary/30 mx-auto max-w-[1440px] rounded-3xl border bg-gradient-to-br p-8 text-center sm:p-12">
            <h2 className="text-foreground text-2xl font-bold tracking-tight sm:text-3xl">
              Prêt à explorer les fonctionnalités de votre organisation ?
            </h2>
            <p className="text-muted-foreground mx-auto mt-3 max-w-2xl text-sm leading-relaxed sm:text-base">
              Créez un compte ou connectez-vous pour configurer vos liasses DSF, factures SIF et
              déclarations fiscales.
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

      <AppFooter variant="compact" />
    </div>
  );
}

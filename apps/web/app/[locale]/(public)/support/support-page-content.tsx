'use client';

import { useMemo, useState, type ChangeEvent } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  ChevronDown,
  CloudUpload,
  Headphones,
  Home,
  Mail,
  MapPin,
  MessageSquareText,
  Phone,
  Search,
  Send,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react';

import { Link } from '@/i18n/navigation';
import { PublicSiteHeader } from '@/components/layout/public-site-header';
import { AppFooter } from '@/components/layout/app-footer';
import { cn } from '@workspace/ui/lib/utils';

const CATEGORIES = [
  { id: 'all', label: 'Toutes les questions' },
  { id: 'account', label: 'Généralités & compte' },
  { id: 'declarations', label: 'Déclarations & TVA SIF' },
  { id: 'payments', label: 'Télépaiements BEAC' },
  { id: 'marketplace', label: 'Marketplace SaaS' },
  { id: 'security', label: 'Sécurité & normes' },
] as const;

type CategoryId = (typeof CATEGORIES)[number]['id'];

const QUICK_SEARCHES = [
  { label: 'Obtenir mon attestation ANR', query: 'attestation non-redevance' },
  { label: 'Facturation électronique SIF', query: 'facture sif qr code' },
  { label: 'Règlement BEAC SYGMA', query: 'télépaiement beac' },
  { label: 'Création compte NIU', query: 'création compte niu' },
];

const FAQS = [
  {
    category: 'account',
    question: 'Comment obtenir ou rattacher mon Numéro d’Identifiant Unique (NIU) ?',
    answer:
      'Votre NIU est attribué lors de l’immatriculation fiscale auprès de la Direction Générale des Impôts. Sur le GUC, il vous suffit de renseigner ce numéro lors de votre inscription pour synchroniser automatiquement vos informations d’entreprise certifiées.',
    keywords: 'niu immatriculation inscription rattachement compte dgi',
    icon: ShieldCheck,
  },
  {
    category: 'account',
    question: 'Puis-je gérer plusieurs filiales ou établissements depuis un seul profil ?',
    answer:
      'Oui. L’architecture du guichet unique prend en charge la gestion multi-entités. Depuis votre espace, vous pouvez basculer d’une organisation à une autre selon vos habilitations professionnelles.',
    keywords: 'filiales multi-societes multi-comptes etablissements groupe',
    icon: ShieldCheck,
  },
  {
    category: 'declarations',
    question: 'Comment fonctionne la facturation normalisée SIF avec QR code ?',
    answer:
      'Chaque facture émise via un logiciel compatible avec le GUC reçoit un identifiant et un QR code officiel certifié par l’administration fiscale. Ce mécanisme assure l’authenticité des pièces et sécurise vos droits à déduction de TVA.',
    keywords: 'facture sif qr code tva normalisee deduction controle dgi',
    icon: ShieldCheck,
  },
  {
    category: 'declarations',
    question: 'Quel est le calendrier de dépôt de la liasse fiscale DSF ?',
    answer:
      'Conformément aux directives de la DGI et au Code Général des Impôts, les liasses DSF selon le référentiel OHADA doivent être déposées au plus tard le 15 mars suivant la clôture de l’exercice fiscal.',
    keywords: 'liasse dsf delai echeance 15 mars calendrier ohada',
    icon: ShieldCheck,
  },
  {
    category: 'payments',
    question: 'Quels sont les moyens de paiement acceptés pour régler mes impôts ?',
    answer:
      'Le GUC intègre la passerelle interbancaire officielle BEAC SYGMA pour les virements de compte à compte, ainsi que les solutions Mobile Money (Orange Money, MTN MoMo) pour les montants autorisés. Une quittance officielle est délivrée dès confirmation du règlement.',
    keywords: 'paiement reglement beac sygma virement orange money mtn momo quittance',
    icon: ShieldCheck,
  },
  {
    category: 'marketplace',
    question: 'Comment connecter mon logiciel comptable ou ERP existant au GUC ?',
    answer:
      'Les éditeurs certifiés de notre marketplace disposent de connecteurs API homologués. Consultez le catalogue pour vérifier si votre outil est compatible ou rapprochez-vous de votre éditeur habituel.',
    keywords: 'marketplace erp connecteur api novabooks logiciel integration',
    icon: ShieldCheck,
  },
  {
    category: 'security',
    question: 'Comment sont protégées mes données comptables et déclaratives ?',
    answer:
      'Toutes les transactions et pièces archivées sur le GUC bénéficient d’un chiffrement de niveau bancaire, d’une infrastructure souveraine opérée au Cameroun et d’audits réguliers sous la supervision de l’ANTIC et du MINFI.',
    keywords: 'securite chiffrement antic souverainete confidentialite donnees',
    icon: ShieldCheck,
  },
];

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr');
}

export default function SupportPageContent() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryId>('all');
  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState('');
  const [appointmentMessage, setAppointmentMessage] = useState('');

  const visibleFaqs = useMemo(() => {
    const search = normalize(query.trim());
    return FAQS.filter((faq) => {
      const matchesCategory = category === 'all' || faq.category === category;
      const matchesSearch =
        search.length === 0 ||
        normalize(`${faq.question} ${faq.answer} ${faq.keywords}`).includes(search);
      return matchesCategory && matchesSearch;
    });
  }, [category, query]);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setFileError('');
    setFileName('');
    if (!file) return;

    const allowedExtension = /\.(pdf|png|jpe?g|xml)$/i.test(file.name);
    if (!allowedExtension) {
      setFileError('Format non accepté. Choisissez un fichier PDF, PNG, JPG ou XML.');
      event.currentTarget.value = '';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setFileError('Le fichier dépasse la limite de 10 Mo.');
      event.currentTarget.value = '';
      return;
    }

    setFileName(file.name);
  }

  function runQuickSearch(value: string) {
    setCategory('all');
    setQuery(value);
    document.getElementById('faq-search')?.focus();
  }

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col transition-colors">
      <PublicSiteHeader currentPath="/support" />

      <main className="flex-1">
        {/* Hero Section avec Recherche */}
        <section className="border-border from-muted/50 via-background to-background relative overflow-hidden border-b bg-gradient-to-b py-10 md:py-16">
          <div className="bg-primary/10 pointer-events-none absolute -right-20 -top-20 size-80 rounded-full blur-3xl" />
          <div className="bg-primary/5 pointer-events-none absolute -bottom-16 left-1/4 size-72 rounded-full blur-3xl" />
          <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
            <nav
              aria-label="Fil d’Ariane"
              className="text-muted-foreground mb-6 flex items-center justify-center gap-2 text-xs"
            >
              <Link
                href="/"
                className="hover:text-primary inline-flex items-center gap-1.5 transition-colors"
              >
                <Home className="size-3.5" aria-hidden="true" />
                Accueil
              </Link>
              <span aria-hidden="true" className="text-border">
                /
              </span>
              <span className="text-foreground font-semibold" aria-current="page">
                FAQ &amp; Contact
              </span>
            </nav>
            <div className="mx-auto max-w-3xl text-center">
              <span className="bg-secondary text-secondary-foreground shadow-2xs inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold uppercase tracking-wide">
                <span className="bg-primary size-2 rounded-full" />
                Centre d’aide et assistance contribuable
              </span>
              <h1 className="text-foreground mt-4 text-3xl font-bold leading-tight tracking-tight sm:text-4xl md:text-5xl">
                Comment pouvons-nous vous aider aujourd’hui ?
              </h1>
              <p className="text-muted-foreground mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed sm:text-base">
                Trouvez rapidement des réponses claires à vos questions ou découvrez les coordonnées
                d’assistance dédiées.
              </p>

              {/* Champ de recherche */}
              <div className="border-border bg-card mx-auto mt-8 flex max-w-2xl flex-col gap-2 rounded-2xl border p-2.5 shadow-sm sm:flex-row">
                <label htmlFor="faq-search" className="sr-only">
                  Rechercher dans les questions fréquentes
                </label>
                <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3">
                  <Search className="text-primary size-5 shrink-0" aria-hidden="true" />
                  <input
                    id="faq-search"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.currentTarget.value)}
                    placeholder="Rechercher une question, une démarche (ex. NIU, TVA, SIF)…"
                    className="text-foreground placeholder:text-muted-foreground min-h-10 w-full bg-transparent text-sm outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    document.getElementById('faq-list')?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold shadow-sm transition-all"
                >
                  Rechercher <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>

              {/* Suggestions de recherche */}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <span className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wide">
                  Suggestions :
                </span>
                {QUICK_SEARCHES.map(({ label, query: quickQuery }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => runQuickSearch(quickQuery)}
                    className="border-border/70 bg-card text-foreground hover:bg-muted hover:border-primary/40 shadow-2xs rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section FAQ Interactive */}
        <section id="faq-list" className="px-4 py-12 sm:px-6 md:py-16 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            <div className="border-border mb-8 flex flex-col justify-between gap-3 border-b pb-4 md:flex-row md:items-end">
              <div>
                <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">
                  Base de connaissances
                </p>
                <h2 className="text-foreground mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                  Foire aux questions
                </h2>
              </div>
              <p className="text-muted-foreground text-xs">
                Informations indicatives conformes au cadre réglementaire en vigueur.
              </p>
            </div>

            {/* Onglets Filtres FAQ */}
            <div className="-mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-2">
              {CATEGORIES.map((item) => {
                const isActive = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setCategory(item.id)}
                    className={cn(
                      'shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-all',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Grille des accordéons */}
            {visibleFaqs.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {visibleFaqs.map((faq) => {
                  const Icon = faq.icon;
                  return (
                    <details
                      key={faq.question}
                      className="border-border bg-card shadow-2xs hover:shadow-xs group rounded-2xl border p-5 transition-all"
                    >
                      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
                        <span className="flex items-start gap-3.5">
                          <span className="bg-secondary text-secondary-foreground shadow-2xs flex size-9 shrink-0 items-center justify-center rounded-xl">
                            <Icon className="size-4.5" aria-hidden="true" />
                          </span>
                          <span className="text-foreground pt-1 text-sm font-bold leading-snug">
                            {faq.question}
                          </span>
                        </span>
                        <ChevronDown
                          className="size-4.5 text-muted-foreground mt-1.5 shrink-0 transition-transform group-open:rotate-180"
                          aria-hidden="true"
                        />
                      </summary>
                      <p className="border-border/70 text-muted-foreground ml-12 mt-3.5 border-t pt-3.5 text-xs leading-relaxed">
                        {faq.answer}
                      </p>
                    </details>
                  );
                })}
              </div>
            ) : (
              <div className="border-border bg-card rounded-2xl border border-dashed px-5 py-16 text-center">
                <Search className="text-muted-foreground mx-auto size-7" aria-hidden="true" />
                <p className="text-foreground mt-3 text-base font-bold">
                  Aucune question ne correspond à votre recherche.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategory('all');
                  }}
                  className="text-primary mt-3 text-xs font-semibold hover:underline"
                >
                  Effacer les filtres
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Section Formulaire de Contact & Coordonnées */}
        <section
          id="contact"
          className="border-border bg-muted/30 border-y px-4 py-12 sm:px-6 md:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1440px]">
            <div className="mx-auto mb-10 max-w-2xl text-center">
              <p className="text-primary text-xs font-semibold uppercase tracking-[0.14em]">
                Assistance contribuable
              </p>
              <h2 className="text-foreground mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Transmettre une demande ou joindre un conseiller
              </h2>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                Remplissez les détails de votre démarche pour obtenir un accompagnement
                personnalisé.
              </p>
            </div>

            <div className="text-muted-foreground mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
              <p>
                La création de ticket en ligne n’est pas encore reliée à une route utilisateur. Le
                formulaire est désactivé et ne transmettra aucune donnée.
              </p>
              <a
                className="text-primary mt-2 inline-flex items-center gap-2 font-semibold hover:underline"
                href="mailto:support@guc.cm"
              >
                Contacter le support par e-mail <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            </div>
            <div className="grid items-start gap-8 lg:grid-cols-12">
              {/* Formulaire */}
              <form className="border-border bg-card space-y-4 rounded-3xl border p-6 shadow-sm lg:col-span-7">
                <fieldset disabled className="contents">
                  <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b pb-4">
                    <div className="flex items-center gap-3">
                      <span className="bg-secondary text-secondary-foreground shadow-2xs flex size-10 items-center justify-center rounded-xl">
                        <MessageSquareText className="size-5" aria-hidden="true" />
                      </span>
                      <h3 className="text-foreground text-sm font-bold">Formulaire d’assistance</h3>
                    </div>
                    <span className="bg-secondary text-secondary-foreground rounded-md px-2.5 py-1 text-[10px] font-semibold">
                      Assistance GUC
                    </span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="support-name"
                        className="text-foreground text-xs font-semibold"
                      >
                        Nom complet *
                      </label>
                      <input
                        id="support-name"
                        name="name"
                        autoComplete="name"
                        required
                        maxLength={120}
                        placeholder="Ex. Jean-Paul Mbarga"
                        className="border-border bg-background text-foreground focus:border-primary focus:ring-primary/20 mt-1.5 min-h-10 w-full rounded-xl border px-3 text-sm outline-none transition focus:ring-2"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="support-email"
                        className="text-foreground text-xs font-semibold"
                      >
                        Adresse e-mail *
                      </label>
                      <input
                        id="support-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={254}
                        placeholder="direction@entreprise.cm"
                        className="border-border bg-background text-foreground focus:border-primary focus:ring-primary/20 mt-1.5 min-h-10 w-full rounded-xl border px-3 text-sm outline-none transition focus:ring-2"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="support-niu"
                        className="text-foreground text-xs font-semibold"
                      >
                        NIU de l’entreprise *
                      </label>
                      <input
                        id="support-niu"
                        name="niu"
                        required
                        minLength={13}
                        maxLength={15}
                        pattern="[A-Za-z0-9]{13,15}"
                        title="Saisissez un NIU de 13 à 15 caractères alphanumériques."
                        placeholder="M012345678901A"
                        className="border-border bg-background text-foreground focus:border-primary focus:ring-primary/20 mt-1.5 min-h-10 w-full rounded-xl border px-3 text-sm uppercase outline-none transition focus:ring-2"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="support-regime"
                        className="text-foreground text-xs font-semibold"
                      >
                        Régime / statut fiscal *
                      </label>
                      <select
                        id="support-regime"
                        name="regime"
                        required
                        defaultValue=""
                        className="border-border bg-background text-foreground focus:border-primary focus:ring-primary/20 mt-1.5 min-h-10 w-full rounded-xl border px-3 text-sm outline-none transition focus:ring-2"
                      >
                        <option value="" disabled>
                          Choisir une option
                        </option>
                        <option value="dge">Direction des Grandes Entreprises (DGE)</option>
                        <option value="cime">
                          Centre des Impôts des Moyennes Entreprises (CIME)
                        </option>
                        <option value="cdi">Centre Déconcentré des Impôts (CDI)</option>
                        <option value="onecca">Mandataire / Expert-comptable</option>
                        <option value="other">Autre situation</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="support-subject"
                      className="text-foreground text-xs font-semibold"
                    >
                      Objet de la demande *
                    </label>
                    <select
                      id="support-subject"
                      name="subject"
                      required
                      defaultValue=""
                      className="border-border bg-background text-foreground focus:border-primary focus:ring-primary/20 mt-1.5 min-h-10 w-full rounded-xl border px-3 text-sm outline-none transition focus:ring-2"
                    >
                      <option value="" disabled>
                        Choisir un sujet
                      </option>
                      <option value="declarations">Déclaration (DSF, TVA, acomptes)</option>
                      <option value="payment">Télépaiement ou quittance</option>
                      <option value="sif">Facturation électronique SIF</option>
                      <option value="marketplace">Marketplace et logiciels SaaS</option>
                      <option value="anr">Attestation ANR ou quitus</option>
                      <option value="other">Autre demande</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="support-details"
                      className="text-foreground text-xs font-semibold"
                    >
                      Détails de votre demande *
                    </label>
                    <textarea
                      id="support-details"
                      name="details"
                      required
                      minLength={10}
                      maxLength={3000}
                      rows={4}
                      placeholder="Décrivez votre besoin sans inclure de mot de passe, code OTP ou donnée bancaire confidentielle."
                      className="border-border bg-background text-foreground focus:border-primary focus:ring-primary/20 mt-1.5 w-full resize-y rounded-xl border px-3 py-2.5 text-sm leading-relaxed outline-none transition focus:ring-2"
                    />
                  </div>

                  <div>
                    <label htmlFor="support-file" className="text-foreground text-xs font-semibold">
                      Pièce jointe (facultative, 10 Mo max.)
                    </label>
                    <label
                      htmlFor="support-file"
                      className="border-border bg-muted/30 hover:bg-muted/50 mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-5 text-center transition"
                    >
                      <CloudUpload className="text-muted-foreground size-6" aria-hidden="true" />
                      <span className="text-foreground mt-2 text-xs font-semibold">
                        Cliquez pour choisir un fichier
                      </span>
                      <span className="text-muted-foreground mt-0.5 text-[10px]">
                        PDF, PNG, JPG ou XML · 10 Mo max.
                      </span>
                      {fileName && (
                        <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <Check className="size-3.5" aria-hidden="true" />
                          {fileName}
                        </span>
                      )}
                    </label>
                    <input
                      id="support-file"
                      name="attachment"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.xml,application/pdf,image/png,image/jpeg,text/xml,application/xml"
                      onChange={chooseFile}
                      className="sr-only"
                    />
                    {fileError && (
                      <p role="alert" className="text-destructive mt-1.5 text-xs font-medium">
                        {fileError}
                      </p>
                    )}
                  </div>

                  <div className="border-border flex flex-col items-start justify-between gap-3 border-t pt-4 sm:flex-row sm:items-center">
                    <p className="text-muted-foreground flex items-start gap-2 text-[10px] leading-4">
                      <ShieldCheck
                        className="text-primary mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      Vos données sont traitées dans le respect du cadre de confiance national.
                    </p>
                    <button
                      type="button"
                      disabled
                      className="bg-primary text-primary-foreground inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-xs font-semibold opacity-60 sm:w-auto"
                    >
                      Envoi en ligne indisponible <Send className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </fieldset>
              </form>

              {/* Aside Coordonnées */}
              <aside className="space-y-4 lg:col-span-5">
                <div className="border-border from-primary via-primary/90 to-primary/80 text-primary-foreground rounded-3xl border bg-gradient-to-br p-6 shadow-md">
                  <span className="bg-primary-foreground/15 text-primary-foreground inline-flex rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
                    Ligne verte sans frais
                  </span>
                  <p className="text-primary-foreground/80 mt-4 text-[10px] font-semibold uppercase tracking-wider">
                    Assistance usagers
                  </p>
                  <a
                    href="tel:8200"
                    className="mt-1 inline-block text-3xl font-extrabold tracking-tight"
                  >
                    8200
                  </a>
                  <p className="text-primary-foreground/80 mt-2 text-xs leading-relaxed">
                    Numéro gratuit accessible du lundi au vendredi, de 7h30 à 15h30.
                  </p>
                </div>

                <div className="border-border bg-card shadow-2xs space-y-4 rounded-3xl border p-6">
                  <h3 className="text-foreground text-sm font-bold">Contacts &amp; bureaux</h3>
                  <div className="flex items-start gap-3.5">
                    <span className="bg-secondary text-secondary-foreground shadow-2xs flex size-9 shrink-0 items-center justify-center rounded-xl">
                      <Phone className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-foreground text-xs font-bold">Standard DGI central</p>
                      <a
                        href="tel:+237222201800"
                        className="text-muted-foreground hover:text-primary mt-0.5 block text-xs transition-colors"
                      >
                        +237 222 20 18 00
                      </a>
                    </div>
                  </div>
                  <div className="flex items-start gap-3.5">
                    <span className="bg-secondary text-secondary-foreground shadow-2xs flex size-9 shrink-0 items-center justify-center rounded-xl">
                      <Mail className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-foreground text-xs font-bold">Courriel de contact</p>
                      <a
                        href="mailto:contact@guc.cm"
                        className="text-primary mt-0.5 block text-xs hover:underline"
                      >
                        contact@guc.cm
                      </a>
                    </div>
                  </div>
                  <div className="flex items-start gap-3.5">
                    <span className="bg-secondary text-secondary-foreground shadow-2xs flex size-9 shrink-0 items-center justify-center rounded-xl">
                      <MapPin className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-foreground text-xs font-bold">Centres d’accueil</p>
                      <p className="text-muted-foreground mt-0.5 text-xs leading-5">
                        Yaoundé · Immeuble MINFI
                        <br />
                        Douala · Centre des Impôts Akwa
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-border bg-card shadow-2xs rounded-3xl border p-6">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-foreground flex items-center gap-2 text-sm font-bold">
                      <Server className="text-primary size-4" aria-hidden="true" />
                      Statut des passerelles
                    </h3>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <span className="size-1.5 rounded-full bg-emerald-500" />
                      Opérationnel
                    </span>
                  </div>
                  <div className="mt-4 space-y-3">
                    {[
                      'Portail contribuable & télé-déclarations',
                      'Passerelle bancaire BEAC SYGMA',
                      'Serveur de facturation certifié SIF',
                    ].map((service) => (
                      <div
                        key={service}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="text-muted-foreground">{service}</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          En ligne
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>

        {/* Section Rendez-vous personnalisé */}
        <section className="px-4 py-12 sm:px-6 md:py-16 lg:px-8">
          <div className="border-border from-primary/10 via-background to-secondary/30 shadow-xs mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-6 rounded-3xl border bg-gradient-to-br p-6 sm:flex-row sm:p-10">
            <div className="flex items-start gap-4">
              <span className="bg-secondary text-secondary-foreground shadow-2xs hidden size-12 shrink-0 items-center justify-center rounded-2xl sm:flex">
                <Headphones className="size-6" aria-hidden="true" />
              </span>
              <div>
                <p className="text-primary text-xs font-semibold uppercase tracking-wide">
                  Accompagnement
                </p>
                <h2 className="text-foreground mt-1 text-xl font-bold leading-snug sm:text-2xl">
                  Besoin d’un accompagnement personnalisé ?
                </h2>
                <p className="text-muted-foreground mt-1.5 max-w-2xl text-xs leading-relaxed sm:text-sm">
                  Prenez rendez-vous avec un conseiller fiscal ou échangez directement avec les
                  services de la DGI.
                </p>
              </div>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:flex-row">
              <button
                type="button"
                onClick={() =>
                  setAppointmentMessage(
                    'La planification de rendez-vous sera confirmée par courriel sous 24h ouvrées.',
                  )
                }
                className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold shadow-sm transition-all"
              >
                <CalendarDays className="size-4" aria-hidden="true" />
                Planifier un rendez-vous
              </button>
              <a
                href="mailto:contact@guc.cm?subject=Demande%20de%20rendez-vous"
                className="border-border bg-card text-foreground shadow-2xs hover:bg-muted inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-xs font-semibold transition-all"
              >
                Contacter par e-mail <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            </div>
            {appointmentMessage && (
              <p
                role="status"
                aria-live="polite"
                className="text-primary basis-full text-xs font-medium"
              >
                {appointmentMessage}
              </p>
            )}
          </div>
        </section>
      </main>

      <AppFooter variant="compact" />
    </div>
  );
}

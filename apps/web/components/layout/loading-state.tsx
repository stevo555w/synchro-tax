'use client';

/**
 * Rôle : **État de chargement contextuel par route** — affiche un message
 * adapté à la section où l'utilisateur se trouve (auth, workspace,
 * organisation, admin, personnel) et, quand c'est possible, à l'entité
 * précise (`/me/profile`, `/o/{id}/invoicing`, `/admin/users`…).
 *
 * **Architecture de résolution** :
 *
 *   1. **Détection de scope + entité** depuis `usePathname()` —
 *      `detectPathContext()` parse l'URL et renvoie
 *      `{ locale, scope, entity }`.
 *   2. **Résolution du message** — `getEntityCopy()` cherche la copie
 *      la plus spécifique disponible : `locale.scope.entities[entity]`
 *      → `locale.scope.generic` → chaîne de fallback locale (es/pt/ar
 *      → en → fr) → fallback ultime codé en dur.
 *   3. **Rendu** — si scope = `auth` et variant ≠ `inline`,
 *      délègue au composant dédié `<AuthRouteLoading>` (design
 *      auth spécifique). Sinon, affiche spinner + label + subtitle +
 *      les 3 dots pulse.
 *
 * **Scopes reconnus** (5) :
 *
 *   - **`auth`** — `/login`, `/register`, `/verify`, `/mfa`,
 *     `/password/*`, `/logout`, `/session-recovery` ;
 *   - **`workspace`** — `/dashboard`, `/dashboard/new`, tout le reste
 *     par défaut (public : `/support`, `/marketplace`…) ;
 *   - **`organization`** — `/o/{organizationId}/{entity}/...` (16
 *     entités : accounting, invoicing, ledger, marketplace, payroll,
 *     treasury, tax, etc.) ;
 *   - **`admin`** — `/admin/{entity}/...` (15 entités : users,
 *     integrations, access, app-platform, ledger, etc.) ;
 *   - **`personal`** — `/me/{entity}/...` (13 entités : profile,
 *     security, sessions, devices, mfa-factors, data-requests, etc.).
 *
 * **Couverture linguistique** — FR, EN, ES, PT, AR complets (chaque
 * entité traduite). **Sango (`sg`)** délègue automatiquement à EN via
 * la chaîne de fallback (pas de traduction sango fournie — l'usage
 * reste marginal).
 *
 * ⚠️ **`<AuthRouteLoading>` prioritaire** — pour le scope `auth`, le
 *    composant délègue au layout dédié (design split-screen auth +
 *    branding), sauf si `variant='inline'` (intégration dans un
 *    formulaire existant). Le fallback inline évite de casser la
 *    mise en page d'un form en cours.
 *
 * ⚠️ **`variant='inline'`** — rend uniquement label + subtitle, sans
 *    spinner ni dots. Utile pour suspendre un sous-arbre dans un
 *    panneau sans casser le layout (skeleton contextuel).
 *
 * ⚠️ **`label` / `description` overrides** — les props optionnelles
 *    `label` et `description` permettent au caller de fournir SA
 *    copie (utile pour un message contextuel que le composant ne
 *    connaît pas). Priorité : prop > détection.
 *
 * ⚠️ **Fallback ultime** — si aucune locale de la chaîne n'a la
 *    scope demandée (cas impossible en pratique), renvoie un
 *    `{ label: 'Chargement…', subtitle: 'Préparation en cours.' }`
 *    codé en dur. Évite un crash runtime.
 *
 * ⚠️ **3 dots animés** — hérités de la version précédente :
 *    trois `<span>` avec `motion-safe:animate-pulse` et un délai
 *    échelonné (`animationDelay: i * 200ms`). Les dots sont
 *    `aria-hidden="true"` — l'information accessible est portée par
 *    le `<Spinner aria-label>` + les `<p>` textuels.
 *
 * ⚠️ **`aria-busy` + `aria-live="polite"`** — le conteneur porte
 *    `aria-busy="true"` (indique qu'une opération est en cours) et
 *    `aria-live="polite"` (annonce le changement d'état au lecteur
 *    d'écran sans interrompre). Le label est de toute façon rendu
 *    en visible — l'accessibilité est garantie même si le
 *    `aria-live` n'est pas supporté.
 *
 * Dépend de :
 *   - `next/navigation` (`usePathname`)
 *   - `@/components/auth/auth-route-loading` (`AuthRouteLoading`)
 *   - `@/components/common/loading` (`Spinner`)
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/loading.tsx`
 *   - `app/[locale]/(app)/dashboard/loading.tsx`
 *   - `app/[locale]/(app)/me/loading.tsx`
 *   - `app/[locale]/(app)/admin/users/loading.tsx`
 *   - `app/[locale]/(app)/o/[organizationId]/loading.tsx`
 *   - tout `loading.tsx` d'un route segment
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

import { usePathname } from 'next/navigation';

import { AuthRouteLoading } from '@/components/auth/auth-route-loading';
import { Spinner } from '@/components/common/loading';
import { routing, type Locale } from '@/i18n/routing';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Scope de chargement — détermine quelle famille de messages appliquer.
 */
type LoadingScope = 'workspace' | 'organization' | 'personal' | 'admin' | 'auth';

/**
 * Paire de textes pour un message de chargement — label court + subtitle
 * une phrase max.
 */
interface EntityCopy {
  label: string;
  subtitle: string;
}

/**
 * Copie d'un scope : un `generic` (fallback) + une map d'entités
 * spécifiques (par segment d'URL).
 */
interface ScopeCopy {
  generic: EntityCopy;
  entities: Record<string, EntityCopy>;
}

/**
 * Copie complète d'une locale : les 5 scopes, chacun avec sa copie.
 */
type LocaleCopy = Record<LoadingScope, ScopeCopy>;

/**
 * Structure retournée par `detectPathContext`.
 */
interface PathContext {
  locale: Locale;
  scope: LoadingScope;
  entity: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// ROUTES & FALLBACKS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Segments de premier niveau reconnus comme "auth" — leur présence à
 * l'index 0 (après la locale) place le scope en `auth`.
 */
const AUTH_PATHS = new Set([
  'login',
  'register',
  'verify',
  'mfa',
  'password',
  'reset-password',
  'logout',
  'session-recovery',
  'auth',
]);

/**
 * Chaîne de fallback entre locales — si une locale n'a pas la clé
 * demandée, on essaie la suivante dans l'ordre. `sg` (sango) tombe
 * directement sur EN (traductions non fournies).
 */
const FALLBACK_CHAIN: Record<Locale, Locale[]> = {
  fr: ['fr', 'en'],
  en: ['en'],
  es: ['es', 'en'],
  pt: ['pt', 'en'],
  ar: ['ar', 'en'],
  sg: ['en'],
};

/**
 * Fallback ultime codé en dur — si aucune locale ne fournit la scope
 * demandée (impossible en pratique), évite un crash runtime.
 */
const ULTIMATE_FALLBACK: EntityCopy = {
  label: 'Chargement…',
  subtitle: 'Préparation en cours.',
};

// ════════════════════════════════════════════════════════════════════════════
// COPY — FRANÇAIS (complet)
// ════════════════════════════════════════════════════════════════════════════

const FR: LocaleCopy = {
  auth: {
    generic: {
      label: 'Préparation de la page d’authentification…',
      subtitle: 'Nous vérifions votre accès et préparons le formulaire.',
    },
    entities: {
      login: {
        label: 'Préparation de la connexion…',
        subtitle: 'Nous sécurisons la page de connexion.',
      },
      register: {
        label: 'Préparation de l’inscription…',
        subtitle: 'Nous chargeons le formulaire de création de compte.',
      },
      verify: {
        label: 'Vérification du code…',
        subtitle: 'Nous préparons la saisie de votre code de vérification.',
      },
      mfa: {
        label: 'Validation en deux étapes…',
        subtitle: 'Nous préparons la vérification de votre second facteur.',
      },
      password: {
        label: 'Récupération du mot de passe…',
        subtitle: 'Nous préparons le formulaire de récupération.',
      },
      'reset-password': {
        label: 'Réinitialisation du mot de passe…',
        subtitle: 'Nous préparons le formulaire de réinitialisation.',
      },
      logout: {
        label: 'Déconnexion en cours…',
        subtitle: 'Nous sécurisons la fin de votre session.',
      },
      'session-recovery': {
        label: 'Récupération de session…',
        subtitle: 'Nous restaurons votre accès.',
      },
      auth: {
        label: 'Authentification…',
        subtitle: 'Nous préparons la page d’accès.',
      },
    },
  },
  workspace: {
    generic: {
      label: 'Préparation de votre espace…',
      subtitle: 'Nous rassemblons les informations nécessaires.',
    },
    entities: {
      dashboard: {
        label: 'Chargement de votre tableau de bord…',
        subtitle: 'Nous préparons vos organisations et statistiques.',
      },
      new: {
        label: 'Préparation de la création…',
        subtitle: 'Nous préparons le formulaire de nouvelle organisation.',
      },
    },
  },
  admin: {
    generic: {
      label: 'Chargement de la console d’administration…',
      subtitle: 'Nous vérifions vos permissions.',
    },
    entities: {
      users: {
        label: 'Chargement des utilisateurs…',
        subtitle: 'Nous préparons la liste des comptes.',
      },
      sessions: {
        label: 'Chargement des sessions…',
        subtitle: 'Nous préparons les sessions actives.',
      },
      consents: {
        label: 'Chargement des consentements…',
        subtitle: 'Nous préparons les consentements enregistrés.',
      },
      organizations: {
        label: 'Chargement des organisations…',
        subtitle: 'Nous préparons la liste des organisations.',
      },
      notifications: {
        label: 'Chargement des notifications…',
        subtitle: 'Nous préparons la file de notifications.',
      },
      ledger: {
        label: 'Chargement du plan comptable…',
        subtitle: 'Nous préparons les plans comptables.',
      },
      integrations: {
        label: 'Chargement des intégrations…',
        subtitle: 'Nous préparons fournisseurs et connexions.',
      },
      compliance: {
        label: 'Chargement de la conformité…',
        subtitle: 'Nous préparons les règles de conformité.',
      },
      'app-platform': {
        label: 'Chargement de la plateforme applicative…',
        subtitle: 'Nous préparons les applications et versions.',
      },
      access: {
        label: 'Chargement des contrôles d’accès…',
        subtitle: 'Nous préparons les rôles et permissions.',
      },
      payments: {
        label: 'Chargement des paiements…',
        subtitle: 'Nous préparons les transactions plateforme.',
      },
      reference: {
        label: 'Chargement des référentiels…',
        subtitle: 'Nous préparons les données de référence.',
      },
      countries: {
        label: 'Chargement des pays…',
        subtitle: 'Nous préparons le référentiel des pays.',
      },
      currencies: {
        label: 'Chargement des devises…',
        subtitle: 'Nous préparons le référentiel des devises.',
      },
      locales: {
        label: 'Chargement des langues…',
        subtitle: 'Nous préparons le référentiel des langues.',
      },
      exchangeRates: {
        label: 'Chargement des taux de change…',
        subtitle: 'Nous préparons les taux de conversion.',
      },
      identifierSchemes: {
        label: 'Chargement des schémas d’identifiant…',
        subtitle: 'Nous préparons les formats d’identification.',
      },
      taxAuthorities: {
        label: 'Chargement des administrations fiscales…',
        subtitle: 'Nous préparons les administrations et leurs pays.',
      },
      taxCentres: {
        label: 'Chargement des centres fiscaux…',
        subtitle: 'Nous préparons les centres de cette administration.',
      },
      taxRules: {
        label: 'Chargement des règles fiscales…',
        subtitle: 'Nous préparons les règles de taxation.',
      },
      taxRuleSets: {
        label: 'Chargement des jeux de règles fiscales…',
        subtitle: 'Nous préparons les jeux de règles.',
      },
      support: {
        label: 'Chargement du support…',
        subtitle: 'Nous préparons les tickets d’assistance.',
      },
      tax: {
        label: 'Chargement de la fiscalité…',
        subtitle: 'Nous préparons les règles fiscales.',
      },
      dashboard: {
        label: 'Chargement du tableau de bord…',
        subtitle: 'Nous préparons votre vue d’ensemble.',
      },
    },
  },
  organization: {
    generic: {
      label: 'Chargement de l’organisation…',
      subtitle: 'Nous préparons cet espace de travail.',
    },
    entities: {
      dashboard: {
        label: 'Chargement du tableau de bord…',
        subtitle: 'Nous préparons les indicateurs de l’organisation.',
      },
      accounting: {
        label: 'Chargement de la comptabilité…',
        subtitle: 'Nous préparons les écritures et journaux.',
      },
      'app-platform': {
        label: 'Chargement des applications…',
        subtitle: 'Nous préparons les applications installées.',
      },
      declarations: {
        label: 'Chargement des déclarations…',
        subtitle: 'Nous préparons vos déclarations fiscales.',
      },
      documents: {
        label: 'Chargement des documents…',
        subtitle: 'Nous préparons la bibliothèque de pièces.',
      },
      integrations: {
        label: 'Chargement des intégrations…',
        subtitle: 'Nous préparons les connecteurs activés.',
      },
      invoicing: {
        label: 'Chargement de la facturation…',
        subtitle: 'Nous préparons vos factures et devis.',
      },
      ledger: {
        label: 'Chargement du grand livre…',
        subtitle: 'Nous préparons les comptes et mouvements.',
      },
      marketplace: {
        label: 'Chargement de la marketplace…',
        subtitle: 'Nous préparons votre vitrine publique.',
      },
      organizations: {
        label: 'Chargement des organisations…',
        subtitle: 'Nous préparons les organisations liées.',
      },
      payments: {
        label: 'Chargement des paiements…',
        subtitle: 'Nous préparons vos transactions.',
      },
      payroll: {
        label: 'Chargement de la paie…',
        subtitle: 'Nous préparons les bulletins et registres.',
      },
      reports: {
        label: 'Chargement des rapports…',
        subtitle: 'Nous préparons vos analyses et exports.',
      },
      settings: {
        label: 'Chargement des paramètres…',
        subtitle: 'Nous préparons les réglages de l’organisation.',
      },
      tax: {
        label: 'Chargement de la fiscalité…',
        subtitle: 'Nous préparons vos obligations fiscales.',
      },
      treasury: {
        label: 'Chargement de la trésorerie…',
        subtitle: 'Nous préparons les comptes de trésorerie.',
      },
    },
  },
  personal: {
    generic: {
      label: 'Chargement de votre espace personnel…',
      subtitle: 'Nous préparons les informations de votre compte.',
    },
    entities: {
      profile: {
        label: 'Chargement de votre profil…',
        subtitle: 'Nous préparons vos informations personnelles.',
      },
      security: {
        label: 'Chargement de la sécurité…',
        subtitle: 'Nous préparons vos paramètres de sécurité.',
      },
      sessions: {
        label: 'Chargement des sessions…',
        subtitle: 'Nous préparons vos sessions actives.',
      },
      notifications: {
        label: 'Chargement des notifications…',
        subtitle: 'Nous préparons vos notifications.',
      },
      devices: {
        label: 'Chargement des appareils…',
        subtitle: 'Nous préparons vos appareils de confiance.',
      },
      'mfa-factors': {
        label: 'Chargement des facteurs MFA…',
        subtitle: 'Nous préparons vos facteurs d’authentification.',
      },
      'data-requests': {
        label: 'Chargement des demandes de données…',
        subtitle: 'Nous préparons vos demandes RGPD.',
      },
      'oauth-identities': {
        label: 'Chargement des connexions OAuth…',
        subtitle: 'Nous préparons vos comptes liés.',
      },
      consents: {
        label: 'Chargement des consentements…',
        subtitle: 'Nous préparons vos consentements.',
      },
      'notification-preferences': {
        label: 'Chargement des préférences…',
        subtitle: 'Nous préparons vos préférences de notification.',
      },
      'notification-deliveries': {
        label: 'Chargement des livraisons…',
        subtitle: 'Nous préparons l’historique des envois.',
      },
      organizations: {
        label: 'Chargement de vos organisations…',
        subtitle: 'Nous préparons vos espaces de travail.',
      },
      preferences: {
        label: 'Chargement de vos préférences…',
        subtitle: 'Nous préparons vos réglages personnels.',
      },
    },
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COPY — ENGLISH (complete)
// ════════════════════════════════════════════════════════════════════════════

const EN: LocaleCopy = {
  auth: {
    generic: {
      label: 'Preparing the authentication page…',
      subtitle: 'We’re checking your access and preparing the form.',
    },
    entities: {
      login: {
        label: 'Preparing your sign-in…',
        subtitle: 'We’re securing the sign-in page.',
      },
      register: {
        label: 'Preparing your registration…',
        subtitle: 'We’re loading the account creation form.',
      },
      verify: {
        label: 'Verifying the code…',
        subtitle: 'We’re preparing the verification code input.',
      },
      mfa: {
        label: 'Two-step verification…',
        subtitle: 'We’re preparing your second factor verification.',
      },
      password: {
        label: 'Password recovery…',
        subtitle: 'We’re preparing the recovery form.',
      },
      'reset-password': {
        label: 'Password reset…',
        subtitle: 'We’re preparing the reset form.',
      },
      logout: {
        label: 'Signing you out…',
        subtitle: 'We’re securing the end of your session.',
      },
      'session-recovery': {
        label: 'Recovering your session…',
        subtitle: 'We’re restoring your access.',
      },
      auth: {
        label: 'Authenticating…',
        subtitle: 'We’re preparing the access page.',
      },
    },
  },
  workspace: {
    generic: {
      label: 'Getting your workspace ready…',
      subtitle: 'We’re gathering the information you need.',
    },
    entities: {
      dashboard: {
        label: 'Loading your dashboard…',
        subtitle: 'We’re preparing your organizations and statistics.',
      },
      new: {
        label: 'Preparing the creation form…',
        subtitle: 'We’re preparing the new organization form.',
      },
    },
  },
  admin: {
    generic: {
      label: 'Loading the admin console…',
      subtitle: 'We’re verifying your permissions.',
    },
    entities: {
      users: {
        label: 'Loading users…',
        subtitle: 'We’re preparing the account list.',
      },
      sessions: {
        label: 'Loading sessions…',
        subtitle: 'We’re preparing the active sessions.',
      },
      consents: {
        label: 'Loading consents…',
        subtitle: 'We’re preparing the recorded consents.',
      },
      organizations: {
        label: 'Loading organizations…',
        subtitle: 'We’re preparing the organization list.',
      },
      notifications: {
        label: 'Loading notifications…',
        subtitle: 'We’re preparing the notification queue.',
      },
      ledger: {
        label: 'Loading chart of accounts…',
        subtitle: 'We’re preparing the account plans.',
      },
      integrations: {
        label: 'Loading integrations…',
        subtitle: 'We’re preparing providers and connections.',
      },
      compliance: {
        label: 'Loading compliance…',
        subtitle: 'We’re preparing the compliance rules.',
      },
      'app-platform': {
        label: 'Loading the app platform…',
        subtitle: 'We’re preparing apps and versions.',
      },
      access: {
        label: 'Loading access controls…',
        subtitle: 'We’re preparing roles and permissions.',
      },
      payments: {
        label: 'Loading payments…',
        subtitle: 'We’re preparing platform transactions.',
      },
      reference: {
        label: 'Loading references…',
        subtitle: 'We’re preparing reference data.',
      },
      countries: {
        label: 'Loading countries…',
        subtitle: 'We’re preparing the country reference data.',
      },
      currencies: {
        label: 'Loading currencies…',
        subtitle: 'We’re preparing the currency reference data.',
      },
      locales: {
        label: 'Loading languages…',
        subtitle: 'We’re preparing the language reference data.',
      },
      exchangeRates: {
        label: 'Loading exchange rates…',
        subtitle: 'We’re preparing currency conversion rates.',
      },
      identifierSchemes: {
        label: 'Loading identifier schemes…',
        subtitle: 'We’re preparing recognized identifier formats.',
      },
      taxAuthorities: {
        label: 'Loading tax authorities…',
        subtitle: 'We’re preparing tax authorities and their countries.',
      },
      taxCentres: {
        label: 'Loading tax centres…',
        subtitle: 'We’re preparing centres for this authority.',
      },
      taxRules: {
        label: 'Loading tax rules…',
        subtitle: 'We’re preparing taxation rules.',
      },
      taxRuleSets: {
        label: 'Loading tax rule sets…',
        subtitle: 'We’re preparing rule sets.',
      },
      support: {
        label: 'Loading support…',
        subtitle: 'We’re preparing support tickets.',
      },
      tax: {
        label: 'Loading taxation…',
        subtitle: 'We’re preparing tax rules.',
      },
      dashboard: {
        label: 'Loading the admin dashboard…',
        subtitle: 'We’re preparing your overview.',
      },
    },
  },
  organization: {
    generic: {
      label: 'Loading the organization…',
      subtitle: 'We’re preparing this workspace.',
    },
    entities: {
      dashboard: {
        label: 'Loading the dashboard…',
        subtitle: 'We’re preparing the organization’s indicators.',
      },
      accounting: {
        label: 'Loading accounting…',
        subtitle: 'We’re preparing entries and journals.',
      },
      'app-platform': {
        label: 'Loading applications…',
        subtitle: 'We’re preparing installed applications.',
      },
      declarations: {
        label: 'Loading declarations…',
        subtitle: 'We’re preparing your tax declarations.',
      },
      documents: {
        label: 'Loading documents…',
        subtitle: 'We’re preparing the document library.',
      },
      integrations: {
        label: 'Loading integrations…',
        subtitle: 'We’re preparing active connectors.',
      },
      invoicing: {
        label: 'Loading invoicing…',
        subtitle: 'We’re preparing invoices and quotes.',
      },
      ledger: {
        label: 'Loading the ledger…',
        subtitle: 'We’re preparing accounts and movements.',
      },
      marketplace: {
        label: 'Loading the marketplace…',
        subtitle: 'We’re preparing your public storefront.',
      },
      organizations: {
        label: 'Loading organizations…',
        subtitle: 'We’re preparing linked organizations.',
      },
      payments: {
        label: 'Loading payments…',
        subtitle: 'We’re preparing your transactions.',
      },
      payroll: {
        label: 'Loading payroll…',
        subtitle: 'We’re preparing payslips and registers.',
      },
      reports: {
        label: 'Loading reports…',
        subtitle: 'We’re preparing your analytics and exports.',
      },
      settings: {
        label: 'Loading settings…',
        subtitle: 'We’re preparing the organization settings.',
      },
      tax: {
        label: 'Loading taxation…',
        subtitle: 'We’re preparing your tax obligations.',
      },
      treasury: {
        label: 'Loading treasury…',
        subtitle: 'We’re preparing the treasury accounts.',
      },
    },
  },
  personal: {
    generic: {
      label: 'Loading your personal space…',
      subtitle: 'We’re preparing your account information.',
    },
    entities: {
      profile: {
        label: 'Loading your profile…',
        subtitle: 'We’re preparing your personal information.',
      },
      security: {
        label: 'Loading security…',
        subtitle: 'We’re preparing your security settings.',
      },
      sessions: {
        label: 'Loading sessions…',
        subtitle: 'We’re preparing your active sessions.',
      },
      notifications: {
        label: 'Loading notifications…',
        subtitle: 'We’re preparing your notifications.',
      },
      devices: {
        label: 'Loading devices…',
        subtitle: 'We’re preparing your trusted devices.',
      },
      'mfa-factors': {
        label: 'Loading MFA factors…',
        subtitle: 'We’re preparing your authentication factors.',
      },
      'data-requests': {
        label: 'Loading data requests…',
        subtitle: 'We’re preparing your GDPR requests.',
      },
      'oauth-identities': {
        label: 'Loading OAuth connections…',
        subtitle: 'We’re preparing your linked accounts.',
      },
      consents: {
        label: 'Loading consents…',
        subtitle: 'We’re preparing your consents.',
      },
      'notification-preferences': {
        label: 'Loading preferences…',
        subtitle: 'We’re preparing your notification preferences.',
      },
      'notification-deliveries': {
        label: 'Loading deliveries…',
        subtitle: 'We’re preparing the delivery history.',
      },
      organizations: {
        label: 'Loading your organizations…',
        subtitle: 'We’re preparing your workspaces.',
      },
      preferences: {
        label: 'Loading your preferences…',
        subtitle: 'We’re preparing your personal settings.',
      },
    },
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COPY — ESPAÑOL (completo)
// ════════════════════════════════════════════════════════════════════════════

const ES: LocaleCopy = {
  auth: {
    generic: {
      label: 'Preparando la página de autenticación…',
      subtitle: 'Verificamos tu acceso y preparamos el formulario.',
    },
    entities: {
      login: {
        label: 'Preparando el inicio de sesión…',
        subtitle: 'Protegemos la página de inicio de sesión.',
      },
      register: {
        label: 'Preparando el registro…',
        subtitle: 'Cargamos el formulario de creación de cuenta.',
      },
      verify: {
        label: 'Verificando el código…',
        subtitle: 'Preparamos la entrada de tu código de verificación.',
      },
      mfa: {
        label: 'Verificación en dos pasos…',
        subtitle: 'Preparamos la verificación de tu segundo factor.',
      },
      password: {
        label: 'Recuperación de contraseña…',
        subtitle: 'Preparamos el formulario de recuperación.',
      },
      'reset-password': {
        label: 'Restablecimiento de contraseña…',
        subtitle: 'Preparamos el formulario de restablecimiento.',
      },
      logout: {
        label: 'Cerrando sesión…',
        subtitle: 'Protegemos el cierre de tu sesión.',
      },
      'session-recovery': {
        label: 'Recuperando sesión…',
        subtitle: 'Restauramos tu acceso.',
      },
      auth: {
        label: 'Autenticación…',
        subtitle: 'Preparamos la página de acceso.',
      },
    },
  },
  workspace: {
    generic: {
      label: 'Preparando tu espacio…',
      subtitle: 'Reunimos la información necesaria.',
    },
    entities: {
      dashboard: {
        label: 'Cargando tu panel…',
        subtitle: 'Preparamos tus organizaciones y estadísticas.',
      },
      new: {
        label: 'Preparando la creación…',
        subtitle: 'Preparamos el formulario de nueva organización.',
      },
    },
  },
  admin: {
    generic: {
      label: 'Cargando la consola de administración…',
      subtitle: 'Verificamos tus permisos.',
    },
    entities: {
      users: {
        label: 'Cargando usuarios…',
        subtitle: 'Preparamos la lista de cuentas.',
      },
      sessions: {
        label: 'Cargando sesiones…',
        subtitle: 'Preparamos las sesiones activas.',
      },
      consents: {
        label: 'Cargando consentimientos…',
        subtitle: 'Preparamos los consentimientos registrados.',
      },
      organizations: {
        label: 'Cargando organizaciones…',
        subtitle: 'Preparamos la lista de organizaciones.',
      },
      notifications: {
        label: 'Cargando notificaciones…',
        subtitle: 'Preparamos la cola de notificaciones.',
      },
      ledger: {
        label: 'Cargando plan contable…',
        subtitle: 'Preparamos los planes contables.',
      },
      integrations: {
        label: 'Cargando integraciones…',
        subtitle: 'Preparamos proveedores y conexiones.',
      },
      compliance: {
        label: 'Cargando cumplimiento…',
        subtitle: 'Preparamos las reglas de cumplimiento.',
      },
      'app-platform': {
        label: 'Cargando la plataforma de apps…',
        subtitle: 'Preparamos aplicaciones y versiones.',
      },
      access: {
        label: 'Cargando controles de acceso…',
        subtitle: 'Preparamos roles y permisos.',
      },
      payments: {
        label: 'Cargando pagos…',
        subtitle: 'Preparamos las transacciones de la plataforma.',
      },
      reference: {
        label: 'Cargando referencias…',
        subtitle: 'Preparamos los datos de referencia.',
      },
      support: {
        label: 'Cargando soporte…',
        subtitle: 'Preparamos los tickets de asistencia.',
      },
      tax: {
        label: 'Cargando fiscalidad…',
        subtitle: 'Preparamos las reglas fiscales.',
      },
      dashboard: {
        label: 'Cargando el panel…',
        subtitle: 'Preparamos tu vista general.',
      },
    },
  },
  organization: {
    generic: {
      label: 'Cargando la organización…',
      subtitle: 'Preparamos este espacio de trabajo.',
    },
    entities: {
      dashboard: {
        label: 'Cargando el panel…',
        subtitle: 'Preparamos los indicadores de la organización.',
      },
      accounting: {
        label: 'Cargando contabilidad…',
        subtitle: 'Preparamos asientos y diarios.',
      },
      'app-platform': {
        label: 'Cargando aplicaciones…',
        subtitle: 'Preparamos las aplicaciones instaladas.',
      },
      declarations: {
        label: 'Cargando declaraciones…',
        subtitle: 'Preparamos tus declaraciones fiscales.',
      },
      documents: {
        label: 'Cargando documentos…',
        subtitle: 'Preparamos la biblioteca de documentos.',
      },
      integrations: {
        label: 'Cargando integraciones…',
        subtitle: 'Preparamos los conectores activos.',
      },
      invoicing: {
        label: 'Cargando facturación…',
        subtitle: 'Preparamos facturas y presupuestos.',
      },
      ledger: {
        label: 'Cargando el libro mayor…',
        subtitle: 'Preparamos cuentas y movimientos.',
      },
      marketplace: {
        label: 'Cargando la marketplace…',
        subtitle: 'Preparamos tu escaparate público.',
      },
      organizations: {
        label: 'Cargando organizaciones…',
        subtitle: 'Preparamos las organizaciones vinculadas.',
      },
      payments: {
        label: 'Cargando pagos…',
        subtitle: 'Preparamos tus transacciones.',
      },
      payroll: {
        label: 'Cargando nóminas…',
        subtitle: 'Preparamos las nóminas y registros.',
      },
      reports: {
        label: 'Cargando informes…',
        subtitle: 'Preparamos tus análisis y exportaciones.',
      },
      settings: {
        label: 'Cargando configuración…',
        subtitle: 'Preparamos los ajustes de la organización.',
      },
      tax: {
        label: 'Cargando fiscalidad…',
        subtitle: 'Preparamos tus obligaciones fiscales.',
      },
      treasury: {
        label: 'Cargando tesorería…',
        subtitle: 'Preparamos las cuentas de tesorería.',
      },
    },
  },
  personal: {
    generic: {
      label: 'Cargando tu espacio personal…',
      subtitle: 'Preparamos la información de tu cuenta.',
    },
    entities: {
      profile: {
        label: 'Cargando tu perfil…',
        subtitle: 'Preparamos tu información personal.',
      },
      security: {
        label: 'Cargando seguridad…',
        subtitle: 'Preparamos tu configuración de seguridad.',
      },
      sessions: {
        label: 'Cargando sesiones…',
        subtitle: 'Preparamos tus sesiones activas.',
      },
      notifications: {
        label: 'Cargando notificaciones…',
        subtitle: 'Preparamos tus notificaciones.',
      },
      devices: {
        label: 'Cargando dispositivos…',
        subtitle: 'Preparamos tus dispositivos de confianza.',
      },
      'mfa-factors': {
        label: 'Cargando factores MFA…',
        subtitle: 'Preparamos tus factores de autenticación.',
      },
      'data-requests': {
        label: 'Cargando solicitudes de datos…',
        subtitle: 'Preparamos tus solicitudes RGPD.',
      },
      'oauth-identities': {
        label: 'Cargando conexiones OAuth…',
        subtitle: 'Preparamos tus cuentas vinculadas.',
      },
      consents: {
        label: 'Cargando consentimientos…',
        subtitle: 'Preparamos tus consentimientos.',
      },
      'notification-preferences': {
        label: 'Cargando preferencias…',
        subtitle: 'Preparamos tus preferencias de notificación.',
      },
      'notification-deliveries': {
        label: 'Cargando entregas…',
        subtitle: 'Preparamos el historial de envíos.',
      },
      organizations: {
        label: 'Cargando tus organizaciones…',
        subtitle: 'Preparamos tus espacios de trabajo.',
      },
      preferences: {
        label: 'Cargando tus preferencias…',
        subtitle: 'Preparamos tu configuración personal.',
      },
    },
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COPY — PORTUGUÊS (completo)
// ════════════════════════════════════════════════════════════════════════════

const PT: LocaleCopy = {
  auth: {
    generic: {
      label: 'Preparando a página de autenticação…',
      subtitle: 'Estamos verificando seu acesso e preparando o formulário.',
    },
    entities: {
      login: {
        label: 'Preparando o acesso…',
        subtitle: 'Estamos protegendo a página de login.',
      },
      register: {
        label: 'Preparando o cadastro…',
        subtitle: 'Carregando o formulário de criação de conta.',
      },
      verify: {
        label: 'Verificando o código…',
        subtitle: 'Preparamos a entrada do seu código de verificação.',
      },
      mfa: {
        label: 'Verificação em duas etapas…',
        subtitle: 'Preparamos a verificação do seu segundo fator.',
      },
      password: {
        label: 'Recuperação de senha…',
        subtitle: 'Preparamos o formulário de recuperação.',
      },
      'reset-password': {
        label: 'Redefinição de senha…',
        subtitle: 'Preparamos o formulário de redefinição.',
      },
      logout: {
        label: 'Encerrando sessão…',
        subtitle: 'Protegemos o encerramento da sua sessão.',
      },
      'session-recovery': {
        label: 'Recuperando sessão…',
        subtitle: 'Restauramos seu acesso.',
      },
      auth: {
        label: 'Autenticação…',
        subtitle: 'Preparamos a página de acesso.',
      },
    },
  },
  workspace: {
    generic: {
      label: 'Preparando seu espaço…',
      subtitle: 'Reunimos as informações necessárias.',
    },
    entities: {
      dashboard: {
        label: 'Carregando seu painel…',
        subtitle: 'Preparamos suas organizações e estatísticas.',
      },
      new: {
        label: 'Preparando a criação…',
        subtitle: 'Preparamos o formulário de nova organização.',
      },
    },
  },
  admin: {
    generic: {
      label: 'Carregando o console administrativo…',
      subtitle: 'Verificamos suas permissões.',
    },
    entities: {
      users: {
        label: 'Carregando usuários…',
        subtitle: 'Preparamos a lista de contas.',
      },
      sessions: {
        label: 'Carregando sessões…',
        subtitle: 'Preparamos as sessões ativas.',
      },
      consents: {
        label: 'Carregando consentimentos…',
        subtitle: 'Preparamos os consentimentos registrados.',
      },
      organizations: {
        label: 'Carregando organizações…',
        subtitle: 'Preparamos a lista de organizações.',
      },
      notifications: {
        label: 'Carregando notificações…',
        subtitle: 'Preparamos a fila de notificações.',
      },
      ledger: {
        label: 'Carregando plano de contas…',
        subtitle: 'Preparamos os planos de contas.',
      },
      integrations: {
        label: 'Carregando integrações…',
        subtitle: 'Preparamos provedores e conexões.',
      },
      compliance: {
        label: 'Carregando conformidade…',
        subtitle: 'Preparamos as regras de conformidade.',
      },
      'app-platform': {
        label: 'Carregando a plataforma de apps…',
        subtitle: 'Preparamos aplicativos e versões.',
      },
      access: {
        label: 'Carregando controles de acesso…',
        subtitle: 'Preparamos papéis e permissões.',
      },
      payments: {
        label: 'Carregando pagamentos…',
        subtitle: 'Preparamos as transações da plataforma.',
      },
      reference: {
        label: 'Carregando referências…',
        subtitle: 'Preparamos os dados de referência.',
      },
      support: {
        label: 'Carregando suporte…',
        subtitle: 'Preparamos os tickets de suporte.',
      },
      tax: {
        label: 'Carregando fiscalidade…',
        subtitle: 'Preparamos as regras fiscais.',
      },
      dashboard: {
        label: 'Carregando o painel admin…',
        subtitle: 'Preparamos a sua visão geral.',
      },
    },
  },
  organization: {
    generic: {
      label: 'Carregando a organização…',
      subtitle: 'Preparamos este espaço de trabalho.',
    },
    entities: {
      dashboard: {
        label: 'Carregando o painel…',
        subtitle: 'Preparamos os indicadores da organização.',
      },
      accounting: {
        label: 'Carregando contabilidade…',
        subtitle: 'Preparamos lançamentos e diários.',
      },
      'app-platform': {
        label: 'Carregando aplicações…',
        subtitle: 'Preparamos os aplicativos instalados.',
      },
      declarations: {
        label: 'Carregando declarações…',
        subtitle: 'Preparamos as suas declarações fiscais.',
      },
      documents: {
        label: 'Carregando documentos…',
        subtitle: 'Preparamos a biblioteca de documentos.',
      },
      integrations: {
        label: 'Carregando integrações…',
        subtitle: 'Preparamos os conectores ativos.',
      },
      invoicing: {
        label: 'Carregando faturamento…',
        subtitle: 'Preparamos faturas e orçamentos.',
      },
      ledger: {
        label: 'Carregando o livro razão…',
        subtitle: 'Preparamos contas e movimentos.',
      },
      marketplace: {
        label: 'Carregando a marketplace…',
        subtitle: 'Preparamos a sua vitrine pública.',
      },
      organizations: {
        label: 'Carregando organizações…',
        subtitle: 'Preparamos as organizações vinculadas.',
      },
      payments: {
        label: 'Carregando pagamentos…',
        subtitle: 'Preparamos as suas transações.',
      },
      payroll: {
        label: 'Carregando folha de pagamento…',
        subtitle: 'Preparamos holerites e registros.',
      },
      reports: {
        label: 'Carregando relatórios…',
        subtitle: 'Preparamos as suas análises e exportações.',
      },
      settings: {
        label: 'Carregando configurações…',
        subtitle: 'Preparamos as configurações da organização.',
      },
      tax: {
        label: 'Carregando fiscalidade…',
        subtitle: 'Preparamos as suas obrigações fiscais.',
      },
      treasury: {
        label: 'Carregando tesouraria…',
        subtitle: 'Preparamos as contas de tesouraria.',
      },
    },
  },
  personal: {
    generic: {
      label: 'Carregando seu espaço pessoal…',
      subtitle: 'Preparamos as informações da sua conta.',
    },
    entities: {
      profile: {
        label: 'Carregando seu perfil…',
        subtitle: 'Preparamos suas informações pessoais.',
      },
      security: {
        label: 'Carregando segurança…',
        subtitle: 'Preparamos suas configurações de segurança.',
      },
      sessions: {
        label: 'Carregando sessões…',
        subtitle: 'Preparamos suas sessões ativas.',
      },
      notifications: {
        label: 'Carregando notificações…',
        subtitle: 'Preparamos suas notificações.',
      },
      devices: {
        label: 'Carregando dispositivos…',
        subtitle: 'Preparamos seus dispositivos confiáveis.',
      },
      'mfa-factors': {
        label: 'Carregando fatores MFA…',
        subtitle: 'Preparamos seus fatores de autenticação.',
      },
      'data-requests': {
        label: 'Carregando solicitações de dados…',
        subtitle: 'Preparamos suas solicitações RGPD.',
      },
      'oauth-identities': {
        label: 'Carregando conexões OAuth…',
        subtitle: 'Preparamos suas contas vinculadas.',
      },
      consents: {
        label: 'Carregando consentimentos…',
        subtitle: 'Preparamos seus consentimentos.',
      },
      'notification-preferences': {
        label: 'Carregando preferências…',
        subtitle: 'Preparamos suas preferências de notificação.',
      },
      'notification-deliveries': {
        label: 'Carregando entregas…',
        subtitle: 'Preparamos o histórico de envios.',
      },
      organizations: {
        label: 'Carregando suas organizações…',
        subtitle: 'Preparamos seus espaços de trabalho.',
      },
      preferences: {
        label: 'Carregando suas preferências…',
        subtitle: 'Preparamos suas configurações pessoais.',
      },
    },
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COPY — العربية (كامل)
// ════════════════════════════════════════════════════════════════════════════

const AR: LocaleCopy = {
  auth: {
    generic: {
      label: 'جارٍ تجهيز صفحة المصادقة…',
      subtitle: 'نتحقق من صلاحيتك ونجهّز النموذج.',
    },
    entities: {
      login: {
        label: 'جارٍ تجهيز تسجيل الدخول…',
        subtitle: 'نؤمّن صفحة تسجيل الدخول.',
      },
      register: {
        label: 'جارٍ تجهيز التسجيل…',
        subtitle: 'نحمّل نموذج إنشاء الحساب.',
      },
      verify: {
        label: 'جارٍ التحقق من الرمز…',
        subtitle: 'نجهّز إدخال رمز التحقق.',
      },
      mfa: {
        label: 'التحقق بخطوتين…',
        subtitle: 'نجهّز التحقق من العامل الثاني.',
      },
      password: {
        label: 'استعادة كلمة المرور…',
        subtitle: 'نجهّز نموذج الاستعادة.',
      },
      'reset-password': {
        label: 'إعادة تعيين كلمة المرور…',
        subtitle: 'نجهّز نموذج إعادة التعيين.',
      },
      logout: {
        label: 'جارٍ تسجيل الخروج…',
        subtitle: 'نؤمّن إنهاء جلستك.',
      },
      'session-recovery': {
        label: 'استعادة الجلسة…',
        subtitle: 'نستعيد صلاحيتك.',
      },
      auth: {
        label: 'مصادقة…',
        subtitle: 'نجهّز صفحة الوصول.',
      },
    },
  },
  workspace: {
    generic: {
      label: 'جارٍ تجهيز مساحتك…',
      subtitle: 'نجمع المعلومات اللازمة.',
    },
    entities: {
      dashboard: {
        label: 'جارٍ تحميل لوحة التحكم…',
        subtitle: 'نجهّز مؤسساتك وإحصائياتك.',
      },
      new: {
        label: 'جارٍ تجهيز الإنشاء…',
        subtitle: 'نجهّز نموذج المؤسسة الجديدة.',
      },
    },
  },
  admin: {
    generic: {
      label: 'جارٍ تحميل لوحة الإدارة…',
      subtitle: 'نتحقق من صلاحياتك.',
    },
    entities: {
      users: {
        label: 'جارٍ تحميل المستخدمين…',
        subtitle: 'نجهّز قائمة الحسابات.',
      },
      sessions: {
        label: 'جارٍ تحميل الجلسات…',
        subtitle: 'نجهّز الجلسات النشطة.',
      },
      consents: {
        label: 'جارٍ تحميل الموافقات…',
        subtitle: 'نجهّز الموافقات المسجلة.',
      },
      organizations: {
        label: 'جارٍ تحميل المؤسسات…',
        subtitle: 'نجهّز قائمة المؤسسات.',
      },
      notifications: {
        label: 'جارٍ تحميل الإشعارات…',
        subtitle: 'نجهّز قائمة الإشعارات.',
      },
      ledger: {
        label: 'جارٍ تحميل دليل الحسابات…',
        subtitle: 'نجهّز مخططات الحسابات.',
      },
      integrations: {
        label: 'جارٍ تحميل التكاملات…',
        subtitle: 'نجهّز المزوّدين والاتصالات.',
      },
      compliance: {
        label: 'جارٍ تحميل الامتثال…',
        subtitle: 'نجهّز قواعد الامتثال.',
      },
      'app-platform': {
        label: 'جارٍ تحميل منصة التطبيقات…',
        subtitle: 'نجهّز التطبيقات والإصدارات.',
      },
      access: {
        label: 'جارٍ تحميل التحكم بالوصول…',
        subtitle: 'نجهّز الأدوار والصلاحيات.',
      },
      payments: {
        label: 'جارٍ تحميل المدفوعات…',
        subtitle: 'نجهّز معاملات المنصة.',
      },
      reference: {
        label: 'جارٍ تحميل المراجع…',
        subtitle: 'نجهّز بيانات المرجع.',
      },
      support: {
        label: 'جارٍ تحميل الدعم…',
        subtitle: 'نجهّز تذاكر الدعم.',
      },
      tax: {
        label: 'جارٍ تحميل الضرائب…',
        subtitle: 'نجهّز القواعد الضريبية.',
      },
      dashboard: {
        label: 'جارٍ تحميل لوحة الإدارة…',
        subtitle: 'نجهّز نظرة عامة.',
      },
    },
  },
  organization: {
    generic: {
      label: 'جارٍ تحميل المؤسسة…',
      subtitle: 'نجهّز مساحة العمل هذه.',
    },
    entities: {
      dashboard: {
        label: 'جارٍ تحميل لوحة التحكم…',
        subtitle: 'نجهّز مؤشرات المؤسسة.',
      },
      accounting: {
        label: 'جارٍ تحميل المحاسبة…',
        subtitle: 'نجهّز القيود والدفاتر.',
      },
      'app-platform': {
        label: 'جارٍ تحميل التطبيقات…',
        subtitle: 'نجهّز التطبيقات المثبّتة.',
      },
      declarations: {
        label: 'جارٍ تحميل التصريحات…',
        subtitle: 'نجهّز تصريحاتك الضريبية.',
      },
      documents: {
        label: 'جارٍ تحميل المستندات…',
        subtitle: 'نجهّز مكتبة المستندات.',
      },
      integrations: {
        label: 'جارٍ تحميل التكاملات…',
        subtitle: 'نجهّز الموصلات النشطة.',
      },
      invoicing: {
        label: 'جارٍ تحميل الفواتير…',
        subtitle: 'نجهّز الفواتير وعروض الأسعار.',
      },
      ledger: {
        label: 'جارٍ تحميل دفتر الأستاذ…',
        subtitle: 'نجهّز الحسابات والحركات.',
      },
      marketplace: {
        label: 'جارٍ تحميل السوق…',
        subtitle: 'نجهّز واجهتك العامة.',
      },
      organizations: {
        label: 'جارٍ تحميل المؤسسات…',
        subtitle: 'نجهّز المؤسسات المرتبطة.',
      },
      payments: {
        label: 'جارٍ تحميل المدفوعات…',
        subtitle: 'نجهّز معاملاتك.',
      },
      payroll: {
        label: 'جارٍ تحميل الرواتب…',
        subtitle: 'نجهّز كشوف الرواتب والسجلات.',
      },
      reports: {
        label: 'جارٍ تحميل التقارير…',
        subtitle: 'نجهّز تحليلاتك وصادراتك.',
      },
      settings: {
        label: 'جارٍ تحميل الإعدادات…',
        subtitle: 'نجهّز إعدادات المؤسسة.',
      },
      tax: {
        label: 'جارٍ تحميل الضرائب…',
        subtitle: 'نجهّز التزاماتك الضريبية.',
      },
      treasury: {
        label: 'جارٍ تحميل الخزينة…',
        subtitle: 'نجهّز حسابات الخزينة.',
      },
    },
  },
  personal: {
    generic: {
      label: 'جارٍ تحميل مساحتك الشخصية…',
      subtitle: 'نجهّز معلومات حسابك.',
    },
    entities: {
      profile: {
        label: 'جارٍ تحميل ملفك…',
        subtitle: 'نجهّز معلوماتك الشخصية.',
      },
      security: {
        label: 'جارٍ تحميل الأمان…',
        subtitle: 'نجهّز إعدادات الأمان.',
      },
      sessions: {
        label: 'جارٍ تحميل الجلسات…',
        subtitle: 'نجهّز جلساتك النشطة.',
      },
      notifications: {
        label: 'جارٍ تحميل الإشعارات…',
        subtitle: 'نجهّز إشعاراتك.',
      },
      devices: {
        label: 'جارٍ تحميل الأجهزة…',
        subtitle: 'نجهّز أجهزتك الموثوقة.',
      },
      'mfa-factors': {
        label: 'جارٍ تحميل عوامل MFA…',
        subtitle: 'نجهّز عوامل المصادقة.',
      },
      'data-requests': {
        label: 'جارٍ تحميل طلبات البيانات…',
        subtitle: 'نجهّز طلبات RGPD.',
      },
      'oauth-identities': {
        label: 'جارٍ تحميل اتصالات OAuth…',
        subtitle: 'نجهّز حساباتك المرتبطة.',
      },
      consents: {
        label: 'جارٍ تحميل الموافقات…',
        subtitle: 'نجهّز موافقاتك.',
      },
      'notification-preferences': {
        label: 'جارٍ تحميل التفضيلات…',
        subtitle: 'نجهّز تفضيلات الإشعارات.',
      },
      'notification-deliveries': {
        label: 'جارٍ تحميل التسليمات…',
        subtitle: 'نجهّز سجل الإرسال.',
      },
      organizations: {
        label: 'جارٍ تحميل مؤسساتك…',
        subtitle: 'نجهّز مساحات عملك.',
      },
      preferences: {
        label: 'جارٍ تحميل تفضيلاتك…',
        subtitle: 'نجهّز إعداداتك الشخصية.',
      },
    },
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COPY MAP
// ════════════════════════════════════════════════════════════════════════════

/**
 * Table complète des traductions indexée par locale. `sg` (sango) n'est
 * PAS défini — la chaîne de fallback le résout sur EN.
 */
const COPY: Partial<Record<Locale, LocaleCopy>> = {
  fr: FR,
  en: EN,
  es: ES,
  pt: PT,
  ar: AR,
};

// ════════════════════════════════════════════════════════════════════════════
// DETECTION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Analyse le pathname et détermine `{ locale, scope, entity }`.
 *
 * ⚠️ **Locale retirée en premier** — `pathname.split('/')` peut avoir
 *    la locale à l'index 0 (ex. `/fr/me/profile`). On la retire pour
 *    que les règles suivantes regardent le vrai 1ᵉʳ segment métier.
 *
 * ⚠️ **`entity` = 1er ou 2ᵉ segment selon le scope** :
 *      - `auth` : `routeSegments[0]` (ex. `login`, `password`) ;
 *      - `me`   : `routeSegments[1]` (ex. `profile` dans `/me/profile`) ;
 *      - `admin`: `routeSegments[1]` (ex. `users` dans `/admin/users`) ;
 *      - `o/{id}`: `routeSegments[2]` (ex. `invoicing` dans `/o/{id}/invoicing`) ;
 *      - `dashboard`: `routeSegments[1]` ou `'dashboard'` par défaut.
 */
function detectPathContext(pathname: string): PathContext {
  const segments = pathname.split('/').filter(Boolean);
  const locale = routing.locales.find((candidate) => candidate === segments[0]) ?? 'fr';
  const routeSegments = locale === segments[0] ? segments.slice(1) : segments;

  const [first, second, third, fourth, fifth] = routeSegments;

  if (first && AUTH_PATHS.has(first)) {
    return { locale, scope: 'auth', entity: first };
  }

  if (first === 'o' && second) {
    return { locale, scope: 'organization', entity: third ?? null };
  }

  if (first === 'me') {
    return { locale, scope: 'personal', entity: second ?? null };
  }

  if (first === 'admin') {
    if (second === 'reference') {
      if (third === 'tax-authorities' && fourth && fifth === 'tax-centres') {
        return { locale, scope: 'admin', entity: 'taxCentres' };
      }

      const referenceEntities: Record<string, string> = {
        countries: 'countries',
        currencies: 'currencies',
        locales: 'locales',
        'exchange-rates': 'exchangeRates',
        'identifier-schemes': 'identifierSchemes',
        'tax-authorities': 'taxAuthorities',
        'tax-centres': 'taxCentres',
        'tax-rules': 'taxRules',
        'tax-rule-sets': 'taxRuleSets',
      };
      return {
        locale,
        scope: 'admin',
        entity: referenceEntities[third ?? ''] ?? 'reference',
      };
    }

    return { locale, scope: 'admin', entity: second ?? null };
  }

  if (first === 'dashboard') {
    return {
      locale,
      scope: 'workspace',
      entity: second ?? 'dashboard',
    };
  }

  return { locale, scope: 'workspace', entity: first ?? null };
}

// ════════════════════════════════════════════════════════════════════════════
// RESOLUTION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Résout la copie la plus spécifique disponible, en respectant l'ordre :
 *
 *   1. `locale.scope.entities[entity]` (spécifique)
 *   2. `locale.scope.generic` (fallback de scope)
 *   3. `fallbackLocale.scope.entities[entity]` (via la chaîne)
 *   4. `fallbackLocale.scope.generic`
 *   5. `ULTIMATE_FALLBACK` (codé en dur)
 */
function getEntityCopy(locale: Locale, scope: LoadingScope, entity: string | null): EntityCopy {
  for (const tryLocale of FALLBACK_CHAIN[locale] ?? ['en']) {
    const scopeCopy = COPY[tryLocale]?.[scope];
    if (!scopeCopy) continue;

    if (entity && scopeCopy.entities[entity]) {
      return scopeCopy.entities[entity];
    }
    if (scopeCopy.generic) {
      return scopeCopy.generic;
    }
  }
  return ULTIMATE_FALLBACK;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Composant `LoadingState` — état de chargement contextuel.
 */
export function LoadingState({
  variant = 'centered',
  className,
  label,
  description,
}: {
  variant?: 'centered' | 'inline' | 'full-page';
  className?: string;
  label?: string;
  description?: string;
}) {
  const pathname = usePathname();
  const { locale, scope, entity } = detectPathContext(pathname);
  const copy = getEntityCopy(locale, scope, entity);
  const loadingLabel = label ?? copy.label;
  const loadingDescription = description ?? copy.subtitle;

  if (scope === 'auth' && variant !== 'inline') {
    return <AuthRouteLoading className={className} />;
  }

  if (variant === 'inline') {
    return (
      <div className={cn('space-y-2', className)} aria-busy="true" aria-live="polite">
        <p className="text-foreground text-sm font-medium">{loadingLabel}</p>
        <p className="text-muted-foreground text-xs">{loadingDescription}</p>
      </div>
    );
  }

  return (
    <section
      aria-busy="true"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-5 px-4 py-12 text-center',
        variant === 'full-page' ? 'min-h-svh' : 'min-h-[50svh] flex-1',
        className,
      )}
    >
      <Spinner
        size="xl"
        className="text-primary dark:text-sidebar-primary"
        ariaLabel={loadingLabel}
      />
      <div className="flex flex-col gap-1.5">
        <p className="text-foreground text-sm font-medium">{loadingLabel}</p>
        <p className="text-muted-foreground max-w-sm text-xs">{loadingDescription}</p>
      </div>
      <div className="flex items-center gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="bg-muted-foreground/60 size-1.5 rounded-full motion-safe:animate-pulse"
            style={{ animationDelay: `${dot * 200}ms` }}
          />
        ))}
      </div>
    </section>
  );
}

LoadingState.displayName = 'LoadingState';

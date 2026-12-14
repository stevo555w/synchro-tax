/**
 * Rôle : **Mapping centralisé état métier → classes Tailwind + libellé
 * + icône** pour les badges de statut. Source de vérité UNIQUE côté
 * frontend pour l'affichage des statuts dans les tables, cartes,
 * fiches détail, timelines et filtres.
 *
 * 3 exports principaux :
 *
 *   1. **`STATUS_TONES`** — map plat `status → définition` (77 statuts).
 *      Couvre les statuts génériques et unambiguous (draft, active,
 *      validated, cancelled, published, etc.).
 *
 *   2. **`STATUS_TONES_BY_ENTITY`** — overrides par entité pour les
 *      statuts AMBIGUS (`open`, `closed`) qui signifient des choses
 *      différentes selon le contexte (`integration_health.open` ≠
 *      `organization_obligation.open` ≠ `support_ticket.open`).
 *
 *   3. **`statusTone(status)`** et **`statusToneFor(entity, status)`** —
 *      fonctions d'accès. La première fait un lookup plat avec fallback
 *      neutre ; la seconde consulte d'abord `STATUS_TONES_BY_ENTITY`,
 *      puis retombe sur le lookup plat.
 *
 * ⚠️ **Classes Tailwind centralisées ici** — les 5 tons sémantiques
 *    (`neutral`, `info`, `success`, `warning`, `danger`) sont mappés à
 *    des classes Tailwind **dans ce fichier** (`TONE_CLASSES`). Chaque
 *    `<StatusToneDefinition>` expose un champ `classes` DÉJÀ RÉSOLU
 *    (`classes: TONE_CLASSES.<tone>`). Le composant
 *    `<StatusBadge>` fait juste `cn(def.classes)` — **aucune
 *    résolution runtime**, aucune duplication, aucune logique dans le
 *    composant. Toute modification de palette se fait ICI (source
 *    unique), jamais dans le composant.
 *
 * ⚠️ **Palette sémantique (2025-11)** — les tons utilisent les échelles
 *    Tailwind standard directement (`emerald` / `amber` / `red` /
 *    `sky`). Aucune variable CSS custom `--success-container` ou
 *    similaire (décision `apps/web/app/globals.css` : tokens
 *    `--info` / `--success` / `--warning` / `--error` supprimés au
 *    profit des classes Tailwind natives). Le ton `neutral` utilise
 *    les tokens shadcn (`--secondary` + `--secondary-foreground` +
 *    `--border`) pour rester cohérent avec les surfaces du design
 *    system.
 *
 * ⚠️ **Jamais de couleur seule** — règle d'accessibilité (WCAG 1.4.1
 *    « Use of Color ») : un statut doit toujours être communiqué via
 *    **classes (fond/texte/bordure) + libellé + icône**, jamais
 *    uniquement par la couleur. Daltoniens (8 % des hommes) et
 *    impression N&B doivent lire le statut sans ambiguïté.
 *
 * ⚠️ **Traduction obligatoire** — chaque définition expose :
 *      - `labelKey` — clé i18n (`statuses.<status>` ou
 *        `statuses.<entity>.<status>`). Le composant consommateur fait
 *        `t(def.labelKey, { defaultValue: def.label })`.
 *      - `label` — fallback FR (utilisé si la clé i18n manque dans le
 *        catalogue de messages, ou si l'app tourne sans next-intl).
 *    Un composant qui affiche `def.label` directement (sans `t()`)
 *    viole la règle i18n — utiliser `t()` partout.
 *
 * ⚠️ **Icônes hugeicons — indirectes** — les entrées stockent le NOM
 *    du composant (`'CheckmarkCircle02Icon'`), PAS le composant
 *    lui-même. Le composant consommateur (`<StatusBadge>`) fait la
 *    résolution via un mapping explicite
 *    (`import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'`).
 *    Raison : importer 77 icônes dans ce fichier bundlerait ~100 KB de
 *    hugeicons alors que chaque page n'en utilise que 3-4.
 *
 * ⚠️ **Statuts DB synchronisés** — ce fichier reflète TOUS les enums
 *    `*_status`, `*_state`, `*_result`, `verification_*`, `scan_status`,
 *    `match_status` de la base (migrations 0001–0024). Un nouveau
 *    statut ajouté côté DB DOIT être ajouté ici, sinon il tombe dans
 *    le fallback neutre (`tone: 'neutral'`, icône `CircleIcon`,
 *    label = la valeur brute) — visible immédiatement en QA mais pas
 *    de crash.
 *
 * ⚠️ **Contraste WCAG AA** — chaque ton (light + dark) respecte un
 *    ratio ≥ 4.5:1 (texte sur fond). `emerald-700` sur `emerald-50`
 *    = 5.9:1, `red-700` sur `red-50` = 6.4:1, `amber-700` sur
 *    `amber-50` = 4.7:1 (limite), `sky-700` sur `sky-50` = 5.8:1.
 *    Dark mode : ratios équivalents (300 sur 950/40). Ne PAS dégrader
 *    ces classes sans re-vérifier.
 *
 * Dépend de :
 *   - rien (fichier pur de constantes — pas d'import runtime)
 *
 * Utilisé par (liste non exhaustive) :
 *   - `components/common/status-badge.tsx` — rendu `<StatusBadge />`
 *     (consomme `def.classes` + `def.labelKey` + `def.icon`)
 *   - `features/invoicing/tables/invoices.columns.tsx` — colonne statut
 *   - `features/accounting/tables/entries.columns.tsx` — colonne statut
 *   - `features/declarations/tables/cases.columns.tsx` — colonne statut
 *   - `features/payments/tables/attempts.columns.tsx` — colonne statut
 *   - `features/organizations/components/verification-badge.tsx` — statut
 *   - `features/app-platform/components/install-badge.tsx` — statut
 *   - `features/support/components/ticket-priority.tsx` — priorité
 *   - `components/layout/notification-item.tsx` — canal (icône)
 *
 * Migrations d'origine :
 *   - `0001_foundation` (user_status, verification_status, verification_result)
 *   - `0002_identity` (pending_verification, locked, disabled, anonymized)
 *   - `0003_organizations_access` (membership_status, grant_status)
 *   - `0004_accounting` (entry_status, entry_kind, period_status)
 *   - `0006_invoicing` (invoice_status, invoice_doc_type, delivery_status)
 *   - `0007_tax_declarations` (declaration_status, obligation_status, rule_set_status)
 *   - `0008_payments_links` (payment_status, invoice_payment_status, advance_status)
 *   - `0009_platform` (import_status, import_row_status, transaction_match_status)
 *   - `0018_commerce_payroll` (payroll_run_status, catalog_item_kind)
 *   - `0020_app_platform` (app lifecycle statuses, webhook statuses)
 *   - `0021_rls_supabase_hardening` (audit_outcome, actor_type)
 *   - `0023_addons_marketplace` (integration statuses, api_availability, circuit_state)
 *   - `0024_organization_marketplace` (marketplace publication state)
 */

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ton visuel sémantique d'un statut — référence UNIQUEMENT sémantique
 * (utilisée pour les analytics, le debug, les tags Sentry, et comme clé
 * de lookup dans `TONE_CLASSES`).
 *
 * ⚠️ **Ne PAS utiliser `tone` pour dériver des classes côté consommateur**
 *    — le champ `classes` de `<StatusToneDefinition>` est DÉJÀ résolu.
 *    Utiliser `def.classes` directement.
 *
 * ⚠️ **Ne PAS inventer de ton** — un nouveau ton nécessiterait une
 *    entrée dans `TONE_CLASSES` ET une mise à jour du design system.
 *    Utiliser les 5 existants.
 */
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/**
 * Nom d'un composant icône hugeicons (`@hugeicons/core-free-icons`).
 *
 * ⚠️ **Type volontairement ouvert (`string`)** — pas d'union stricte
 *    des 77 noms utilisés. Raison : un nouveau statut peut référencer
 *    une icône non listée, et le consommateur (`<StatusBadge>`) fait
 *    une résolution runtime avec fallback (`CircleIcon`) si le nom
 *    n'existe pas dans son mapping. Une union stricte forcerait à
 *    modifier deux fichiers à chaque ajout.
 *
 * ⚠️ **Convention** — le nom DOIT correspondre à l'export PascalCase
 *    de `@hugeicons/core-free-icons` (suffixe `Icon`). Ex :
 *    `CheckmarkCircle02Icon`, `Cancel01Icon`, `Alert02Icon`.
 */
export type StatusIconName = string;

/**
 * Définition complète d'un ton de statut.
 *
 * ⚠️ **Utiliser `labelKey` avec `t()`** — le `label` n'est qu'un
 *    fallback FR :
 *    ```tsx
 *    const def = statusTone(status);
 *    const t = useTranslations();
 *    const label = t(def.labelKey, { defaultValue: def.label });
 *    ```
 *
 * ⚠️ **`classes` DÉJÀ résolu** — le consommateur (`<StatusBadge>`)
 *    utilise `cn(def.classes)` sans aucune résolution runtime. Toute
 *    modification de palette se fait dans `TONE_CLASSES` (source
 *    unique), jamais dans le composant.
 */
export interface StatusToneDefinition {
  /** Ton visuel sémantique (neutral | info | success | warning | danger). */
  tone: StatusTone;
  /**
   * Classes Tailwind complètes — fond, texte, bordure, + variants dark.
   * Résolues depuis `TONE_CLASSES[tone]` à la construction de l'objet.
   */
  classes: string;
  /** Libellé FR (fallback si i18n indisponible). */
  label: string;
  /**
   * Clé i18n complète — `statuses.<status>` pour les statuts
   * génériques, `statuses.<entity>.<status>` pour les entity-specific.
   */
  labelKey: string;
  /** Nom du composant icône hugeicons (`*Icon`). */
  icon: StatusIconName;
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSES TAILWIND (source UNIQUE des palettes de statut)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes Tailwind complètes par ton sémantique — **source UNIQUE** de
 * la palette des badges de statut.
 *
 * ⚠️ **Toute modification de couleur se fait ICI** — les
 *    `<StatusToneDefinition>` font `classes: TONE_CLASSES[<tone>]` à
 *    la construction. Changer une valeur ici propage automatiquement
 *    à tous les statuts du même ton (77+).
 *
 * ⚠️ **Palette sémantique Tailwind standard** — `emerald` / `amber` /
 *    `red` / `sky`. Pas de tokens CSS custom (`--success-container`
 *    etc.) — décision `apps/web/app/globals.css` (2025-11).
 *
 * ⚠️ **Structure light mode** — `bg-*-50` + `text-*-700` +
 *    `border-*-200` (contraste WCAG AA ≥ 4.5:1).
 *
 * ⚠️ **Structure dark mode** — `dark:bg-*-950/40` +
 *    `dark:text-*-300` + `dark:border-*-800` (opacité 40 % pour
 *    laisser transparaître le fond de surface, contraste équivalent).
 *
 * ⚠️ **`neutral` = tokens shadcn** — pas une couleur arbitraire.
 *    Utilise `--secondary`, `--secondary-foreground`, `--border`
 *    pour rester cohérent avec les surfaces du design system.
 *
 * ⚠️ **Ne PAS dégrader le contraste** — `amber-700` sur `amber-50`
 *    est déjà à la limite (4.7:1). Ne PAS descendre à `amber-600`
 *    (échoue WCAG AA).
 */
const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-secondary text-secondary-foreground border-border',
  info:
    'bg-sky-50 text-sky-700 border-sky-200 ' +
    'dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
  success:
    'bg-emerald-50 text-emerald-700 border-emerald-200 ' +
    'dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  warning:
    'bg-amber-50 text-amber-700 border-amber-200 ' +
    'dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  danger:
    'bg-red-50 text-red-700 border-red-200 ' +
    'dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
};

// ════════════════════════════════════════════════════════════════════════════
// FALLBACK (statut inconnu)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fallback pour un statut absent de la carte — affiche la valeur BRUTE
 * (celle du backend) avec les classes `neutral` et l'icône `CircleIcon`.
 *
 * ⚠️ **Visible en QA** — un statut non mappé sera immédiatement repéré
 *    (label = `'some_new_status'` au lieu d'un texte FR). Ne PAS ignorer
 *    ces cas en production — ajouter l'entrée dans `STATUS_TONES`.
 */
const FALLBACK_TONE: Omit<StatusToneDefinition, 'label' | 'labelKey'> = {
  tone: 'neutral',
  classes: TONE_CLASSES.neutral,
  icon: 'CircleIcon',
};

// ════════════════════════════════════════════════════════════════════════════
// MAP PLAT — statuts génériques et unambigus
// ════════════════════════════════════════════════════════════════════════════

/**
 * Table `status → définition` — couvre tous les statuts dont le sens
 * est IDENTIQUE quel que soit le contexte métier.
 *
 * ⚠️ **Ordre alphabétique par groupe** — facilite la revue et la
 *    comparaison avec les enums DB. Ne PAS dévier.
 *
 * ⚠️ **Les ambiguïtés (`open` / `closed`)** — voir
 *    `STATUS_TONES_BY_ENTITY` ci-dessous. La version plat de `open`
 *    correspond aux usages « période ouverte » / « ticket ouvert »
 *    (info, générique).
 */
export const STATUS_TONES: Record<string, StatusToneDefinition> = {
  // ══ Brouillons & workflow éditorial ═════════════════════════════════
  draft: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Brouillon',
    labelKey: 'statuses.draft',
    icon: 'FileEditIcon',
  },

  // ══ Validation comptable (accounting_entries.status) ════════════════
  validated: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Validée',
    labelKey: 'statuses.validated',
    icon: 'CheckmarkCircle02Icon',
  },
  corrected: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Corrigée',
    labelKey: 'statuses.corrected',
    icon: 'PencilEdit02Icon',
  },
  posted: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Comptabilisée',
    labelKey: 'statuses.posted',
    icon: 'CheckmarkCircle02Icon',
  },
  reversed: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Extournée',
    labelKey: 'statuses.reversed',
    icon: 'RefreshIcon',
  },

  // ══ Facturation (invoices.status + derived) ═════════════════════════
  issued: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Émise',
    labelKey: 'statuses.issued',
    icon: 'SentIcon',
  },
  paid: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Payée',
    labelKey: 'statuses.paid',
    icon: 'CheckmarkCircle02Icon',
  },
  partially_paid: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Partiellement payée',
    labelKey: 'statuses.partially_paid',
    icon: 'Wallet02Icon',
  },
  overdue: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'En retard',
    labelKey: 'statuses.overdue',
    icon: 'Alert02Icon',
  },

  // ══ Déclarations (declaration_cases.status) ═════════════════════════
  prepared: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Préparée',
    labelKey: 'statuses.prepared',
    icon: 'File02Icon',
  },
  awaiting_review: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En attente de revue',
    labelKey: 'statuses.awaiting_review',
    icon: 'Time04Icon',
  },
  ready: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Prête',
    labelKey: 'statuses.ready',
    icon: 'CheckmarkCircle02Icon',
  },
  submitting: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: "En cours d'envoi",
    labelKey: 'statuses.submitting',
    icon: 'Loading03Icon',
  },
  submitted: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Envoyée',
    labelKey: 'statuses.submitted',
    icon: 'SentIcon',
  },
  accepted: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Acceptée',
    labelKey: 'statuses.accepted',
    icon: 'CheckmarkCircle02Icon',
  },
  rejected: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Rejetée',
    labelKey: 'statuses.rejected',
    icon: 'Cancel01Icon',
  },
  error: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Erreur',
    labelKey: 'statuses.error',
    icon: 'Alert02Icon',
  },

  // ══ Génériques (période, ticket — voir overrides pour ambiguïtés) ═══
  open: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Ouvert',
    labelKey: 'statuses.open',
    icon: 'InformationCircleIcon',
  },
  closed: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Clôturé',
    labelKey: 'statuses.closed',
    icon: 'StopIcon',
  },
  cancelled: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Annulé',
    labelKey: 'statuses.cancelled',
    icon: 'Cancel01Icon',
  },

  // ══ Utilisateur (users.status) ══════════════════════════════════════
  pending_verification: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En attente de vérification',
    labelKey: 'statuses.pending_verification',
    icon: 'Time04Icon',
  },
  active: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Actif',
    labelKey: 'statuses.active',
    icon: 'CheckmarkCircle02Icon',
  },
  locked: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Verrouillé',
    labelKey: 'statuses.locked',
    icon: 'LockIcon',
  },
  disabled: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Désactivé',
    labelKey: 'statuses.disabled',
    icon: 'CancelCircleIcon',
  },
  anonymized: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Anonymisé',
    labelKey: 'statuses.anonymized',
    icon: 'UserRemove01Icon',
  },

  // ══ Membership & grants ═════════════════════════════════════════════
  suspended: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Suspendu',
    labelKey: 'statuses.suspended',
    icon: 'StopIcon',
  },
  revoked: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Révoqué',
    labelKey: 'statuses.revoked',
    icon: 'Cancel01Icon',
  },

  // ══ Vérification (organization.verification_status) ═════════════════
  to_complete: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'À compléter',
    labelKey: 'statuses.to_complete',
    icon: 'FileEditIcon',
  },
  in_verification: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En vérification',
    labelKey: 'statuses.in_verification',
    icon: 'Time04Icon',
  },
  verified: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Vérifié',
    labelKey: 'statuses.verified',
    icon: 'CheckmarkBadge01Icon',
  },
  unverified: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Non vérifié',
    labelKey: 'statuses.unverified',
    icon: 'Time04Icon',
  },
  to_correct: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'À corriger',
    labelKey: 'statuses.to_correct',
    icon: 'PencilEdit02Icon',
  },
  unavailable: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Indisponible',
    labelKey: 'statuses.unavailable',
    icon: 'InformationCircleIcon',
  },

  // ══ Paiement (payment_attempts.status) ══════════════════════════════
  created: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Créé',
    labelKey: 'statuses.created',
    icon: 'PlusSignCircleIcon',
  },
  pending: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En attente',
    labelKey: 'statuses.pending',
    icon: 'Time04Icon',
  },
  succeeded: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Réussi',
    labelKey: 'statuses.succeeded',
    icon: 'CheckmarkCircle02Icon',
  },
  failed: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Échoué',
    labelKey: 'statuses.failed',
    icon: 'Cancel01Icon',
  },
  expired: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Expiré',
    labelKey: 'statuses.expired',
    icon: 'Time04Icon',
  },
  refunded: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Remboursé',
    labelKey: 'statuses.refunded',
    icon: 'RefreshIcon',
  },
  pending_confirmation: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En attente de confirmation',
    labelKey: 'statuses.pending_confirmation',
    icon: 'Time04Icon',
  },
  confirmed: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Confirmé',
    labelKey: 'statuses.confirmed',
    icon: 'CheckmarkCircle02Icon',
  },

  // ══ Obligations (génériques) ════════════════════════════════════════
  completed: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Complété',
    labelKey: 'statuses.completed',
    icon: 'CheckmarkCircle02Icon',
  },
  waived: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Dispensé',
    labelKey: 'statuses.waived',
    icon: 'MinusSignCircleIcon',
  },

  // ══ Livraison (invoice_deliveries, notification_deliveries) ═════════
  queued: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'En file',
    labelKey: 'statuses.queued',
    icon: 'Time04Icon',
  },
  sent: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Envoyé',
    labelKey: 'statuses.sent',
    icon: 'SentIcon',
  },
  delivered: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Livré',
    labelKey: 'statuses.delivered',
    icon: 'CheckmarkCircle02Icon',
  },
  abandoned: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Abandonné',
    labelKey: 'statuses.abandoned',
    icon: 'Cancel01Icon',
  },

  // ══ Import (import_batches, import_rows) ════════════════════════════
  uploaded: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Téléversé',
    labelKey: 'statuses.uploaded',
    icon: 'Upload01Icon',
  },
  applied: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Appliqué',
    labelKey: 'statuses.applied',
    icon: 'CheckmarkCircle02Icon',
  },
  duplicate: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Doublon',
    labelKey: 'statuses.duplicate',
    icon: 'Copy01Icon',
  },

  // ══ Scan antivirus (documents.scan_status) ══════════════════════════
  clean: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Sain',
    labelKey: 'statuses.clean',
    icon: 'Shield01Icon',
  },
  infected: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Infecté',
    labelKey: 'statuses.infected',
    icon: 'Alert02Icon',
  },

  // ══ Rapprochement bancaire (account_transactions.match_status) ══════
  unmatched: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Non rapproché',
    labelKey: 'statuses.unmatched',
    icon: 'Alert02Icon',
  },
  matched: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Rapproché',
    labelKey: 'statuses.matched',
    icon: 'CheckmarkCircle02Icon',
  },
  ignored: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Ignoré',
    labelKey: 'statuses.ignored',
    icon: 'MinusSignCircleIcon',
  },

  // ══ Support (support_tickets.status) ════════════════════════════════
  waiting_user: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En attente du client',
    labelKey: 'statuses.waiting_user',
    icon: 'Time04Icon',
  },
  resolved: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Résolu',
    labelKey: 'statuses.resolved',
    icon: 'CheckmarkCircle02Icon',
  },

  // ══ Demandes RGPD (data_requests.status) ════════════════════════════
  received: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Reçue',
    labelKey: 'statuses.received',
    icon: 'Download01Icon',
  },
  in_progress: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En cours',
    labelKey: 'statuses.in_progress',
    icon: 'Loading03Icon',
  },

  // ══ Avances client (customer_advances.status) ═══════════════════════
  exhausted: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Épuisée',
    labelKey: 'statuses.exhausted',
    icon: 'MinusSignCircleIcon',
  },

  // ══ Jeux de règles (tax_rule_sets.status) ═══════════════════════════
  in_validation: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En validation',
    labelKey: 'statuses.in_validation',
    icon: 'Time04Icon',
  },
  retired: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Retiré',
    labelKey: 'statuses.retired',
    icon: 'Archive01Icon',
  },

  // ══ Cycle de vie application (app_listings, app_versions) ═══════════
  in_review: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'En revue',
    labelKey: 'statuses.in_review',
    icon: 'Time04Icon',
  },
  published: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Publié',
    labelKey: 'statuses.published',
    icon: 'CheckmarkCircle02Icon',
  },
  deprecated: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Déprécié',
    labelKey: 'statuses.deprecated',
    icon: 'Archive01Icon',
  },
  uninstalled: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Désinstallé',
    labelKey: 'statuses.uninstalled',
    icon: 'Delete02Icon',
  },
  trialing: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: "Période d'essai",
    labelKey: 'statuses.trialing',
    icon: 'Time04Icon',
  },

  // ══ Intégrations (integration_capabilities.mode, health) ════════════
  live: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'En production',
    labelKey: 'statuses.live',
    icon: 'CheckmarkCircle02Icon',
  },
  sandbox: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Bac à sable',
    labelKey: 'statuses.sandbox',
    icon: 'FlaskConicalIcon',
  },
  assisted: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Assisté',
    labelKey: 'statuses.assisted',
    icon: 'UserCircleIcon',
  },
  half_open: {
    tone: 'warning',
    classes: TONE_CLASSES.warning,
    label: 'Disjoncteur semi-ouvert',
    labelKey: 'statuses.half_open',
    icon: 'Alert02Icon',
  },

  // ══ Audit (audit_events.outcome) ════════════════════════════════════
  success: {
    tone: 'success',
    classes: TONE_CLASSES.success,
    label: 'Succès',
    labelKey: 'statuses.success',
    icon: 'CheckmarkCircle02Icon',
  },
  denied: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Refusé',
    labelKey: 'statuses.denied',
    icon: 'Cancel01Icon',
  },
  failure: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Échec',
    labelKey: 'statuses.failure',
    icon: 'Cancel01Icon',
  },

  // ══ Priorité support (support_tickets.priority) ═════════════════════
  low: {
    tone: 'neutral',
    classes: TONE_CLASSES.neutral,
    label: 'Basse',
    labelKey: 'statuses.low',
    icon: 'ArrowDown01Icon',
  },
  normal: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Normale',
    labelKey: 'statuses.normal',
    icon: 'EqualSignIcon',
  },
  high: {
    tone: 'danger',
    classes: TONE_CLASSES.danger,
    label: 'Haute',
    labelKey: 'statuses.high',
    icon: 'ArrowUp01Icon',
  },

  // ══ Source de confirmation (declaration_cases.confirmation_source) ══
  manual_proof: {
    tone: 'info',
    classes: TONE_CLASSES.info,
    label: 'Preuve manuelle',
    labelKey: 'statuses.manual_proof',
    icon: 'File02Icon',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// MAP PAR ENTITÉ — overrides pour statuts ambigus
// ════════════════════════════════════════════════════════════════════════════

/**
 * Overrides `entity → status → définition` pour les statuts dont le SENS
 * dépend de l'entité porteuse.
 *
 * ⚠️ **Pourquoi `open` est ambigu** :
 *      - `fiscal_year.open` / `accounting_period.open` = « Ouvert »
 *        (info, prêt à recevoir des écritures) ;
 *      - `organization_obligation.open` = « À traiter » (warning,
 *        actionnable par l'utilisateur) ;
 *      - `customer_advance.open` = « Disponible » (info, solde
 *        utilisable) ;
 *      - `integration_health.state = 'open'` = « Disjoncteur ouvert »
 *        (danger, service en panne) ;
 *      - `support_ticket.open` = « Ouvert » (info, demande active).
 *
 *    Idem pour `closed` (`integration_health.closed` = sain, pas fermé).
 *
 * ⚠️ **Usage** — `statusToneFor(entity, status)` consulte cette map
 *    EN PREMIER, puis retombe sur `STATUS_TONES`. Sans `entity`,
 *    `statusTone(status)` utilise uniquement la map plate.
 */
export const STATUS_TONES_BY_ENTITY: Record<string, Record<string, StatusToneDefinition>> = {
  organization_obligation: {
    open: {
      tone: 'warning',
      classes: TONE_CLASSES.warning,
      label: 'À traiter',
      labelKey: 'statuses.organization_obligation.open',
      icon: 'Alert02Icon',
    },
  },

  customer_advance: {
    open: {
      tone: 'info',
      classes: TONE_CLASSES.info,
      label: 'Disponible',
      labelKey: 'statuses.customer_advance.open',
      icon: 'Wallet02Icon',
    },
  },

  integration_health: {
    open: {
      tone: 'danger',
      classes: TONE_CLASSES.danger,
      label: 'Disjoncteur ouvert',
      labelKey: 'statuses.integration_health.open',
      icon: 'Alert02Icon',
    },
    closed: {
      tone: 'success',
      classes: TONE_CLASSES.success,
      label: 'Fermé (sain)',
      labelKey: 'statuses.integration_health.closed',
      icon: 'CheckmarkCircle02Icon',
    },
    half_open: {
      tone: 'warning',
      classes: TONE_CLASSES.warning,
      label: 'Disjoncteur semi-ouvert',
      labelKey: 'statuses.integration_health.half_open',
      icon: 'Alert02Icon',
    },
  },

  support_ticket: {
    open: {
      tone: 'info',
      classes: TONE_CLASSES.info,
      label: 'Ouvert',
      labelKey: 'statuses.support_ticket.open',
      icon: 'Message01Icon',
    },
  },

  user_consent: {
    up_to_date: {
      tone: 'success',
      classes: TONE_CLASSES.success,
      label: 'À jour',
      labelKey: 'statuses.user_consent.up_to_date',
      icon: 'CheckmarkCircle02Icon',
    },
    pending_renewal: {
      tone: 'warning',
      classes: TONE_CLASSES.warning,
      label: 'Renouvellement requis',
      labelKey: 'statuses.user_consent.pending_renewal',
      icon: 'Time04Icon',
    },
    never_accepted: {
      tone: 'danger',
      classes: TONE_CLASSES.danger,
      label: 'Jamais accepté',
      labelKey: 'statuses.user_consent.never_accepted',
      icon: 'Alert02Icon',
    },
  },

  user_session: {
    active: {
      tone: 'success',
      classes: TONE_CLASSES.success,
      label: 'Active',
      labelKey: 'statuses.user_session.active',
      icon: 'CheckmarkCircle02Icon',
    },
    expired: {
      tone: 'neutral',
      classes: TONE_CLASSES.neutral,
      label: 'Expirée',
      labelKey: 'statuses.user_session.expired',
      icon: 'Time04Icon',
    },
    revoked: {
      tone: 'danger',
      classes: TONE_CLASSES.danger,
      label: 'Révoquée',
      labelKey: 'statuses.user_session.revoked',
      icon: 'Cancel01Icon',
    },
  },

  user_session_current: {
    active: {
      tone: 'info',
      classes: TONE_CLASSES.info,
      label: 'Session actuelle',
      labelKey: 'statuses.user_session_current.active',
      icon: 'InformationCircleIcon',
    },
    inactive: {
      tone: 'neutral',
      classes: TONE_CLASSES.neutral,
      label: 'Autre session',
      labelKey: 'statuses.user_session_current.inactive',
      icon: 'CircleIcon',
    },
  },
};

// ════════════════════════════════════════════════════════════════════════════
// ACCESSEURS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Retourne la définition d'un statut — **lookup plat** (sans contexte
 * d'entité).
 *
 * ⚠️ **Pour les statuts ambigus** (`open`, `closed`), préférer
 *    `statusToneFor(entity, status)` qui donne une sémantique
 *    correcte. Cette fonction retourne la version GÉNÉRIQUE de
 *    `STATUS_TONES`.
 *
 * @param status - Valeur de statut (sortie backend, ex. `'draft'`).
 * @returns La définition (tone, classes, label, labelKey, icon).
 *          Fallback neutre (`label = status brut`, icône `CircleIcon`,
 *          `classes = TONE_CLASSES.neutral`) si inconnu.
 *
 * @example Server Component — badge sans entité
 *   ```tsx
 *   <StatusBadge {...statusTone('paid')} />
 *   // → tone: 'success', classes: 'bg-emerald-50 text-emerald-700 ...'
 *   ```
 */
export function statusTone(status: string): StatusToneDefinition {
  const def = STATUS_TONES[status];
  if (def) return def;

  return {
    ...FALLBACK_TONE,
    label: status,
    labelKey: `statuses.${status}`,
  };
}

/**
 * Retourne la définition d'un statut — **lookup entity-aware**.
 *
 * ⚠️ **Ordre de résolution** :
 *      1. `STATUS_TONES_BY_ENTITY[entity]?.[status]` (override
 *         entity-specific) ;
 *      2. `STATUS_TONES[status]` (map plat générique) ;
 *      3. fallback neutre.
 *
 * ⚠️ **`entity` DOIT être le nom de table snake_case** —
 *    `'organization_obligation'`, `'integration_health'`,
 *    `'customer_advance'`, `'support_ticket'`. Les autres entités
 *    n'ont pas d'override (le lookup plat suffit).
 *
 * @param entity - Nom de table snake_case (ex. `'support_ticket'`).
 * @param status - Valeur de statut (ex. `'open'`).
 * @returns La définition résolue (avec `classes` déjà résolu).
 *
 * @example Server Component — badge d'obligation
 *   ```tsx
 *   <StatusBadge {...statusToneFor('organization_obligation', obligation.status)} />
 *   // → tone: 'warning', classes: 'bg-amber-50 text-amber-700 ...', label: 'À traiter'
 *   ```
 *
 * @example Server Component — badge de ticket
 *   ```tsx
 *   <StatusBadge {...statusToneFor('support_ticket', ticket.status)} />
 *   // → tone: 'info', classes: 'bg-sky-50 ...', label: 'Ouvert', icône message
 *   ```
 */
export function statusToneFor(entity: string, status: string): StatusToneDefinition {
  const entityMap = STATUS_TONES_BY_ENTITY[entity];
  const def = entityMap?.[status];
  if (def) return def;
  return statusTone(status);
}

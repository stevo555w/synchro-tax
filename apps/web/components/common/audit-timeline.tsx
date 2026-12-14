/**
 * Rôle : **Frise d'événements d'audit** — affiche une chronologie
 * verticale d'événements (`audit_events`, `declaration_events`,
 * `payment_attempts`), avec icône par type d'action, badge de résultat
 * (succès/échec/refusé), acteur et date relative. Utilisée dans les
 * fiches détail pour raconter l'historique d'une entité.
 *
 * **Structure d'un événement** :
 *
 *   ```ts
 *   interface AuditEvent {
 *     id: string;
 *     action: string;           // 'invoice.created', 'declaration.submitted'
 *     occurred_at: string;      // ISO 8601
 *     actor?: { fullName?: string } | null;
 *     outcome?: string;         // 'success' | 'denied' | 'failure'
 *     metadata?: Record<string, unknown>;
 *   }
 *   ```
 *
 * **3 variantes de taille** :
 *
 *   1. **`variant="compact"`** — icône `size-6`, gap `space-y-3`, texte
 *      `text-xs`. Pour les fiches denses (session detail, device detail).
 *
 *   2. **`variant="default"`** (défaut) — icône `size-8`, gap `space-y-4`,
 *      texte `text-sm`. Pour la majorité des fiches (facture, déclaration).
 *
 *   3. **`variant="detailed"`** — icône `size-10`, gap `space-y-6`,
 *      affiche `metadata` (JSON collapsible) et `correlationId`. Pour
 *      la page `/admin/compliance/audit-events` (audit trail administrateur).
 *
 * ⚠️ **`action` — libellé i18n** — l'action brute (`'invoice.created'`)
 *    est cherchée sous `audit.actions.<action>`. Si la clé n'existe pas,
 *    l'action brute est affichée.
 *
 * ⚠️ **Icône par action** — pas de mapping exhaustif. Chaque événement
 *    affiche l'icône par défaut `Time04Icon`. Pour les 6 actions les
 *    plus fréquentes (created, updated, deleted, submitted, approved,
 *    rejected), une icône dédiée améliore la lisibilité. Voir
 *    `ACTION_ICONS` ci-dessous.
 *
 * ⚠️ **`outcome`** — quand fourni, le badge est affiché à droite du
 *    titre (`<StatusBadge status={outcome} />`). Les outcomes connus
 *    (`'success'`, `'denied'`, `'failure'`) ont leur mapping dans
 *    `status-tones.ts`. Un outcome inconnu tombe en badge neutre.
 *
 * ⚠️ **`actor`** — peut être `null` (action système automatique, webhook
 *    entrant). Le libellé affiche alors « Système » au lieu de
 *    « Utilisateur » (avec un ton muted). Un acteur anonymisé affiche
 *    « Utilisateur supprimé ».
 *
 * ⚠️ **`metadata`** — masquée par défaut. Un `<details>` par événement
 *    permet de l'afficher (JSON pretty-printed). Utile pour les
 *    investigations support. **NE PAS** afficher automatiquement — la
 *    majorité des utilisateurs n'ont pas besoin de voir le payload.
 *
 * ⚠️ **Frise verticale** — la ligne de connexion est un pseudo-élément
 *    (`before:`) sur chaque `<li>` sauf le dernier. Couleur
 *    `border-border`, épaisseur 1px. Ne PAS utiliser de `<svg>` — les
 *    pseudo-éléments CSS sont plus simples et plus accessibles
 *    (`aria-hidden` implicite).
 *
 * ⚠️ **Accessibilité** — `<ol>` sémantique (`<li>` par événement).
 *    Ordre chronologique inversé (`newest first`) par défaut — la
 *    majorité des UIs d'audit montre le plus récent en premier.
 *    Passer `order="oldest-first"` pour inverser.
 *
 * Dépend de :
 *   - `@/components/common/date-display` (`DateDisplay`,
 *     `variant="relative"`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`Time04Icon`, `PlusSignCircleIcon`, `PencilEdit02Icon`,
 *     `Delete02Icon`, `SentIcon`, `CheckmarkCircle02Icon`,
 *     `Cancel01Icon`)
 *   - `next-intl` (`useTranslations`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/invoicing/components/invoice-detail.tsx` — historique
 *     de la facture
 *   - `features/declarations/components/declaration-detail.tsx` —
 *     événements de la déclaration
 *   - `features/auth/components/session-detail.tsx` — historique
 *     d'une session
 *   - `app/[locale]/(app)/admin/compliance/audit-events/page.tsx` — audit trail
 *     plateforme (`variant="detailed"`)
 *   - `app/[locale]/(app)/o/[organizationId]/audit/page.tsx` — audit
 *     org-scoped
 *
 * Migrations d'origine :
 *   - `0007_tax_declarations` (`declaration_events`)
 *   - `0009_platform` (`audit_events`)
 *   - `0021_rls_supabase_hardening` (audit outcome enum)
 */

'use client';

import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  PencilEdit02Icon,
  PlusSignCircleIcon,
  SentIcon,
  Time04Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { cn } from '@workspace/ui/lib/utils';

import { DateDisplay } from './date-display';
import { StatusBadge } from './status-badge';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Forme minimale d'un événement d'audit — doit correspondre au shape
 * retourné par le backend (`audit_events`, `declaration_events`).
 */
export interface AuditEvent {
  /** UUID de l'événement. */
  id: string;
  /** Action brute (`'invoice.created'`, `'declaration.submitted'`). */
  action: string;
  /** Timestamp ISO 8601 (`occurred_at` en DB). */
  occurred_at: string;
  /** Acteur (`null` si action système). */
  actor?: { fullName?: string } | null;
  /** Résultat (`'success' | 'denied' | 'failure'`). Optionnel. */
  outcome?: string;
  /** Payload additionnel (metadata JSON). Optionnel. */
  metadata?: Record<string, unknown>;
  /** Correlation ID pour le support. Optionnel. */
  correlationId?: string;
}

/**
 * Variante de taille de la timeline.
 */
export type AuditTimelineVariant = 'compact' | 'default' | 'detailed';

/**
 * Ordre chronologique.
 */
export type AuditTimelineOrder = 'newest-first' | 'oldest-first';

/**
 * Props du `<AuditTimeline>`.
 */
export interface AuditTimelineProps {
  /** Liste d'événements (déjà triés ou triés par le composant). */
  events: AuditEvent[];
  /** Variante de taille (défaut `'default'`). */
  variant?: AuditTimelineVariant;
  /** Ordre chronologique (défaut `'newest-first'`). */
  order?: AuditTimelineOrder;
  /** Message si aucun événement (défaut `'Aucun événement.'`). */
  emptyMessage?: string;
  /** Classe CSS additionnelle sur le conteneur. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mapping des actions fréquentes vers leur icône.
 *
 * ⚠️ **Mapping partiel** — les actions non listées utilisent
 *    `Time04Icon` (icône « horloge », neutre, évoque le temps qui
 *    passe). Pas besoin de couvrir toutes les actions.
 */
const ACTION_ICONS: Record<string, IconSvgElement> = {
  create: PlusSignCircleIcon,
  created: PlusSignCircleIcon,
  update: PencilEdit02Icon,
  updated: PencilEdit02Icon,
  delete: Delete02Icon,
  deleted: Delete02Icon,
  submit: SentIcon,
  submitted: SentIcon,
  approve: CheckmarkCircle02Icon,
  approved: CheckmarkCircle02Icon,
  reject: Cancel01Icon,
  rejected: Cancel01Icon,
};

/**
 * Styles par variante (icône, gap, texte).
 */
const VARIANT_STYLES: Record<
  AuditTimelineVariant,
  {
    iconWrapper: string;
    iconSize: string;
    gap: string;
    title: string;
    meta: string;
  }
> = {
  compact: {
    iconWrapper: 'size-6',
    iconSize: 'size-3',
    gap: 'space-y-2',
    title: 'text-xs',
    meta: 'text-[10px]',
  },
  default: {
    iconWrapper: 'size-8',
    iconSize: 'size-4',
    gap: 'space-y-3',
    title: 'text-sm',
    meta: 'text-xs',
  },
  detailed: {
    iconWrapper: 'size-10',
    iconSize: 'size-5',
    gap: 'space-y-5',
    title: 'text-sm',
    meta: 'text-xs',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Extrait l'icône correspondant à l'action (fallback `Time04Icon`).
 *
 * ⚠️ **Extraction du verbe** — `'invoice.created'` → `'created'`.
 *    On prend le dernier segment après le `.` et on le matche dans
 *    `ACTION_ICONS`.
 */
function resolveActionIcon(action: string): IconSvgElement {
  const parts = action.split('.');
  const verb = parts[parts.length - 1]?.toLowerCase() ?? '';
  return ACTION_ICONS[verb] ?? Time04Icon;
}

/**
 * Fallback humain pour une action non traduite.
 *
 * ⚠️ **Parser minimal** — `'invoice.created'` → `'Création de la facture'`
 *    n'est pas implémenté ici (nécessiterait un mapping exhaustif).
 *    On retourne `'invoice.created'` brut. La traduction i18n est la
 *    responsabilité du catalogue `messages/{locale}/audit.json` (à
 *    venir). Ce fallback garantit un affichage lisible en attendant.
 */
function fallbackActionLabel(action: string): string {
  return action;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Frise d'événements d'audit.
 *
 * @example Historique de facture (default, newest first)
 *   ```tsx
 *   <AuditTimeline events={invoice.auditEvents} />
 *   ```
 *
 * @example Fiche session (compact)
 *   ```tsx
 *   <AuditTimeline events={session.events} variant="compact" />
 *   ```
 *
 * @example Audit trail plateforme (detailed, oldest first)
 *   ```tsx
 *   <AuditTimeline
 *     events={platformEvents}
 *     variant="detailed"
 *     order="oldest-first"
 *   />
 *   ```
 */
export function AuditTimeline({
  events,
  variant = 'default',
  order = 'newest-first',
  emptyMessage = 'Aucun événement.',
  className,
}: AuditTimelineProps) {
  const t = useTranslations();
  const styles = VARIANT_STYLES[variant];

  // ── Tri ────────────────────────────────────────────────────────────
  const sortedEvents =
    order === 'oldest-first'
      ? [...events].sort(
          (a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime(),
        )
      : [...events].sort(
          (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime(),
        );

  // ── État vide ──────────────────────────────────────────────────────
  if (sortedEvents.length === 0) {
    return <p className={cn('text-muted-foreground text-sm', className)}>{emptyMessage}</p>;
  }

  // ── Timeline ───────────────────────────────────────────────────────
  return (
    <ol className={cn('relative', styles.gap, className)}>
      {sortedEvents.map((event, index) => {
        const isLast = index === sortedEvents.length - 1;
        const Icon = resolveActionIcon(event.action);
        const actionKey = `audit.actions.${event.action}` as Parameters<typeof t>[0];
        const actionLabel = t.has(actionKey) ? t(actionKey) : fallbackActionLabel(event.action);
        const actorName = event.actor?.fullName ?? null;
        const systemKey = 'audit.system' as Parameters<typeof t>[0];
        const actorLabel = actorName ? actorName : t.has(systemKey) ? t(systemKey) : 'Système';

        return (
          <li key={event.id} className="relative flex gap-3 pb-2">
            {/* Ligne de connexion verticale (sauf dernier) */}
            {!isLast && (
              <span className="bg-border absolute bottom-0 left-4 top-8 w-px" aria-hidden="true" />
            )}

            {/* Icône */}
            <div
              className={cn(
                'bg-secondary text-secondary-foreground relative z-10 flex shrink-0 items-center justify-center rounded-full',
                styles.iconWrapper,
              )}
              aria-hidden="true"
            >
              <HugeiconsIcon icon={Icon} className={styles.iconSize} />
            </div>

            {/* Contenu */}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn('font-medium', styles.title)}>{actionLabel}</span>
                {event.outcome && <StatusBadge status={event.outcome} showIcon={false} />}
              </div>

              <div className={cn('text-muted-foreground flex items-center gap-1.5', styles.meta)}>
                <span>{actorLabel}</span>
                <span aria-hidden="true">·</span>
                <DateDisplay value={event.occurred_at} variant="relative" />
              </div>

              {/* Metadata (detailed uniquement) */}
              {variant === 'detailed' && event.metadata && (
                <details className="mt-1.5">
                  <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
                    Détails
                  </summary>
                  <pre className="bg-muted mt-1 overflow-x-auto rounded p-2 text-[10px]">
                    {JSON.stringify(event.metadata, null, 2)}
                  </pre>
                </details>
              )}

              {/* Correlation ID (detailed uniquement) */}
              {variant === 'detailed' && event.correlationId && (
                <p className={cn('text-muted-foreground/70 font-mono', styles.meta)}>
                  {event.correlationId}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

AuditTimeline.displayName = 'AuditTimeline';

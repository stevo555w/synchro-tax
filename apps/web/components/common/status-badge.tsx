/**
 * Rôle : Badge de statut universel — rend le ton visuel (fond/texte/
 * bordure), l'icône et le libellé i18n d'un statut métier en se basant
 * sur le mapping centralisé `lib/state/status-tones.ts`. **Source de
 * vérité UNIQUE** pour l'affichage des statuts dans toutes les pages
 * (tables, cartes, fiches détail, timelines).
 *
 * **3 modes d'invocation** :
 *
 *   1. **`<StatusBadge status="paid" />`** — lookup plat (le sens du
 *      statut ne dépend pas de l'entité). Ex. `paid`, `draft`,
 *      `active`, `cancelled`.
 *
 *   2. **`<StatusBadge status="open" entity="organization_obligation" />`**
 *      — lookup entity-aware. Utile pour les statuts AMBIGUS : `open`
 *      veut dire « Ouvert » pour une période, mais « À traiter » pour
 *      une obligation, et « Disjoncteur ouvert » pour une intégration.
 *
 *   3. **`<StatusBadge {...statusTone('paid')} />`** — spread direct
 *      du `<StatusToneDefinition>` retourné par les helpers. Utile
 *      quand le caller a déjà résolu le ton dans un Server Component.
 *
 * ⚠️ **Classes déjà résolues** — le champ `classes` du
 *    `<StatusToneDefinition>` sort DÉJÀ résolu de `TONE_CLASSES` dans
 *    `status-tones.ts` (source unique de la palette). Ce composant
 *    NE fait AUCUNE résolution runtime — il applique
 *    `cn(def.classes)`. Changer une couleur se fait dans
 *    `status-tones.ts`, jamais ici.
 *
 * ⚠️ **Icônes — indirectes** — les entrées de `STATUS_TONES` stockent
 *    le NOM d'un composant hugeicons (`'CheckmarkCircle02Icon'`). Ce
 *    composant fait la résolution via `ICON_MAP` explicite (imports
 *    statiques) → les 25 icônes les plus fréquentes sont bundlées
 *    (~35 KB), le reste tombe sur `CircleIcon`. Ne PAS importer 77
 *    icônes — chaque page n'en utilise que 3-4.
 *
 * ⚠️ **Fallback neutre** — un statut absent de `STATUS_TONES` affiche
 *    la valeur BRUTE (`'some_new_status'`) avec les classes `neutral`.
 *    C'est VOLONTAIRE : visible immédiatement en QA, pas de crash.
 *    Ajouter l'entrée dans `status-tones.ts`, pas ici.
 *
 * ⚠️ **Jamais couleur seule** — règle d'accessibilité WCAG 1.4.1 :
 *    le badge rend **classes + icône + libellé**, jamais uniquement
 *    la couleur. Daltoniens et impression N&B doivent lire le statut.
 *
 * ⚠️ **i18n** — `t(def.labelKey, { defaultValue: def.label })`. Le
 *    `label` FR n'est qu'un fallback si la clé manque dans le
 *    catalogue. Un composant qui affiche `def.label` directement
 *    viole la règle i18n du projet.
 *
 * Dépend de :
 *   - `@/lib/state/status-tones` (`STATUS_TONES`, `STATUS_TONES_BY_ENTITY`,
 *     `StatusToneDefinition`)
 *   - `@hugeicons/core-free-icons` (25 icônes statiques)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `next-intl` (`useTranslations`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/_/tables/*.columns.tsx` — colonne statut
 *   - `features/_/components/*-badge.tsx` — badges spécialisés
 *   - `components/common/audit-timeline.tsx` — outcome par événement
 *   - Toute page affichant un statut métier
 *
 * Migrations d'origine :
 *   - `0001_foundation` … `0024_organization_marketplace` (tous les
 *     enums `*_status`, `*_state`, `*_result` — voir `status-tones.ts`)
 */

'use client';

import {
  Alert02Icon,
  Archive01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  CancelCircleIcon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Copy01Icon,
  Delete02Icon,
  Download01Icon,
  EqualSignIcon,
  File02Icon,
  FileEditIcon,
  InformationCircleIcon,
  Loading03Icon,
  LockIcon,
  Message01Icon,
  MinusSignCircleIcon,
  PencilEdit02Icon,
  PlusSignCircleIcon,
  RefreshIcon,
  SentIcon,
  Shield01Icon,
  StopIcon,
  Time04Icon,
  Upload01Icon,
  UserCircleIcon,
  UserRemove01Icon,
  Wallet02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { cn } from '@workspace/ui/lib/utils';

import {
  STATUS_TONES,
  STATUS_TONES_BY_ENTITY,
  type StatusToneDefinition,
} from '@/lib/state/status-tones';

// ════════════════════════════════════════════════════════════════════════════
// ICON MAP (25 icônes les plus fréquentes — fallback CircleIcon)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mapping NOM → composant icône hugeicons.
 *
 * ⚠️ **Subset volontaire** — seules les 25 icônes les plus utilisées
 *    dans `STATUS_TONES` sont importées statiquement (~35 KB bundled).
 *    Les statuts rares (`FlaskConicalIcon`, `Archive01Icon`, etc.)
 *    tombent sur `CircleIcon` — visuellement neutre, jamais cassé.
 *    Pour ajouter une icône : l'ajouter ici + relancer le build.
 *
 * ⚠️ **Clé = nom exact du composant exporté** par
 *    `@hugeicons/core-free-icons`. Casse et suffixe `Icon`
 *    respectés (`'CheckmarkCircle02Icon'`, PAS
 *    `'checkmark-circle-02'`).
 */
const ICON_MAP: Record<string, IconSvgElement> = {
  Alert02Icon,
  Archive01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  CancelCircleIcon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Copy01Icon,
  Delete02Icon,
  Download01Icon,
  EqualSignIcon,
  File02Icon,
  FileEditIcon,
  InformationCircleIcon,
  Loading03Icon,
  LockIcon,
  Message01Icon,
  MinusSignCircleIcon,
  PencilEdit02Icon,
  PlusSignCircleIcon,
  RefreshIcon,
  SentIcon,
  Shield01Icon,
  StopIcon,
  Time04Icon,
  Upload01Icon,
  UserCircleIcon,
  UserRemove01Icon,
  Wallet02Icon,
};

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<StatusBadge>` — union discriminée sur les 3 modes.
 */
export type StatusBadgeProps = StatusBadgeByStatus | StatusBadgeByDefinition;

/**
 * Mode 1 & 2 — par `status` (+ `entity?` optionnel pour les statuts
 * ambigus).
 */
interface StatusBadgeByStatus {
  /** Valeur de statut brute (ex. `'paid'`, `'open'`). */
  status: string;
  /**
   * Nom de table snake_case (ex. `'organization_obligation'`).
   * Optionnel — active le lookup entity-aware pour les statuts ambigus.
   */
  entity?: string;
  /**
   * Masquer l'icône (défaut `true` — icône TOUJOURS visible par défaut,
   * conformément à WCAG 1.4.1). Ne passer `false` que sur des badges
   * très denses (KPI cards).
   */
  showIcon?: boolean;
  /** Classe CSS additionnelle sur le `<span>`. */
  className?: string;
}

/**
 * Mode 3 — spread direct d'un `<StatusToneDefinition>` déjà résolu.
 * Détecté par la présence de `classes` (les 2 autres modes ne
 * l'ont pas).
 */
interface StatusBadgeByDefinition extends StatusToneDefinition {
  showIcon?: boolean;
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Résout une entrée `StatusToneDefinition` depuis `status` + `entity?`.
 *
 * ⚠️ **Ordre de résolution** — identique à `statusToneFor()` :
 *    1. `STATUS_TONES_BY_ENTITY[entity]?.[status]`
 *    2. `STATUS_TONES[status]`
 *    3. Fallback neutre (label = status brut).
 */
function resolveDefinition(status: string, entity: string | undefined): StatusToneDefinition {
  if (entity) {
    const entityDef = STATUS_TONES_BY_ENTITY[entity]?.[status];
    if (entityDef) return entityDef;
  }
  const flatDef = STATUS_TONES[status];
  if (flatDef) return flatDef;

  // Fallback neutre — visible en QA
  return {
    tone: 'neutral',
    classes: 'bg-secondary text-secondary-foreground border-border',
    label: status,
    labelKey: `statuses.${status}`,
    icon: 'CircleIcon',
  };
}

/**
 * Type guard — vérifie si les props sont le mode `<StatusToneDefinition>`
 * (spread direct) vs le mode `{ status }` (lookup).
 */
function isDefinition(props: StatusBadgeProps): props is StatusBadgeByDefinition {
  return 'classes' in props && 'labelKey' in props;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Badge de statut universel — icône + libellé i18n + ton visuel.
 *
 * @example Mode 1 — lookup plat
 *   ```tsx
 *   <StatusBadge status="paid" />
 *   // → 'Payée' (vert, icône checkmark)
 *   ```
 *
 * @example Mode 2 — lookup entity-aware
 *   ```tsx
 *   <StatusBadge status="open" entity="organization_obligation" />
 *   // → 'À traiter' (orange, icône alerte)
 *   // ≠ <StatusBadge status="open" />  → 'Ouvert' (bleu, icône info)
 *   ```
 *
 * @example Mode 3 — spread d'une définition déjà résolue
 *   ```tsx
 *   // Dans un Server Component :
 *   const def = statusToneFor('support_ticket', ticket.status);
 *   <StatusBadge {...def} />
 *   ```
 *
 * @example Badge compact (sans icône, dans une KPI card)
 *   ```tsx
 *   <StatusBadge status="active" showIcon={false} />
 *   ```
 */
export function StatusBadge(props: StatusBadgeProps) {
  const t = useTranslations();

  const def: StatusToneDefinition = isDefinition(props)
    ? props
    : resolveDefinition(props.status, props.entity);

  const showIcon = props.showIcon ?? true;
  const className = props.className;

  const Icon = ICON_MAP[def.icon] ?? CircleIcon;
  const labelKey = def.labelKey as Parameters<typeof t>[0];
  const label = t.has(labelKey) ? t(labelKey) : def.label;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium',
        def.classes,
        className,
      )}
      data-tone={def.tone}
      data-status={isDefinition(props) ? def.labelKey : props.status}
    >
      {showIcon && <HugeiconsIcon icon={Icon} className="size-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

StatusBadge.displayName = 'StatusBadge';

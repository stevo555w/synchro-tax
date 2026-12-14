/**
 * @module tables/factory/types
 * @description Contrats de configuration pour l'usine à colonnes TanStack
 * Table. Chaque config décrit UNE colonne à produire :
 *
 *   - `EditableColumnConfig` — colonne éditable inline (input, select,
 *     switch…), avec un **renderer read-mode séparé** (`renderRead` /
 *     `format`) qui peut afficher un badge, une icône ou tout autre
 *     élément riche. Le mode édition n'hérite JAMAIS du style de la
 *     lecture : on bascule de `<Badge>CEMAC</Badge>` à `<input />`,
 *     sans mélange visuel.
 *   - `BadgeColumnConfig` — colonne lecture seule (badge statique).
 *   - `BadgeListColumnConfig` — colonne lecture seule (N badges).
 *   - `StatusColumnConfig` — colonne lecture seule (statut sémantique).
 *   - `AvatarColumnConfig` — colonne lecture seule (avatar seul).
 *   - `AvatarWithTextColumnConfig` — avatar + texte éditable optionnel
 *     + badge optionnel.
 *
 * ⚠️ **Séparation lecture/édition stricte** — les configs d'édition
 *    (`EditableColumnConfig`, `AvatarTextEditConfig`) exposent
 *    `renderRead` (ou `format`) pour la lecture ET `editType` pour
 *    l'édition. Le rendu est **exclusif** : en lecture, seule la
 *    représentation stylée s'affiche ; en édition, seul l'input.
 *    Aucun badge, aucune icône, aucune autre décoration n'est
 *    rendue pendant l'édition. Justification : un utilisateur qui
 *    tape dans un champ ne doit pas être distrait par un badge
 *    "CEMAC" collé à côté — il doit voir uniquement l'input, comme
 *    sur un formulaire classique.
 *
 * ⚠️ **Icônes optionnelles** — `BadgeColumnConfig.getIcon` et
 *    `BadgeListItem.icon` acceptent un `IconSvgElement` (Hugeicons)
 *    rendu **dans** le badge, avant le label, à taille `size-3`.
 *    Permet un signal visuel immédiat (drapeau pays, coche, alerte)
 *    sans surcharger le texte.
 */

import { z } from 'zod';
import type { IconSvgElement } from '@hugeicons/react';
import type React from 'react';

// ════════════════════════════════════════════════════════════════════════════
// TYPES D'ÉDITION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Contrôle d'édition disponible pour une cellule inline.
 *
 * ⚠️ **Détermine UNIQUEMENT le mode édition** — le mode lecture est
 *    piloté par `renderRead` (ou `format`) côté config de colonne.
 *    Aucun couplage entre les deux : un `editType: 'checkbox'` peut
 *    afficher un `<Badge>CEMAC</Badge>` en lecture et une case à
 *    cocher en édition.
 *
 * Les types `file` et `image` remettent respectivement un `File`
 * quelconque ou une image via la valeur `File` fournie au callback
 * de sauvegarde.
 */
export type EditType =
  | 'text'
  | 'number'
  | 'textarea'
  | 'select'
  | 'multi-select'
  | 'date'
  | 'datetime'
  | 'time'
  | 'switch'
  | 'checkbox'
  | 'radio'
  | 'slider'
  | 'color'
  | 'email'
  | 'phone'
  | 'url'
  | 'password'
  | 'file'
  | 'image';

/**
 * Option d'un sélecteur (`select`, `multi-select`, `radio`).
 */
export interface SelectOption {
  /** Libellé visible dans la liste ou le trigger. */
  label: string;
  /** Image optionnelle affichée avant le libellé, par exemple un logo pays. */
  imageUrl?: string | null;
  /** Classes du conteneur de l’image, par exemple `rounded-full` pour un pays. */
  imageClassName?: string;
  /** Ajustement de l’image dans son conteneur. */
  imageFit?: 'contain' | 'cover';
  /** Valeur persistée côté modèle (string ou number). */
  value: string | number;
  /** Option désactivée — non sélectionnable. */
  disabled?: boolean;
  /** Icône optionnelle rendue avant le label. */
  icon?: IconSvgElement;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIG — COLONNE ÉDITABLE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration d'une colonne éditable inline.
 *
 * @template TData — type des lignes du tableau.
 * @template TValue — type de la valeur de la colonne.
 *
 * **Séparation lecture/édition** :
 *
 *   ```
 *   READ MODE :  renderRead(value, row)  ─┐
 *                format(value, row)       ├─ priorité 1
 *                default text             ┘
 *
 *   EDIT MODE :  input (editType)         ← toujours, sans style additionnel
 *   ```
 *
 * ⚠️ **`renderRead` prioritaire sur `format`** — `format` est
 *    conservé pour la rétrocompatibilité (utilisé par les colonnes
 *    existantes). Toute nouvelle colonne qui a besoin d'un badge
 *    ou d'une icône en lecture doit utiliser `renderRead`.
 */
export interface EditableColumnConfig<TData, TValue = unknown> {
  /** Clé d'accès dans `TData` (ex. `'email'`, `'isCemac'`). */
  accessorKey: keyof TData & string;

  /** Titre affiché dans l'en-tête. */
  title: string;

  /** Icône optionnelle dans l'en-tête de colonne. */
  icon?: IconSvgElement;

  /**
   * Type d'édition (détermine le composant UI en mode édition).
   *
   * ⚠️ **N'affecte PAS le mode lecture** — un `editType: 'checkbox'`
   *    peut afficher un badge en lecture. Les deux aspects sont
   *    indépendants.
   */
  editType: EditType;

  /** Options pour `editType ∈ {select, multi-select, radio}`. */
  options?: SelectOption[];

  /** Schéma Zod exécuté avant la validation personnalisée. */
  schema?: z.ZodType<TValue>;

  /** Validation complémentaire — un message non-null bloque la sauvegarde. */
  validate?: (value: TValue, row: TData) => string | null | Promise<string | null>;

  /** Persiste la valeur éditée. L'édition se ferme si la promesse réussit. */
  onSave: (row: TData, value: TValue) => Promise<void>;

  /**
   * Renderer **du mode lecture** (legacy). Priorité inférieure à
   * `renderRead`.
   *
   * ⚠️ **Ne pas utiliser pour de nouvelles colonnes** — préférer
   *    `renderRead` qui a une sémantique explicite. `format` reste
   *    supporté pour compatibilité avec les appelants existants.
   */
  format?: (value: TValue, row: TData) => React.ReactNode;

  /**
   * Renderer **du mode lecture** (recommandé).
   *
   * ⚠️ **JAMAIS appliqué en mode édition** — en édition, seul
   *    l'input (`editType`) s'affiche. Utiliser `renderRead` pour :
   *      - badges (CEMAC, OHADA, statut sémantique) ;
   *      - icônes (drapeau, coche, alerte) ;
   *    - liens (site web ou référence étrangère cliquable) ;
   *      - tout élément riche qui ne doit pas apparaître pendant
   *        la saisie.
   *
   * @param value — valeur de la cellule.
   * @param row   — ligne complète (accès aux autres champs).
   * @returns ReactNode affiché en lecture (badge, icône, custom).
   *
   * @example Badge booléen
   *   ```tsx
   *   renderRead: (isCemac) => isCemac
   *     ? <Badge variant="default">CEMAC</Badge>
   *     : <Badge variant="outline">—</Badge>
   *   ```
   *
   * @example Icône + label
   *   ```tsx
   *   renderRead: (country) => (
   *     <span className="inline-flex items-center gap-1.5">
   *       <HugeiconsIcon icon={country.icon} className="size-3" />
   *       {country.name}
   *     </span>
   *   )
   *   ```
   */
  renderRead?: (value: TValue, row: TData) => React.ReactNode;

  /** Placeholder commun aux contrôles texte / select. */
  placeholder?: string;

  /** Désactive l'édition pour toutes les lignes. */
  readOnly?: boolean;

  /**
   * Désactive l'édition pour **certaines** lignes uniquement.
   * Utile pour les lignes terminales (état `closed`, compte anonymisé).
   */
  isReadOnly?: (row: TData) => boolean;

  /** Active le tri sur cette colonne (défaut `true`). */
  enableSorting?: boolean;

  /** Active le masquage de cette colonne (défaut `true`). */
  enableHiding?: boolean;

  /** Largeur fixe en pixels. */
  size?: number;

  /** Classes CSS additionnelles sur la cellule. */
  cellClassName?: string;

  /** Valeur minimale (`editType ∈ {number, slider}`). */
  min?: number;

  /** Valeur maximale (`editType ∈ {number, slider}`). */
  max?: number;

  /** Pas d'incrémentation (`editType ∈ {number, slider}`). */
  step?: number;

  /** Unité affichée (`editType ∈ {slider}`). */
  unit?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIG — COLONNE BADGE (lecture seule)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration d'une colonne lecture seule rendant UN badge par ligne.
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur de la colonne.
 */
export interface BadgeColumnConfig<TData, TValue = unknown> {
  /** Clé d'accès dans `TData`. */
  accessorKey: keyof TData & string;

  /** Titre affiché dans l'en-tête. */
  title: string;

  /** Icône optionnelle dans l'en-tête de colonne. */
  icon?: IconSvgElement;

  /** Détermine la variante du `<Badge>`. */
  getColor: (
    value: TValue,
  ) => 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | 'link';

  /** Détermine le label du `<Badge>`. */
  getLabel: (value: TValue) => string;

  /**
   * Icône optionnelle affichée **dans** le badge, avant le label.
   *
   * @example Drapeau pays
   *   ```tsx
   *   getIcon: (code) => flagsIconFor(code)
   *   ```
   */
  getIcon?: (value: TValue) => IconSvgElement | undefined;

  /** Active le tri (défaut `true`). */
  enableSorting?: boolean;

  /** Active le masquage (défaut `true`). */
  enableHiding?: boolean;

  /** Largeur fixe en pixels. */
  size?: number;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIG — COLONNE BADGES MULTIPLES (lecture seule)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Badge individuel dans une colonne multi-badges.
 */
export interface BadgeListItem {
  /** Texte affiché (traduit / formaté côté appelant). */
  label: string;

  /** Variante du `<Badge>`. */
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | 'link';

  /**
   * Icône optionnelle rendue avant le label, à taille `size-3`.
   *
   * @example Coche de vérification
   *   ```tsx
   *   { label: 'Vérifié', variant: 'secondary', icon: CheckmarkCircle02Icon }
   *   ```
   */
  icon?: IconSvgElement;

  /** Classes additionnelles, notamment le ton sémantique du badge. */
  className?: string;
}

/**
 * Configuration d'une colonne lecture seule rendant N badges par ligne.
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur de la colonne.
 */
export interface BadgeListColumnConfig<TData, TValue = unknown> {
  /** Clé d'accès dans `TData`. */
  accessorKey: keyof TData & string;

  /** Titre affiché dans l'en-tête. */
  title: string;

  /** Icône optionnelle dans l'en-tête de colonne. */
  icon?: IconSvgElement;

  /** Projette la valeur en liste de badges. */
  getBadges: (value: TValue, row: TData) => readonly BadgeListItem[];

  /** Active le tri (défaut `true`). */
  enableSorting?: boolean;

  /** Active le masquage (défaut `true`). */
  enableHiding?: boolean;

  /** Largeur fixe en pixels. */
  size?: number;

  /** Classes CSS additionnelles sur le conteneur des badges. */
  cellClassName?: string;
}

/**
 * Configuration d'une colonne **code / identifiant monospace**.
 *
 * Rend la valeur comme un **chip monospace** (`<code className="bg-muted
 * text-foreground rounded px-1.5 py-0.5 font-mono">`) — visuellement
 * distinct d'un `<Badge>` (sémantique) et d'un statut (StatusBadge).
 *
 * Cas d'usage typiques :
 *   - codes ISO (`XAF`, `EUR`, `CM`, `fr`) ;
 *   - identifiants techniques (`Europe/Paris`, `uuid`, `slug`) ;
 *   - clés courtes (`NIU`, `RCCM`, `VAT`).
 *
 * ⚠️ **Lecture seule par construction** — les codes/identifiants sont
 *    presque toujours immuables (clé primaire, FK cible). Pour un
 *    "code" éditable, utiliser `createEditableColumn` avec un
 *    `renderRead` chip custom.
 *
 * ⚠️ **`textSize`** — `'xs'` (défaut, chips inline dans une cellule),
 *    `'sm'` (chips en tête de ligne, ex. colonne `code` en premier),
 *    `'md'` (chips très visibles, ex. `code` d'une devise).
 *
 * ⚠️ **`getTooltip`** — utile pour les codes longs (UUID, fuseau
 *    IANA) : le chip affiche `Europe/Paris` mais le `title` peut
 *    contenir le code complet + un libellé explicatif. Le tooltip
 *    natif HTML (`title`) s'affiche au survol sans dépendance
 *    supplémentaire.
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur (par défaut `string`).
 */
export interface CodeColumnConfig<TData, TValue = string> {
  /** Clé d'accès dans `TData` (ex. `'code'`, `'timezone'`). */
  accessorKey: keyof TData & string;

  /** Titre affiché dans l'en-tête. */
  title: string;

  /** Icône optionnelle dans l'en-tête (pas dans le chip). */
  icon?: IconSvgElement;

  /**
   * Taille visuelle du chip.
   *
   *   - `'xs'` (défaut) — `text-xs px-1.5 py-0.5` — chips inline.
   *   - `'sm'` — `text-sm px-2 py-1` — chips de tête (colonne code
   *     d'un tableau de référentiel).
   *   - `'md'` — `text-base font-semibold px-2.5 py-1.5` — chips
   *     très visibles (KPI, devise principale).
   */
  textSize?: 'xs' | 'sm' | 'md';

  /** Affiche la valeur complète sur plusieurs lignes au lieu de la tronquer. */
  wrapText?: boolean;

  /**
   * Tooltip natif HTML (`title`) affiché au survol. Utile pour les
   * codes longs ou pour ajouter un contexte (ex. `XAF — Franc CFA
   * (BEAC)`).
   */
  getTooltip?: (value: TValue, row: TData) => string | undefined;

  /**
   * URL de la fiche de détail de la ressource liée. Si elle est définie,
   * le code est enveloppé par le lien partagé des cellules de référence.
   */
  getHref?: (value: TValue, row: TData) => string | undefined;

  /** Active le tri (défaut `true`). */
  enableSorting?: boolean;

  /** Active le masquage (défaut `true`). */
  enableHiding?: boolean;

  /** Largeur fixe en pixels. */
  size?: number;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIG — COLONNE AVATAR (lecture seule)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration d'une colonne avatar simple.
 */
export interface AvatarColumnConfig<TData> {
  /** Clé d'accès (URL d'avatar par défaut, si `getAvatarUrl` absent). */
  accessorKey: keyof TData & string;

  /** Titre affiché dans l'en-tête. */
  title: string;

  /** Icône spécifique à la ressource affichée dans l'en-tête. */
  icon?: IconSvgElement;

  /** Initiales affichées si l'image est absente ou échoue. */
  getInitials: (row: TData) => string;

  /** Résout l'URL de l'avatar (sinon utilise `row[accessorKey]`). */
  getAvatarUrl?: (row: TData) => string | undefined;

  /** Active le tri (défaut `false` — les avatars ne sont pas triables). */
  enableSorting?: boolean;

  /** Active le masquage (défaut `true`). */
  enableHiding?: boolean;

  /** Largeur fixe en pixels (défaut `40`). */
  size?: number;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIG — COLONNE AVATAR + TEXTE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Éditeur inline pour un libellé textuel dans une colonne avatar+texte.
 */
export interface AvatarTextEditConfig<TData> {
  /** Schéma Zod optionnel. */
  schema?: z.ZodType<string>;
  /** Validation complémentaire. */
  validate?: (value: string, row: TData) => string | null | Promise<string | null>;
  /** Persiste la valeur. */
  onSave: (row: TData, value: string) => Promise<void>;
  /** Désactive l'édition pour certaines lignes. */
  isReadOnly?: (row: TData) => boolean;
}

/**
 * Configuration d'une colonne avatar + texte primaire + texte secondaire
 * + badge optionnel.
 */
export interface AvatarWithTextColumnConfig<TData> {
  /** Clé d'accès (utilisée uniquement pour le tri / identification). */
  accessorKey: keyof TData | string;

  /** Titre affiché dans l'en-tête. */
  title: string;

  /** Icône optionnelle dans l'en-tête. */
  icon?: IconSvgElement;

  /** Résout l'URL de l'avatar. `undefined` → fallback initiales. */
  getAvatarUrl: (row: TData) => string | undefined;

  /** Résout les initiales de fallback. */
  getInitials: (row: TData) => string;

  /** Texte principal (nom, titre). */
  getPrimaryText: (row: TData) => string;

  /** URL de la fiche correspondant au texte principal lié. */
  getPrimaryHref?: (row: TData) => string | undefined;

  /** Éditeur inline optionnel du texte principal. */
  primaryTextEdit?: AvatarTextEditConfig<TData>;

  /** Texte secondaire optionnel (email, rôle). */
  getSecondaryText?: (row: TData) => string | undefined;

  /** Éditeur inline optionnel du texte secondaire. */
  secondaryTextEdit?: AvatarTextEditConfig<TData>;

  /** Contenu riche alternatif au texte secondaire (liens, badges, tooltip). */
  getSecondaryContent?: (row: TData) => React.ReactNode;

  /** Badge optionnel affiché après le texte principal. */
  getBadge?: (row: TData) => { label: string; colorClass?: string } | undefined;

  /** Taille de l'avatar (`sm` = 28px, `md` = 36px). Défaut `md`. */
  avatarSize?: 'sm' | 'md';

  /** Forme du logo; les portraits restent circulaires par défaut. */
  avatarShape?: 'circle' | 'square' | 'wide';

  /** Ajustement de l'image dans l'avatar; `cover` recadre pour le remplir. */
  avatarFit?: 'contain' | 'cover';

  /** Surface de fond facultative derrière les logos transparents. */
  avatarBackgroundClassName?: string;

  /** Affiche le texte principal sur plusieurs lignes au lieu de le tronquer. */
  wrapText?: boolean;

  /** Active le tri (défaut `true`). */
  enableSorting?: boolean;

  /** Active le masquage (défaut `true`). */
  enableHiding?: boolean;

  /** Largeur fixe en pixels. */
  size?: number;

  /** Classes CSS additionnelles sur la cellule. */
  cellClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIG — ACTIONS DE LIGNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Action disponible dans un menu contextuel de ligne.
 */
export interface ActionItem<TData> {
  /** Identifiant stable (clé React). */
  key: string;
  /** Libellé visible et accessible. */
  label: string;
  /** Icône Hugeicons. */
  icon: IconSvgElement;
  /** Classes CSS additionnelles. */
  className?: string;
  /** Condition d'affichage (évaluée à la construction). */
  condition: boolean;
  /** Callback exécuté sur la ligne cible. */
  callback?: (row: TData) => void;
  /** Variante visuelle. */
  variant?: 'default' | 'outline' | 'destructive' | 'ghost';
}

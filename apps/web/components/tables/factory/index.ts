/**
 * @module tables/factory
 * @description **Barrel export** du factory TanStack Table. Regroupe
 * l'API publique en un seul point d'import :
 *
 *   ```tsx
 *   import {
 *     createEditableColumn,
 *     createBadgeColumn,
 *     createAvatarWithTextColumn,
 *     UserReferenceCell,
 *     ReferenceLink,
 *     type EditableColumnConfig,
 *     type BadgeListItem,
 *   } from '@/components/tables/factory';
 *   ```
 *
 * ⚠️ **Exports nommés uniquement** — pas de `export *`. Chaque
 *    symbole est listé explicitement pour éviter les collisions
 *    accidentelles et forcer la documentation à la source.
 *
 * ⚠️ **Types vs valeurs** — les factories sont des valeurs (fonctions),
 *    les configs et helpers sont mixtes. `export type *` est utilisé
 *    uniquement pour les types (retirés à la compilation).
 *
 * `UserReferenceCell` résout un UUID utilisateur en avatar + nom et
 * gère aussi les états automatisé, chargement et indisponibilité.
 * `ReferenceLink` ouvre une fiche de détail liée avec un rendu et une
 * gestion du clic de ligne cohérents dans toutes les tables.
 */

'use client';

// ─── Factories (valeurs) ─────────────────────────────────────────────────
export {
  createEditableColumn,
  createBadgeColumn,
  createBadgeListColumn,
  createCodeColumn,
  createStatusColumn,
  createAvatarColumn,
  createAvatarWithTextColumn,
} from './column-factory';

// ─── Helpers (valeurs) ───────────────────────────────────────────────────
export { getTextInitials, getLocalePresentation, LocaleLabel } from './column-factory';

// ─── Composants ──────────────────────────────────────────────────────────
export { EditableCell } from './editable-cell';
export { UserReferenceCell } from './user-reference-cell';
export { ReferenceLink } from './reference-link';

// ─── Types (retirés au runtime) ──────────────────────────────────────────
export type {
  EditType,
  SelectOption,
  EditableColumnConfig,
  BadgeColumnConfig,
  BadgeListItem,
  BadgeListColumnConfig,
  CodeColumnConfig,
  AvatarColumnConfig,
  AvatarWithTextColumnConfig,
  AvatarTextEditConfig,
  ActionItem,
} from './types';

export type { EditableCellProps } from './editable-cell';
export type { UserReferenceCellProps } from './user-reference-cell';
export type { ReferenceLinkProps } from './reference-link';

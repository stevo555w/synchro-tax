/**
 * Rôle : **Hook React** — dérive les palettes claire et sombre du thème
 * organisationnel dans un style stable pour le SSR et l'hydratation.
 *
 * ⚠️ **Séparé de `lib/utils/organization-theme.ts`** — le fichier
 *    utilitaire reste **pur** (testable sans React, utilisable côté
 *    serveur). Le hook mémoïse son résultat pour les rendus React.
 *
 * ⚠️ **Pas de dépendance à `resolvedTheme`** — la classe `.dark`
 *    choisit la palette dans `globals.css`, avant l'hydratation et
 *    sans variation des styles inline selon le stockage navigateur.
 *
 * ⚠️ **`isCustom` exposé** — permet au caller d'éviter un
 *    `<div style={undefined}>` inutile quand le tenant n'a pas de
 *    thème custom (aucune prop à passer = pas de wrapper = DOM
 *    plus léger).
 *
 * Dépend de :
 *   - `react` (`useMemo`)
 *   - `@workspace/contracts` (`ThemeRequest`)
 *   - `@/lib/utils/organization-theme`
 *     (`deriveOrganizationThemeStyle`)
 */

'use client';

import { useMemo } from 'react';

import type { ThemeRequest } from '@workspace/contracts';

import {
  deriveOrganizationThemeStyle,
  type DerivedOrganizationTheme,
} from '@/lib/utils/organization-theme';

/**
 * Hook — dérive les deux variantes du thème organisationnel,
 * mémoïsées sur le thème de l'organisation.
 *
 * @param theme Le `ThemeRequest` de l'organisation (peut être
 *              `null`/`undefined` → pas d'override).
 * @returns     `{ style, isCustom }`, voir `deriveOrganizationThemeStyle`.
 *
 * @example
 *   ```tsx
 *   const { style, isCustom } = useOrganizationTheme(organization?.theme);
 *   return (
 *     <div style={isCustom ? style : undefined}>
 *       <YourContent />
 *     </div>
 *   );
 *   ```
 */
export function useOrganizationTheme(
  theme: ThemeRequest | null | undefined,
): DerivedOrganizationTheme {
  return useMemo(() => deriveOrganizationThemeStyle(theme), [theme]);
}

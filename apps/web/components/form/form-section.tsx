/**
 * Rôle : Section groupée de formulaire — titre + description optionnelle
 * + slot actions (ex. lien « Modifier ») + contenu. Sépare visuellement
 * des groupes de champs dans un long form (ex. « Identifiants »,
 * « Consentements », « Sécurité »).
 *
 * ⚠️ **`<fieldset>` + `<legend>`** — sémantique HTML correcte pour
 *    l'accessibilité (lecteurs d'écran annoncent le titre du groupe
 *    avant chaque champ). Ne PAS utiliser des `<div>` nus.
 *
 * La séparation titre/champs et inter-sections est gérée ici afin que les
 * descriptions ne soient pas collées au premier `FormField`.
 *
 * ⚠️ **`divided` (défaut `true`)** — ajoute une bordure top entre
 *    sections quand plusieurs `FormSection` sont empilées. Passer
 *    `divided={false}` pour la première section.
 *
 * Dépend de :
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/register-form.tsx` (Identifiants / Consentements)
 *   - Tout form long avec plusieurs sections
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

import type { ReactNode } from 'react';

import { cn } from '@workspace/ui/lib/utils';
import { FieldSet, FieldLegend } from '@workspace/ui/components/field';

export interface FormSectionProps {
  /** Titre de la section (rendu en `<legend>`). */
  title: string;
  /** Description optionnelle sous le titre. */
  description?: string;
  /** Slot actions à droite du titre (ex. lien « Modifier »). */
  actions?: ReactNode;
  /** Contenu de la section (champs). */
  children: ReactNode;
  /** `true` = bordure top entre sections (défaut `true`). */
  divided?: boolean;
  /** Classe CSS additionnelle. */
  className?: string;
}

/**
 * Section groupée de formulaire avec titre et description.
 *
 * @example Section simple
 *   ```tsx
 *   <FormSection
 *     title="Identifiants"
 *     description="Votre email et votre mot de passe."
 *   >
 *     <FormField id="email" label="Email">…</FormField>
 *     <FormField id="password" label="Mot de passe">…</FormField>
 *   </FormSection>
 *   ```
 *
 * @example Section avec actions
 *   ```tsx
 *   <FormSection
 *     title="Sécurité"
 *     actions={<Link href="/me/security">Gérer</Link>}
 *   >
 *     <FormField id="mfa" label="MFA">…</FormField>
 *   </FormSection>
 *   ```
 */
export function FormSection({
  title,
  description,
  actions,
  children,
  divided = true,
  className,
}: FormSectionProps) {
  return (
    <FieldSet
      className={cn(
        'min-w-0 space-y-6 rounded-sm border p-4 md:p-5',
        divided && 'border-border border-t pt-6',
        className,
      )}
    >
      <FieldLegend className="contents tracking-wider">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold tracking-tight">{title}</h3>
            {description && <p className="text-muted-foreground text-sm">{description}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      </FieldLegend>

      <div className="space-y-4!">{children}</div>
    </FieldSet>
  );
}

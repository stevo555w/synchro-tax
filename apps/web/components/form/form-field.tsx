/**
 * Rôle : Wrapper de champ de formulaire — encapsule le pattern `Field`
 * shadcn (`FieldLabel` + input + `FieldDescription` + `FieldError`)
 * dans une API stable, avec **slot `action`** pour placer un lien /
 * bouton à côté du label (ex. « Mot de passe oublié ? » sur le champ
 * password).
 *
 * ⚠️ **Pattern shadcn `field`** — `<Field>` / `<FieldLabel>` /
 *    `<FieldDescription>` / `<FieldError>`. Ce wrapper ajoute :
 *      - un `id` obligatoire (a11y : `htmlFor` + `aria-describedby`
 *        + `aria-invalid`) ;
 *      - un indicateur `required` (astérisque) ;
 *      - **un slot `help`** — ReactNode près du label (par exemple une
 *        aide contextuelle ouvrant un Dialog ou un Drawer) ;
 *      - **un slot `action`** — ReactNode rendu à droite du label sur
 *        la même ligne (`flex justify-between`). Lien forgot-password,
 *        bouton « Générer », badge « Recommandé »… ;
 *      - priorité erreur > description (jamais les deux en même temps) ;
 *      - `data-invalid` propagé pour le styling conditionnel ;
 *      - les variantes `default` (rendu historique) et `underline` ;
 *      - la disposition `inline`, qui aligne label et contrôle sur
 *        deux colonnes à partir du breakpoint medium.
 *
 * ⚠️ **`action` — aligné baseline** — le wrapper du label utilise
 *    `items-baseline` (pas `items-center`), donc un lien texte de taille
 *    `text-sm` s'aligne visuellement sur la ligne de base du label
 *    `text-base`. Un `<Button>` de taille icône serait désaligné — préférer
 *    un lien texte pour `action`.
 *
 * ⚠️ **SSR-safe** — pas de `'use client'` (pas de state, pas de hooks).
 *    Utilisable en Server Component si `children` est static.
 *
 * Dépend de :
 *   - `@workspace/ui/components/field` (`Field`, `FieldLabel`,
 *     `FieldDescription`, `FieldError`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/login-form.tsx`
 *   - `components/auth/register-form.tsx`
 *   - `components/auth/password-reset-form.tsx`
 *   - `components/auth/mfa-challenge-form.tsx`
 *   - `components/auth/verify-form.tsx`
 *   - Tout form de la feature auth
 */

import type { ReactNode } from 'react';

import { Field, FieldDescription, FieldError, FieldLabel } from '@workspace/ui/components/field';
import { cn } from '@workspace/ui/lib/utils';

export interface FormFieldProps {
  /** ID unique — utilisé par `<label htmlFor>` + `aria-describedby`. */
  id: string;
  /** Libellé du champ, placé au-dessus ou à gauche selon `layout`. */
  label?: string;
  /** Description inline affichée sous l'input (remplacée par `error` si fourni). */
  description?: ReactNode;
  /** Message d'erreur — remplace `description` et active `data-invalid`. */
  error?: string;
  /** Si `true`, affiche un astérisque rouge à côté du label. */
  required?: boolean;
  /**
   * Slot action à droite du label — typiquement un lien texte
   * (`<button className="text-primary text-sm hover:underline">`).
   * Rendu dans un `flex justify-between` avec le label.
   */
  action?: ReactNode;
  /** Slot d'aide contextuelle affiché près du label. */
  help?: ReactNode;
  /** L'input à rendre (Input, PasswordInput, SelectField, etc.). */
  children: ReactNode;
  /** Classe CSS additionnelle sur le wrapper `Field`. */
  className?: string;
  /** Style des contrôles — `default` conserve le rendu historique. */
  variant?: 'default' | 'underline';
  /** Disposition du libellé et du contrôle — `inline` passe en deux colonnes sur desktop. */
  layout?: 'stacked' | 'inline';
  /** Classe additionnelle appliquée au libellé. */
  labelClassName?: string;
}

/**
 * Wrapper de champ de formulaire réutilisable avec slots `help` et
 * `action`, description inline et variante visuelle.
 *
 * @example Champ simple
 *   ```tsx
 *   <FormField id="email" label="Email" required>
 *     <EmailInput id="email" value={email} onChange={setEmail} />
 *   </FormField>
 *   ```
 *
 * @example Champ password avec lien forgot à côté du label
 *   ```tsx
 *   <FormField
 *     id="password"
 *     label="Mot de passe"
 *     required
 *     action={
 *       <button
 *         type="button"
 *         onClick={onForgotPassword}
 *         className="text-primary text-sm font-medium hover:underline underline-offset-4"
 *       >
 *         Mot de passe oublié ?
 *       </button>
 *     }
 *   >
 *     <PasswordInput id="password" value={password} onChange={setPassword} />
 *   </FormField>
 *   ```
 *
 * @example Description riche et champ souligné
 *   ```tsx
 *   <FormField
 *     id="website"
 *     label="Site web"
 *     description={<>Incluez le préfixe <code>https://</code>.</>}
 *     help={
 *       <FormHelpDialog title="URL du site" triggerLabel="À propos de l'URL">
 *         Adresse publique de votre site.
 *       </FormHelpDialog>
 *     }
 *     variant="underline"
 *   >
 *     <Input id="website" />
 *   </FormField>
 *   ```
 *
 * @example Champ compact avec libellé à gauche
 *   ```tsx
 *   <FormField id="country" label="Pays" layout="inline" variant="underline">
 *     <CountrySelect />
 *   </FormField>
 *   ```
 */
export function FormField({
  id,
  label,
  description,
  error,
  required = false,
  action,
  help,
  children,
  className,
  variant = 'default',
  layout = 'stacked',
  labelClassName,
}: FormFieldProps) {
  const hasDescription =
    description !== undefined &&
    description !== null &&
    description !== false &&
    description !== '';
  const describedBy = error ? `${id}-error` : hasDescription ? `${id}-description` : undefined;

  const labelRow = (label || help) && (
    <div className="flex items-center justify-between gap-2">
      {help ? (
        <div className="flex min-w-0 items-center gap-1">
          {label && (
            <FieldLabel htmlFor={id} className={cn('text-base font-medium', labelClassName)}>
              {label}
              {required && (
                <span className="text-destructive ml-0.5" aria-hidden="true">
                  *
                </span>
              )}
            </FieldLabel>
          )}
          {help}
        </div>
      ) : (
        <FieldLabel htmlFor={id} className={cn('text-base font-medium', labelClassName)}>
          {label}
          {required && (
            <span className="text-destructive ml-0.5" aria-hidden="true">
              *
            </span>
          )}
        </FieldLabel>
      )}
      {action && <div className="text-muted-foreground shrink-0 text-sm">{action}</div>}
    </div>
  );

  const control = (
    <div className="min-w-0 space-y-2">
      <div data-slot="field-control" aria-describedby={describedBy}>
        {children}
      </div>
      {hasDescription && !error && (
        <FieldDescription id={`${id}-description`}>{description}</FieldDescription>
      )}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );

  return (
    <Field
      className={cn(
        'gap-2',
        layout === 'inline' &&
          'md:grid md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:items-start md:gap-x-6',
        className,
      )}
      data-invalid={error ? true : undefined}
      data-variant={variant === 'default' ? undefined : variant}
    >
      {layout === 'inline' ? (
        <>
          <div className="flex min-h-12 items-center">{labelRow}</div>
          {control}
        </>
      ) : (
        <>
          {labelRow}
          {control}
        </>
      )}
    </Field>
  );
}

/** Reuses the responsive label/control layout from organization setup. */
export function ResourceFormField(props: FormFieldProps) {
  return <FormField {...props} layout={props.layout ?? 'inline'} />;
}

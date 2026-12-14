/**
 * Rôle : Input email avec icône `Mail01Icon` à gauche, aligné sur
 * l'esthétique des forms auth. Wrapper léger autour de
 * `InputGroup` shadcn — pas de state, pas de validation interne.
 *
 * ⚠️ **Validation côté backend uniquement** — aucune validation
 *    `input[type=email]` JS custom. Le navigateur fournit le hint
 *    natif (`required` + `type="email"`), le backend rejette avec
 *    422 `validation-failed` si besoin. Ne PAS dupliquer la regex
 *    côté frontend (drift silencieux).
 *
 * ⚠️ **`autoComplete="email"`** — le browser propose l'email du
 *    profil. Sur mobile, clavier email (`.com` visible).
 *
 * ⚠️ **`aria-invalid` + `error`** — quand une erreur backend est
 *    fournie (ex. `auth.email_taken`), l'input porte
 *    `aria-invalid` et la description pointe vers le message. Le
 *    champ visuel reste neutre (bordure par défaut) tant que
 *    l'erreur n'est pas explicitement `true` — c'est le rôle de
 *    `FormField` de rendre la bordure destructive.
 *
 * Dépend de :
 *   - `@workspace/ui/components/input-group` (`InputGroup`,
 *     `InputGroupInput`, `InputGroupAddon`)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons` (`Mail01Icon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/login-form.tsx`
 *   - `components/auth/register-form.tsx`
 *   - `components/auth/password-reset-form.tsx`
 *   - `components/auth/verify-form.tsx`
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { Mail01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { InputGroup, InputGroupAddon, InputGroupInput } from '@workspace/ui/components/input-group';
import { cn } from '@workspace/ui/lib/utils';

export interface EmailInputProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
}

/**
 * Input email avec icône mail à gauche.
 *
 * @example Champ email simple
 *   ```tsx
 *   <EmailInput
 *     id="email"
 *     value={email}
 *     onChange={setEmail}
 *     placeholder="vous@exemple.cm"
 *     autoComplete="email"
 *   />
 *   ```
 *
 * @example Email avec erreur backend
 *   ```tsx
 *   <EmailInput
 *     id="email"
 *     value={email}
 *     onChange={setEmail}
 *     error={fieldErrors.email}
 *   />
 *   ```
 */
export function EmailInput({
  id,
  name,
  value,
  onChange,
  placeholder = 'vous@exemple.cm',
  autoComplete = 'email',
  disabled = false,
  required = false,
  error,
  className,
}: EmailInputProps) {
  return (
    <InputGroup
      className={cn(
        'border-input bg-background shadow-xs h-12 rounded-md px-1 transition-shadow',
        'has-[[data-slot=input-group-control]:focus-visible]:border-ring',
        'has-[[data-slot=input-group-control]:focus-visible]:ring-2',
        'has-[[data-slot=input-group-control]:focus-visible]:ring-ring/20',
        'focus-within:shadow-md',
        error && 'border-destructive',
        className,
      )}
    >
      <InputGroupAddon align="inline-start" className="pl-3">
        <HugeiconsIcon
          icon={Mail01Icon}
          className="text-muted-foreground size-4"
          aria-hidden="true"
        />
      </InputGroupAddon>
      <InputGroupInput
        id={id}
        name={name}
        type="email"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        required={required}
        aria-invalid={!!error}
        className="h-12 text-sm"
      />
    </InputGroup>
  );
}

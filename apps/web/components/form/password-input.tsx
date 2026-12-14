/**
 * Rôle : Input password avec **force meter**, **toggle show/hide** et
 * **checklist de validation** optionnelle. Cœur de l'UX des forms
 * d'inscription, changement de mot de passe et reset.
 *
 * **3 modes d'affichage** (combinables) :
 *
 *   1. **`showToggle` (défaut `true`)** — bouton œil à droite de l'input
 *      pour basculer `type="password"` ↔ `type="text"`. Icône
 *      `ViewIcon` / `ViewOffIcon` (hugeicons).
 *
 *   2. **`showStrength` (défaut `false`)** — barre de progression
 *      colorée sous l'input (rouge → ambre → vert) + niveau traduit.
 *      Score calculé sur 5 règles.
 *
 *   3. **`showChecklist` (défaut `false`)** — liste des 5 règles avec
 *      ✓/✗ et texte traduit.
 *      Utile en mode SET d'un mot de passe (register, reset) ; à
 *      masquer en mode login (le user connaît déjà son mot de passe).
 *
 * ⚠️ **Score de force = 5 règles indépendantes** — longueur ≥ 8,
 *    majuscule, minuscule, chiffre, caractère spécial. Score 0-5 →
 *    pourcentage 0-100 %. Ce calcul est STRICTEMENT le même que celui
 *    du backend (`PasswordService.validate`) → pas de divergence
 *    possible entre ce que l'UI affiche et ce que le backend accepte.
 *
 * ⚠️ **`aria-invalid` + `aria-describedby`** — l'input porte
 *    `aria-invalid={!!error}` et `aria-describedby` pointe vers le
 *    feedback (strength + checklist + erreur). Les lecteurs d'écran
 *    annoncent tout en une fois.
 *
 * ⚠️ **Pas de state contrôlé interne** — le composant est CONTRÔLÉ
 *    (`value` + `onChange` du parent). Aucune duplication d'état.
 *    Le toggle `visible` est le SEUL state local.
 *
 * ⚠️ **`autoComplete`** — passer `current-password` (login) ou
 *    `new-password` (register/reset). Le browser propose la bonne
 *    option (remplissage auto vs génération de mot de passe fort).
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`, `common.passwordInput`)
 *   - `@workspace/ui/components/input-group` (`InputGroup`,
 *     `InputGroupInput`, `InputGroupAddon`, `InputGroupButton`)
 *   - `@workspace/ui/components/progress` (`Progress`)
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`ViewIcon`, `ViewOffIcon`, `CheckmarkCircle02Icon`,
 *     `CancelCircleIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/login-form.tsx` (password du login)
 *   - `components/auth/register-form.tsx` (password + force + checklist)
 *   - `components/auth/reset-password-form.tsx` (newPassword + force)
 *   - `components/auth/change-password-form.tsx` (currentPassword + newPassword)
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { useId, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  LockKeyIcon,
  ViewIcon,
  ViewOffIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@workspace/ui/components/input-group';
import { Progress } from '@workspace/ui/components/progress';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

export interface PasswordRule {
  /** Clé i18n de la règle affichée dans la checklist. */
  key: PasswordRuleKey;
  /** Prédicat — `true` si la règle est respectée par la valeur courante. */
  test: (password: string) => boolean;
}

export type PasswordRuleKey =
  'minimumLength' | 'uppercase' | 'lowercase' | 'number' | 'specialCharacter';

export const PASSWORD_RULES: PasswordRule[] = [
  {
    key: 'minimumLength',
    test: (p) => p.length >= 8,
  },
  {
    key: 'uppercase',
    test: (p) => /[A-Z]/.test(p),
  },
  {
    key: 'lowercase',
    test: (p) => /[a-z]/.test(p),
  },
  {
    key: 'number',
    test: (p) => /\d/.test(p),
  },
  {
    key: 'specialCharacter',
    test: (p) => /[^A-Za-z0-9]/.test(p),
  },
];

export type PasswordStrength = 'weak' | 'medium' | 'strong' | 'empty';

export interface PasswordInputProps {
  /** ID unique du champ. */
  id?: string;
  /** Valeur courante (contrôlée). */
  value: string;
  /** Callback de changement. */
  onChange: (value: string) => void;
  /** Nom du champ (pour les forms natifs). */
  name?: string;
  /** Placeholder. */
  placeholder?: string;
  /** `autoComplete` — `'current-password'` ou `'new-password'`. */
  autoComplete?: string;
  /** `true` pendant la mutation — désactive l'input et le toggle. */
  disabled?: boolean;
  /** Champ requis pour les formulaires HTML et les lecteurs d'écran. */
  required?: boolean;
  /** Message d'erreur (issu de `FormField.error`). */
  error?: string;
  /** `true` = affiche la barre de force sous l'input. */
  showStrength?: boolean;
  /** `true` = affiche la checklist des 5 règles. */
  showChecklist?: boolean;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Calcule la force d'un mot de passe — 5 règles, score 0-5.
 */
function calculateStrength(password: string): {
  score: number;
  total: number;
  level: PasswordStrength;
  checks: Array<{ key: PasswordRuleKey; valid: boolean }>;
} {
  const checks = PASSWORD_RULES.map((rule) => ({
    key: rule.key,
    valid: rule.test(password),
  }));
  const score = checks.filter((c) => c.valid).length;
  const total = checks.length;

  if (!password) return { score: 0, total, level: 'empty', checks };
  if (score <= 2) return { score, total, level: 'weak', checks };
  if (score <= 4) return { score, total, level: 'medium', checks };
  return { score, total, level: 'strong', checks };
}

/**
 * Classes de couleur par niveau de force.
 */
const STRENGTH_META: Record<
  Exclude<PasswordStrength, 'empty'>,
  { barClass: string; textClass: string }
> = {
  weak: {
    barClass: 'bg-red-500',
    textClass: 'text-red-600',
  },
  medium: {
    barClass: 'bg-amber-500',
    textClass: 'text-amber-600',
  },
  strong: {
    barClass: 'bg-emerald-500',
    textClass: 'text-emerald-600',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Input password avec toggle show/hide + force meter + checklist.
 *
 * @example Login — password simple (toggle seulement)
 *   ```tsx
 *   <PasswordInput
 *     id="password"
 *     value={password}
 *     onChange={setPassword}
 *     autoComplete="current-password"
 *     error={fieldErrors.password}
 *   />
 *   ```
 *
 * @example Register — password + force + checklist
 *   ```tsx
 *   <PasswordInput
 *     id="password"
 *     value={password}
 *     onChange={setPassword}
 *     autoComplete="new-password"
 *     showStrength
 *     showChecklist
 *     error={fieldErrors.password}
 *   />
 *   ```
 *
 * @example Reset password — avec force seulement
 *   ```tsx
 *   <PasswordInput
 *     id="newPassword"
 *     value={newPassword}
 *     onChange={setNewPassword}
 *     autoComplete="new-password"
 *     showStrength
 *   />
 *   ```
 */
export function PasswordInput({
  id,
  value,
  onChange,
  name,
  placeholder = '••••••••',
  autoComplete = 'current-password',
  disabled = false,
  required = false,
  error,
  showStrength = false,
  showChecklist = false,
  className,
}: PasswordInputProps) {
  const t = useTranslations('common.passwordInput');
  const reactId = useId();
  const inputId = id ?? `password-${reactId}`;
  const [visible, setVisible] = useState(false);

  const strength = useMemo(() => calculateStrength(value), [value]);
  const meta = strength.level !== 'empty' ? STRENGTH_META[strength.level] : null;
  const percent = strength.total > 0 ? (strength.score / strength.total) * 100 : 0;

  const feedbackId = `${inputId}-feedback`;

  return (
    <div className={cn('space-y-2', className)}>
      <InputGroup
        className={cn(
          'border-input bg-background shadow-xs h-12 rounded-md px-1 transition-shadow',
          'has-[[data-slot=input-group-control]:focus-visible]:border-ring',
          'has-[[data-slot=input-group-control]:focus-visible]:ring-2',
          'has-[[data-slot=input-group-control]:focus-visible]:ring-ring/20',
          'focus-within:shadow-md',
          error && 'border-destructive',
        )}
      >
        <InputGroupAddon align="inline-start" className="pl-3">
          <HugeiconsIcon
            icon={LockKeyIcon}
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
        </InputGroupAddon>
        <InputGroupInput
          id={inputId}
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          required={required}
          aria-invalid={!!error}
          aria-describedby={showStrength || showChecklist || error ? feedbackId : undefined}
          className="h-12 text-sm"
        />
        <InputGroupAddon align="inline-end" className="pr-1">
          <InputGroupButton
            type="button"
            size="icon-sm"
            onClick={() => setVisible((v) => !v)}
            disabled={disabled}
            aria-label={visible ? t('hidePassword') : t('showPassword')}
            aria-pressed={visible}
            className="rounded-full"
          >
            <HugeiconsIcon
              icon={visible ? ViewOffIcon : ViewIcon}
              className="size-4"
              aria-hidden="true"
            />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>

      {(showStrength || showChecklist || error) && (
        <div id={feedbackId} className="space-y-2">
          {showStrength && strength.level !== 'empty' && meta && (
            <div className="space-y-1.5">
              <Progress
                value={percent}
                className={cn(
                  'bg-muted h-1.5',
                  '[&>div]:transition-all [&>div]:duration-300',
                  '[&>div]:' + meta.barClass,
                )}
              />
              <p className={cn('text-xs font-medium', meta.textClass)}>
                {t('strengthLabel', {
                  level: t(`strengthLevels.${strength.level}`),
                })}
              </p>
            </div>
          )}

          {showChecklist && (
            <ul className="space-y-1">
              {strength.checks.map((check) => (
                <li
                  key={check.key}
                  className={cn(
                    'flex items-center gap-1.5 text-xs',
                    check.valid ? 'text-emerald-600' : 'text-muted-foreground',
                  )}
                >
                  <HugeiconsIcon
                    icon={check.valid ? CheckmarkCircle02Icon : CancelCircleIcon}
                    className="size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{t(`rules.${check.key}`)}</span>
                </li>
              ))}
            </ul>
          )}

          {error && (
            <p className="text-destructive text-xs" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

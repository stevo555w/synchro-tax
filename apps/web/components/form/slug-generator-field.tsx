/**
 * Rôle : Champ contrôlé de génération et de modification d’identifiant URL (slug).
 * La valeur est proposée par l’utilitaire partagé `toSlug` à partir
 * d’un libellé source; l’utilisateur peut aussi la modifier et relancer
 * explicitement la génération.
 *
 * **Usage organisation** — le flow fournit le nom commercial, ou à
 * défaut le nom légal. La valeur résultante sert d’identifiant court
 * dans l’URL publique de l’organisation; elle ne remplace ni son nom
 * officiel ni son identifiant interne.
 *
 * **Format** — `toSlug` retire les accents, met le texte en minuscules,
 * remplace les séquences non alphanumériques par un tiret et tronque à
 * la longueur maximale partagée. Le backend reste responsable de
 * garantir l’unicité; ce composant ne prétend pas réserver le slug.
 *
 * **Contrôle parent** — `value` reste contrôlée par le flow. La saisie
 * est normalisée en temps réel en caractères URL sûrs; le blur applique
 * `toSlug`. La régénération repart du nom de l'organisation et ajoute
 * un suffixe numérique; les clics suivants l'incrémentent lorsque le
 * slug courant correspond déjà à ce nom.
 *
 * **Unicité** — le suffixe permet d'essayer rapidement une variante,
 * mais ne réserve pas le slug. Seul le serveur peut confirmer son
 * unicité globale lors de la création.
 *
 * **Accessibilité** — l’input conserve un identifiant et un label
 * accessible; le bouton est de type `button`, désactivable pendant une
 * soumission et possède un libellé d’action descriptif.
 *
 * Dépend de :
 *   - `@/lib/utils/slug` (`toSlug`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/input` (`Input`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/organizations/flows/create-organization-flow.tsx`
 *     pour générer l’adresse courte du profil public.
 *
 * Migrations d’origine : aucune (composant de présentation contrôlé).
 */

'use client';

import { RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { cn } from '@workspace/ui/lib/utils';

import { SLUG_MAX_LENGTH, toSlug } from '@/lib/utils/slug';

function normalizeOrganizationSlug(value: string): string {
  const slug = toSlug(value);
  if (!slug || slug.length >= 3) return slug;
  return slug.length === 1 ? `${slug}-2` : `${slug}2`;
}

/**
 * Propriétés du générateur de slug contrôlé.
 */
export interface SlugGeneratorFieldProps {
  /** Identifiant HTML du champ, unique dans le formulaire. */
  id: string;
  /** Texte lisible dont la valeur URL-safe doit être générée. */
  source: string;
  /** Slug courant détenu par le formulaire parent. */
  value: string;
  /** Reçoit le slug normalisé lors d’une demande de génération. */
  onRegenerate: (slug: string) => void;
  /** Met à jour la valeur contrôlée lors de la saisie ou de la normalisation. */
  onChange: (slug: string) => void;
  /** Label accessible du champ, utilisé aussi comme placeholder. */
  inputLabel: string;
  /** Libellé visible et accessible du bouton de génération. */
  regenerateLabel: string;
  /** Désactive le champ et le bouton pendant une soumission. */
  disabled?: boolean;
  /** Classes additionnelles appliquées à la rangée de contrôles. */
  className?: string;
}

/**
 * Champ éditable présentant le slug et son action de régénération.
 *
 * @example Générer l’adresse courte d’une organisation
 *   ```tsx
 *   <SlugGeneratorField
 *     id="organization-slug"
 *     source={tradeName || legalName}
 *     value={slug}
 *     onRegenerate={setSlug}
 *     onChange={setSlug}
 *     inputLabel="Adresse courte du profil"
 *     regenerateLabel="Régénérer l’adresse"
 *   />
 *   ```
 *
 * @param props Identité, source, valeur contrôlée, callbacks et libellés accessibles.
 * @returns Une saisie éditable et un bouton accessible de régénération.
 */
export function SlugGeneratorField({
  id,
  source,
  value,
  onRegenerate,
  onChange,
  inputLabel,
  regenerateLabel,
  disabled = false,
  className,
}: SlugGeneratorFieldProps) {
  const normalizeDraft = (draft: string) =>
    draft
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-+/, '')
      .slice(0, SLUG_MAX_LENGTH);

  const regenerateSlug = () => {
    const base = toSlug(source);
    if (!base) {
      onRegenerate('');
      return;
    }

    const currentSlug = toSlug(value);
    const existingSuffix = currentSlug.match(/^(.*)-(\d+)$/);
    const sameSource = existingSuffix !== null && existingSuffix[1] === base;
    const parsedSuffix = sameSource ? Number(existingSuffix[2]) : 1;
    const nextSuffix = Number.isSafeInteger(parsedSuffix) ? Math.max(parsedSuffix + 1, 2) : 2;
    const suffix = `-${nextSuffix}`;
    onRegenerate(`${base.slice(0, SLUG_MAX_LENGTH - suffix.length).replace(/-+$/g, '')}${suffix}`);
  };

  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      <Input
        id={id}
        value={value}
        required
        onChange={(event) => onChange(normalizeDraft(event.currentTarget.value))}
        onBlur={() => {
          const normalized = normalizeOrganizationSlug(value);
          if (normalized !== value) onChange(normalized);
        }}
        aria-label={inputLabel}
        placeholder={inputLabel}
        autoComplete="off"
        spellCheck={false}
        className="h-12 min-w-0 flex-1 font-mono"
        disabled={disabled}
        maxLength={SLUG_MAX_LENGTH}
      />
      <Button
        type="button"
        variant="outline"
        onClick={regenerateSlug}
        disabled={disabled || !source.trim()}
        aria-label={regenerateLabel}
        title={regenerateLabel}
        className="h-12 w-12 shrink-0"
      >
        <HugeiconsIcon icon={RefreshIcon} className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

SlugGeneratorField.displayName = 'SlugGeneratorField';

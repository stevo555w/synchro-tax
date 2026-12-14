/**
 * Rôle : Saisie téléphone au format E.164 avec **sélecteur de pays
 * (Popover + recherche + images de pays)** alimenté par les pays
 * activés du référentiel backend (`GET /v1/reference/countries/enabled`).
 * L'indicatif sélectionné est préfixé au numéro local.
 *
 * ⚠️ **Source des pays** — `useEnabledCountries()` charge les pays
 *    activés enregistrés en base via l’API GUC. Les images, noms et
 *    indicatifs viennent du DTO backend. La recherche reste locale au Popover.
 *    Si `allowedCountryCode` est fourni, seul ce pays est proposé. Cela
 *    permet aux formulaires d’organisation de synchroniser l’indicatif
 *    avec le pays de l’organisation sans modifier les autres usages; si
 *    le pays change après la saisie, le numéro local est conservé et
 *    son indicatif est remplacé.
 *
 * ⚠️ **Chargement / erreur** — pendant le chargement, le sélecteur est
 *    indisponible. En cas d’échec, l’erreur est affichée dans le menu
 *    avec une action de nouvelle tentative; aucune liste ou donnée de
 *    secours externe n’est substituée à la réponse backend.
 *
 * ⚠️ **Format E.164** — `onChange` retourne la valeur COMPLÈTE
 *    (`+237655000000`). Le caller la stocke directement dans
 *    `phoneE164` du body. Le préfixe pays est TOUJOURS inclus.
 *
 * ⚠️ **Layout à 3 zones** :
 *      `[image +237 ▾]  [numéro local]  [📱]`
 *    - **Début** — sélecteur pays (image + indicatif + chevron).
 *      Ouvre le Popover de recherche.
 *    - **Milieu** — input tel (`inputMode="numeric"`).
 *    - **Fin** — icône téléphone **décorative** (repère visuel
 *      d'accessibilité, pas interactive). `aria-hidden` — le label
 *      du form associé via `<FormField>` suffit.
 *
 * ⚠️ **`defaultCountry` (défaut `CM`)** — détermine l'indicatif
 *    initial (`+237`). Si `value` est vide, le trigger affiche le
 *    image + indicatif du pays actif (qui est `defaultCountry` au
 *    premier render, puis le dernier pays choisi par l'utilisateur).
 *
 * ⚠️ **Sélection pays sans chiffre — ÉTAT INTERNE** — quand
 *    l'utilisateur choisit un pays AVANT d'avoir tapé de chiffres,
 *    `onChange('')` ne suffit pas : le parent garde `value=''` et
 *    `activeCountry` retomberait sur `defaultCountry`. On maintient
 *    donc `selectedIso2` en **state local** comme source de vérité
 *    pour le pays actif quand `value` est vide. Une fois que
 *    l'utilisateur tape, `handleLocalChange` utilise
 *    `activeCountry.dialCode` (= `selectedIso2`) pour préfixer.
 *
 * ⚠️ **Sync `selectedIso2` ← `value`** — un `useEffect` synchronise
 *    `selectedIso2` quand `value` est mis à jour EXTERNELLEMENT
 *    (pré-remplissage depuis l'API, autofill). Évite que le drapeau
 *    reste bloqué sur le dernier pays manuellement choisi.
 *
 * ⚠️ **Pas de state interne sur `value`** — composant contrôlé. Le
 *    caller gère `phoneE164`. Seuls `selectedIso2` (drapeau) et
 *    `open` (popover) sont internes.
 *
 * Dépend de :
 *   - `@workspace/ui/components/input-group` (`InputGroup`,
 *     `InputGroupInput`, `InputGroupAddon`, `InputGroupButton`)
 *   - `@workspace/ui/components/popover` + `command` + `scroll-area`
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons`
 *     (`ChevronDownIcon`, `SmartPhone01Icon`)
 *   - `features/reference/hooks` (`useEnabledCountries`)
 *   - `components/tables/factory/country-display.tsx` (`CountryLogo`)
 *
 * Utilisé par :
 *   - `components/auth/login-form.tsx` (login par téléphone)
 *   - `components/auth/register-form.tsx` (register par téléphone)
 *   - `components/auth/verify-form.tsx`
 *   - Tout form avec saisie téléphone
 */

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';

import { ChevronDownIcon, SmartPhone01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@workspace/ui/components/input-group';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@workspace/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover';
import { ScrollArea } from '@workspace/ui/components/scroll-area';
import { cn } from '@workspace/ui/lib/utils';

import type { CountryResponse } from '@workspace/contracts';

import { Spinner } from '@/components/common/loading';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { useEnabledCountries } from '@/features/reference/hooks';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

export interface PhoneInputProps {
  id?: string;
  name?: string;
  /** Numéro E.164 COMPLET (ex. `+237655000000`). */
  value: string;
  /** Callback — reçoit la valeur E.164 complète. */
  onChange: (value: string) => void;
  /** Code ISO2 du pays par défaut (ex. `CM`, `FR`). */
  defaultCountry?: string;
  /** Restreint le sélecteur à ce code ISO2 si le contexte l’impose. */
  allowedCountryCode?: string;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
}

interface PhoneCountry {
  /** Code ISO 3166-1 alpha-2 renvoyé par le référentiel. */
  iso2: string;
  /** Nom du pays dans la langue active de l’application. */
  name: string;
  /** URL de l’image publiée dans le référentiel pays, si disponible. */
  logoUrl: string | null;
  /** Indicatif téléphonique stocké dans le référentiel backend. */
  dialCode: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Projette le DTO backend en option minimale du sélecteur téléphonique.
 *
 * @param country Pays issu de `GET /v1/reference/countries/enabled`.
 * @param locale Langue courante; le français utilise `nameFr`, les autres
 *   locales utilisent `nameEn`.
 * @returns Option avec code ISO partagé, nom, indicatif et image éventuelle.
 */
function toPhoneCountry(country: CountryResponse, locale: string): PhoneCountry {
  return {
    iso2: country.code,
    name: locale === 'fr' ? country.nameFr : country.nameEn,
    logoUrl: country.logoUrl,
    dialCode: country.phonePrefix,
  };
}

/**
 * Trouve le pays dont le `dialCode` est préfixe de `value`, en
 * favorisant les indicatifs les plus longs (évite la collision
 * `+1` vs `+1242` Bahamas, `+7` vs `+76` Kazakhstan, etc.).
 */
function matchCountryByValue(countries: PhoneCountry[], value: string): PhoneCountry | null {
  if (!value) return null;
  const matches = countries
    .filter((c) => value.startsWith(c.dialCode))
    .sort((a, b) => b.dialCode.length - a.dialCode.length);
  return matches[0] ?? null;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Saisie téléphone E.164 — sélecteur pays au début, input au milieu,
 * icône téléphone décorative à la fin.
 *
 * @example Téléphone Cameroun (défaut)
 *   ```tsx
 *   <PhoneInput
 *     id="phone"
 *     value={phone}
 *     onChange={setPhone}
 *     defaultCountry="CM"
 *   />
 *   ```
 *
 * @example Téléphone France par défaut
 *   ```tsx
 *   <PhoneInput
 *     id="phone"
 *     value={phone}
 *     onChange={setPhone}
 *     defaultCountry="FR"
 *   />
 *   ```
 */
export function PhoneInput({
  id,
  name,
  value,
  onChange,
  defaultCountry = 'CM',
  allowedCountryCode,
  placeholder = '6XX XX XX XX',
  autoComplete = 'tel',
  disabled = false,
  required = false,
  error,
  className,
}: PhoneInputProps) {
  const locale = useLocale();
  const countriesQuery = useEnabledCountries();
  const allCountries = useMemo(
    () => (countriesQuery.data ?? []).map((country) => toPhoneCountry(country, locale)),
    [countriesQuery.data, locale],
  );
  const countries = useMemo(
    () =>
      allowedCountryCode
        ? allCountries.filter((country) => country.iso2 === allowedCountryCode)
        : allCountries,
    [allCountries, allowedCountryCode],
  );
  const [open, setOpen] = useState(false);

  // ⚠️ **State interne — drapeau** — source de vérité pour
  //    `activeCountry` quand `value` est vide. Mis à jour par
  //    `handleCountrySelect` ET synchronisé depuis `value` (voir
  //    `useEffect` ci-dessous). Initialisé à `defaultCountry`.
  const [selectedIso2, setSelectedIso2] = useState<string>(defaultCountry);

  // ⚠️ **Sync `selectedIso2` ← `value`** — si le parent met à jour
  //    `value` EXTERNELLEMENT (pré-remplissage API, autofill, reset),
  //    on aligne le drapeau sur le pays détecté. **Ne touche PAS**
  //    `selectedIso2` quand `value` est vide (sinon, la sélection
  //    utilisateur serait perdue à chaque clear).
  useEffect(() => {
    if (!value || countries.length === 0) return;
    const match = matchCountryByValue(countries, value);
    if (match && match.iso2 !== selectedIso2) {
      // Ce state mémorise le dernier pays détecté après que la valeur
      // contrôlée est effacée; la mise à jour est donc intentionnelle.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedIso2(match.iso2);
    }
    // ⚠️ `selectedIso2` non inclus dans les deps — l'effet ne doit
    //    réagir qu'aux changements de `value`/`countries`. Inclure
    //    `selectedIso2` créerait une boucle (setState → effect →
    //    setState → …).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, countries]);

  useEffect(() => {
    if (!allowedCountryCode || !value || countries.length === 0) return;
    const targetCountry = countries[0];
    const valueCountry = matchCountryByValue(allCountries, value);
    if (!targetCountry || valueCountry?.iso2 === targetCountry.iso2) return;

    const localDigits = (valueCountry ? value.slice(valueCountry.dialCode.length) : value).replace(
      /\D/g,
      '',
    );
    onChange(localDigits ? `${targetCountry.dialCode}${localDigits}` : '');
  }, [allowedCountryCode, allCountries, countries, onChange, value]);

  // ── Pays actif (image affichée + préfixe utilisé) ───────────────────
  //
  // Priorités :
  //   1. `allowedCountryCode`, quand le parent impose le pays actif ;
  //   2. le préfixe E.164 de `value`, sinon ;
  //   3. `selectedIso2` (dernière sélection utilisateur) ;
  //   4. `defaultCountry` (fallback initial).
  const activeCountry = useMemo<PhoneCountry | null>(() => {
    if (allowedCountryCode) {
      return countries.find((country) => country.iso2 === allowedCountryCode) ?? null;
    }

    const fromValue = matchCountryByValue(allCountries, value);
    if (fromValue) return fromValue;

    const fromSelected = countries.find((c) => c.iso2 === selectedIso2);
    if (fromSelected) return fromSelected;

    return countries.find((c) => c.iso2 === defaultCountry) ?? countries[0] ?? null;
  }, [allCountries, allowedCountryCode, countries, value, selectedIso2, defaultCountry]);

  // ── Partie locale (chiffres sans le préfixe connu) ──────────────────
  // Utilise tous les pays activés afin de préserver les chiffres locaux
  // si le parent change le pays autorisé après une saisie.
  const valueCountry = matchCountryByValue(allCountries, value);
  const localValue = valueCountry ? value.slice(valueCountry.dialCode.length) : value;

  // ── Handler saisie ──────────────────────────────────────────────────
  const handleLocalChange = (local: string) => {
    const digits = local.replace(/[^\d]/g, '');
    const prefix = activeCountry?.dialCode ?? '';
    onChange(digits ? `${prefix}${digits}` : '');
  };

  // ── Handler sélection pays ──────────────────────────────────────────
  //
  // ⚠️ **Met à jour `selectedIso2` TOUJOURS** — même sans chiffre,
  //    le drapeau doit refléter le choix utilisateur. C'est le fix
  //    principal du bug « sélection non persistée ».
  const handleCountrySelect = (country: PhoneCountry) => {
    setSelectedIso2(country.iso2);

    const digits = localValue;
    if (digits) {
      // L'utilisateur avait déjà saisi un numéro → on le re-préfixe.
      onChange(`${country.dialCode}${digits}`);
    } else if (value) {
      // `value` était un préfixe orphelin (ex. reset partiel) → on
      // le nettoie. `activeCountry` dérivera de `selectedIso2`.
      onChange('');
    }
    // else: value déjà vide → rien à notifier au parent.

    setOpen(false);
  };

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
      {/* ══════════════════════════════════════════════════════════════
       *  ZONE 1 — Sélecteur pays (DÉBUT)
       * ══════════════════════════════════════════════════════════════ */}
      <InputGroupAddon align="inline-start" className="p-0 pl-1">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <InputGroupButton
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled || countriesQuery.isPending}
                className="h-10 gap-1.5 rounded-md px-3"
                aria-label={
                  activeCountry
                    ? `Indicatif : ${activeCountry.name} (${activeCountry.dialCode})`
                    : 'Choisir un pays'
                }
              />
            }
          >
            {activeCountry ? (
              <>
                <CountryLogo logoUrl={activeCountry.logoUrl} className="size-5" />
                <span className="font-mono text-xs">{activeCountry.dialCode}</span>
                {countriesQuery.isFetching && (
                  <Spinner
                    size="sm"
                    className="text-muted-foreground"
                    ariaLabel="Chargement des pays"
                  />
                )}
              </>
            ) : (
              <>
                <HugeiconsIcon icon={SmartPhone01Icon} className="size-4" aria-hidden />
                {countriesQuery.isFetching && (
                  <Spinner
                    size="sm"
                    className="text-muted-foreground"
                    ariaLabel="Chargement des pays"
                  />
                )}
              </>
            )}
            <HugeiconsIcon icon={ChevronDownIcon} className="size-3 opacity-60" aria-hidden />
          </PopoverTrigger>

          {/* `align="start"` — trigger à gauche, dropdown s'étend vers la droite */}
          <PopoverContent className="w-72 p-0" align="start">
            <Command>
              <CommandInput placeholder="Rechercher un pays…" />
              <CommandList>
                <CommandEmpty>
                  {countriesQuery.isError ? (
                    <span className="flex flex-col items-center gap-2 px-4 py-3">
                      <span role="alert">Impossible de charger les pays.</span>
                      <button
                        type="button"
                        className="text-primary underline underline-offset-4"
                        onClick={() => void countriesQuery.refetch()}
                        disabled={countriesQuery.isFetching}
                        aria-busy={countriesQuery.isFetching || undefined}
                      >
                        {countriesQuery.isFetching && <Spinner size="sm" />}
                        {countriesQuery.isFetching ? 'Chargement…' : 'Réessayer'}
                      </button>
                    </span>
                  ) : countriesQuery.isPending ? (
                    'Chargement des pays…'
                  ) : countries.length === 0 ? (
                    'Aucun pays activé n’est disponible.'
                  ) : (
                    'Aucun pays trouvé.'
                  )}
                </CommandEmpty>
                <ScrollArea className="h-72">
                  <CommandGroup>
                    {countries.map((c) => (
                      <CommandItem
                        key={c.iso2}
                        value={`${c.name} ${c.iso2} ${c.dialCode}`}
                        onSelect={() => handleCountrySelect(c)}
                        aria-selected={c.iso2 === activeCountry?.iso2}
                      >
                        <CountryLogo logoUrl={c.logoUrl} className="size-5" />
                        <span className="flex-1 truncate text-sm">{c.name}</span>
                        <span className="text-muted-foreground font-mono text-xs">
                          {c.dialCode}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </ScrollArea>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </InputGroupAddon>

      {/* ══════════════════════════════════════════════════════════════
       *  ZONE 2 — Input numéro (MILIEU)
       * ══════════════════════════════════════════════════════════════ */}
      <InputGroupInput
        id={id}
        name={name}
        type="tel"
        inputMode="numeric"
        value={localValue}
        onChange={(e) => handleLocalChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={
          disabled || countriesQuery.isPending || countriesQuery.isError || countries.length === 0
        }
        required={required}
        aria-invalid={!!error}
        className="h-12 text-sm"
      />

      {/* ══════════════════════════════════════════════════════════════
       *  ZONE 3 — Icône téléphone décorative (FIN)
       *
       * ⚠️ **Purement décorative** — `aria-hidden`. Le label du form
       *    (via `<FormField>`) porte l'information accessible.
       *    N'affecte pas la saisie, n'ouvre PAS le sélecteur.
       * ══════════════════════════════════════════════════════════════ */}
      <InputGroupAddon align="inline-end" className="p-0 pr-3">
        <HugeiconsIcon
          icon={SmartPhone01Icon}
          className={cn(
            'size-4 transition-colors',
            error ? 'text-destructive' : 'text-muted-foreground',
          )}
          aria-hidden
        />
      </InputGroupAddon>
    </InputGroup>
  );
}

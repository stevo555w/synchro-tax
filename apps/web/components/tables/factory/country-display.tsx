import { Globe02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { CountryResponse } from '@workspace/contracts';

import { ResolvedLogo } from '@/components/common/resolved-logo';
import { getLocalizedCountryName } from '@/lib/utils/country';
import 'flag-icons/css/flag-icons.min.css';

/**
 * Drapeau du référentiel pays, avec le SVG ISO local comme repli lorsque
 * le référentiel ne fournit pas d’image ou que celle-ci ne peut pas charger.
 */
export function CountryLogo({
  countryCode,
  logoUrl,
  className = 'size-8',
}: {
  countryCode?: string | null;
  logoUrl?: string | null;
  className?: string;
}) {
  const flagClassName =
    countryCode && /^[A-Z]{2}$/i.test(countryCode)
      ? `fi fis fi-${countryCode.toLowerCase()} size-full`
      : null;

  return (
    <ResolvedLogo
      src={logoUrl}
      alt=""
      fit="cover"
      className={className}
      fallback={
        flagClassName ? (
          <span className={flagClassName} aria-hidden />
        ) : (
          <HugeiconsIcon icon={Globe02Icon} className="text-muted-foreground size-4" aria-hidden />
        )
      }
    />
  );
}

/**
 * Rendu partagé d'un code pays — nom résolu + image du pays + code.
 *
 * **Structure** :
 *   ```
 *   [logo / drapeau]  Cameroun
 *                cm
 *   ```
 *
 * - **Drapeau** : `country.logoUrl` si présent, sinon le SVG local `flag-icons`.
 * - **Nom** : résolu via `Intl.DisplayNames` (fallback `nameFr`/`nameEn`).
 * - **Code** : chip mono discret en dessous (`text-[10px]`).
 * - **Code absent ou invalide** : globe neutre.
 * - **Null** : globe + label « Global » (schémas universels comme `iban`).
 *
 * ⚠️ **Aucune bordure** n'est ajoutée à l'image du pays.
 */
export function CountryCodeDisplay({
  code,
  countryByCode,
  displayLocale,
  globalLabel,
}: {
  code: string | null;
  countryByCode: Record<string, CountryResponse>;
  displayLocale: string;
  globalLabel: string;
}) {
  // ── Cas global (countryCode = null) ───────────────────────────────
  if (!code) {
    return (
      <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
        <HugeiconsIcon icon={Globe02Icon} className="size-3.5 shrink-0" aria-hidden />
        <span>{globalLabel}</span>
      </span>
    );
  }

  const country = countryByCode[code];
  const fallbackName = country
    ? displayLocale.startsWith('fr')
      ? country.nameFr
      : country.nameEn
    : code;
  const resolvedName = getLocalizedCountryName(code, displayLocale, fallbackName);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <CountryLogo countryCode={code} logoUrl={country?.logoUrl} />

      {/* Nom + code empilés */}
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{resolvedName}</span>
        <code className="text-muted-foreground font-mono text-[10px] leading-none">{code}</code>
      </div>
    </div>
  );
}

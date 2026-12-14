import { Globe02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import 'flag-icons/css/flag-icons.min.css';

/**
 * Avatar de portée géographique d'un plan comptable.
 *
 * Affiche le logo du pays lorsqu'il existe, son drapeau SVG local en
 * remplacement, ou un globe pour un plan supranational.
 */
export function LedgerPlanScopeAvatar({
  countryCode,
  countryLogoUrl,
}: {
  countryCode: string | null;
  countryLogoUrl?: string | null;
}): React.JSX.Element {
  const hasIsoFlag = Boolean(countryCode && /^[A-Z]{2}$/i.test(countryCode));

  return (
    <Avatar className="size-8 shrink-0 rounded-full">
      {countryCode && countryLogoUrl ? <AvatarImage src={countryLogoUrl} alt="" /> : null}
      <AvatarFallback className="bg-muted overflow-hidden p-0">
        {countryCode ? (
          hasIsoFlag ? (
            <span
              className={`fi fis fi-${countryCode.toLowerCase()} size-8`}
              aria-hidden="true"
              style={{ width: '100%', height: '100%' }}
            />
          ) : (
            <span className="text-[10px] font-semibold">{countryCode}</span>
          )
        ) : (
          <HugeiconsIcon
            icon={Globe02Icon}
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
        )}
      </AvatarFallback>
    </Avatar>
  );
}

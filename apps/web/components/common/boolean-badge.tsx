import { CancelCircleIcon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Badge } from '@workspace/ui/components/badge';

export interface BooleanBadgeProps {
  /** Valeur booléenne décrite par le badge. */
  enabled: boolean;
  /** Préfixe descriptif optionnel, par exemple « CEMAC ». */
  label?: string;
  /** Libellé présenté lorsque la valeur est vraie. */
  enabledLabel: string;
  /** Libellé présenté lorsque la valeur est fausse. */
  disabledLabel: string;
}

/**
 * Rend un état booléen avec une icône et un libellé explicite.
 */
export function BooleanBadge({ enabled, label, enabledLabel, disabledLabel }: BooleanBadgeProps) {
  const valueLabel = enabled ? enabledLabel : disabledLabel;

  return (
    <Badge variant={enabled ? 'default' : 'outline'} className="gap-1.5">
      <HugeiconsIcon
        icon={enabled ? CheckmarkCircle02Icon : CancelCircleIcon}
        className="size-3 shrink-0"
        aria-hidden
      />
      <span>{label ? `${label}: ${valueLabel}` : valueLabel}</span>
    </Badge>
  );
}

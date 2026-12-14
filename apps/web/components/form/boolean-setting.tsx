'use client';

import type { ReactNode } from 'react';

import { Checkbox } from '@workspace/ui/components/checkbox';
import { Label } from '@workspace/ui/components/label';
import { Switch } from '@workspace/ui/components/switch';
import { cn } from '@workspace/ui/lib/utils';

export interface BooleanSettingProps {
  /** Stable identifier shared by the label and boolean control. */
  id: string;
  /** Visible setting label. */
  label: string;
  /** Optional explanation shown below the label. */
  description?: ReactNode;
  /** Optional contextual help shown beside the label. */
  help?: ReactNode;
  /** Control style; switches are for settings, checkboxes for acknowledgements. */
  control?: 'switch' | 'checkbox';
  /** Current boolean value. */
  checked: boolean;
  /** Updates the value. */
  onCheckedChange: (checked: boolean) => void;
  /** Prevents changes while the owning operation is busy. */
  disabled?: boolean;
  /** Validation message for this setting. */
  error?: string;
  /** Additional classes for the setting container. */
  className?: string;
}

/**
 * Renders a boolean setting as a labeled card with a switch or checkbox.
 */
export function BooleanSetting({
  id,
  label,
  description,
  help,
  control = 'switch',
  checked,
  onCheckedChange,
  disabled = false,
  error,
  className,
}: BooleanSettingProps) {
  const descriptionId = description && !error ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = errorId ?? descriptionId;

  return (
    <div
      className={cn(
        'border-border/70 bg-card/40 flex items-start justify-between gap-4 rounded-lg border p-3',
        className,
      )}
    >
      {control === 'checkbox' && (
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="mt-0.5"
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-1">
          <Label htmlFor={id} className="text-sm font-medium">
            {label}
          </Label>
          {help}
        </div>
        {error ? (
          <p id={errorId} role="alert" className="text-destructive text-xs leading-relaxed">
            {error}
          </p>
        ) : (
          description && (
            <p id={descriptionId} className="text-muted-foreground text-xs leading-relaxed">
              {description}
            </p>
          )
        )}
      </div>
      {control === 'switch' && (
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="mt-0.5 shrink-0"
        />
      )}
    </div>
  );
}

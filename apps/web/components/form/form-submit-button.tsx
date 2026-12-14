'use client';

import type { ComponentProps } from 'react';
import { useEffect, useRef, useState } from 'react';

import { Loading03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

/** Submit button with an indeterminate fill while its request is pending. */
export type FormSubmitButtonProps = ComponentProps<typeof Button> & {
  isPending?: boolean;
  pendingLabel?: string;
};

export function FormSubmitButton({
  isPending = false,
  pendingLabel,
  disabled,
  className,
  children,
  type = 'submit',
  ...props
}: FormSubmitButtonProps) {
  const wasPending = useRef(false);
  const [showCompleted, setShowCompleted] = useState(false);

  useEffect(() => {
    if (isPending) {
      wasPending.current = true;
      return;
    }

    if (!wasPending.current) return;
    wasPending.current = false;
    setShowCompleted(true);

    const timeout = window.setTimeout(() => setShowCompleted(false), 350);
    return () => window.clearTimeout(timeout);
  }, [isPending]);

  const pendingContent = (
    <>
      <HugeiconsIcon
        icon={Loading03Icon}
        className="size-4 motion-safe:animate-spin"
        aria-hidden="true"
      />
      {pendingLabel ?? children}
    </>
  );
  const showProgress = isPending || showCompleted;

  return (
    <Button
      {...props}
      type={type}
      disabled={disabled || isPending}
      aria-busy={isPending || undefined}
      className={cn(
        className,
        showProgress &&
          'bg-muted text-muted-foreground relative isolate overflow-hidden disabled:opacity-100',
      )}
    >
      {showProgress ? (
        <>
          <span className="form-submit-track-content">{isPending ? pendingContent : children}</span>
          <span
            className={cn(
              'form-submit-progress',
              isPending ? 'form-submit-progress-pending' : 'form-submit-progress-complete',
            )}
            aria-hidden="true"
          >
            <span className="form-submit-fill-content">
              {isPending ? pendingContent : children}
            </span>
          </span>
        </>
      ) : (
        children
      )}
    </Button>
  );
}

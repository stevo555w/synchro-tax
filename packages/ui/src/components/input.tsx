import * as React from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { cn } from 'cn';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        'border-input bg-input/20 file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 h-12 w-full min-w-0 rounded-md border px-3 text-sm outline-none transition-colors file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-xs/relaxed file:font-medium focus-visible:ring-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'group-data-[variant=underline]/field:border-input group-data-[variant=underline]/field:rounded-none group-data-[variant=underline]/field:border-0 group-data-[variant=underline]/field:border-b group-data-[variant=underline]/field:bg-transparent group-data-[variant=underline]/field:focus-visible:ring-0',
        className,
      )}
      {...props}
    />
  );
}

export { Input };

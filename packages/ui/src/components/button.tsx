import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-xs/relaxed font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/80',
        outline:
          'border-border hover:bg-input/50 hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:bg-input/30',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
        ghost:
          'hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50',
        destructive:
          'bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default:
          "h-7 gap-1 px-2 text-xs/relaxed has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-5 gap-1 rounded-sm px-2 text-[0.625rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-2.5",
        sm: "h-6 gap-1 px-2 text-xs/relaxed has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-8 gap-1 px-2.5 text-xs/relaxed has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        icon: "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        'icon-xs': "size-5 rounded-sm [&_svg:not([class*='size-'])]:size-2.5",
        'icon-sm': "size-6 [&_svg:not([class*='size-'])]:size-3",
        'icon-lg': "size-8 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/**
 * Bouton base-ui + variants cva (shadcn-style) — avec **résolution
 * automatique de `nativeButton`**.
 *
 * ⚠️ **`nativeButton` — défaut base-ui `true`** — base-ui attend un
 *    `<button>` natif. Quand `render` cible un élément non-`<button>`
 *    (typiquement `<Link>` → `<a>`), base-ui émet un warning en dev :
 *    « A component that acts as a button expected a native <button>
 *    because the nativeButton prop is true ».
 *
 *    Résolution automatique :
 *      - **`nativeButton` fourni explicitement** → respecter le caller
 *        (utile si `render={<button>…</button>}` réellement natif) ;
 *      - **`render` fourni, `nativeButton` absent** → défaut `false`
 *        (cas `<Link>` 99 % du temps — `<a role="button">` avec
 *        sémantique bouton ajoutée par base-ui, sans warning) ;
 *      - **`render` absent** → défaut `true` (vrai `<button>` natif,
 *        comportement historique).
 *
 * ⚠️ **Pas de fix per-usage** — cette résolution évite d'ajouter
 *    `nativeButton={false}` sur ~10 callers (`login-form`,
 *    `forgot-password-form`, `verify-link-flow`, `password-reset-link-flow`,
 *    `verify-contact-change-flow`, `organization-not-found`, etc.).
 *
 * ⚠️ **Cas `render={<CustomButton>}` qui wrappe un `<button>`** — si
 *    le caller sait que le render target EST un `<button>` natif, il
 *    DOIT passer `nativeButton={true}` explicitement. Sans ça, base-ui
 *    ajoute `role="button"` redondant sur un élément déjà natif
 *    sémantique.
 *
 * @example Bouton standard (rend un `<button>`)
 *   ```tsx
 *   <Button>Cliquer</Button>
 *   // → <button class="…">Cliquer</button>
 *   ```
 *
 * @example Bouton-Link (rend un `<a>` sans warning)
 *   ```tsx
 *   <Button render={<Link href="/login" />}>Retour</Button>
 *   // → <a href="/login" role="button" class="…">Retour</a>
 *   //    (nativeButton auto-défaut à false)
 *   ```
 *
 * @example Bouton-Link sur un `<button>` custom (override explicite)
 *   ```tsx
 *   <Button render={<CustomButton />} nativeButton>
 *     Cliquer
 *   </Button>
 *   // → force nativeButton=true (render target doit être un <button> natif)
 *   ```
 */
function Button({
  className,
  variant = 'default',
  size = 'default',
  nativeButton,
  render,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  // Résolution automatique — voir JSDoc au-dessus.
  const resolvedNativeButton = nativeButton !== undefined ? nativeButton : render === undefined;

  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      nativeButton={resolvedNativeButton}
      render={render}
      {...props}
    />
  );
}

export { Button, buttonVariants };

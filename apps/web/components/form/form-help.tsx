'use client';

/**
 * Rôle : Texte d'aide (hint) sous un champ ou au-dessus d'une section.
 * Contrairement à `FormField.description` qui est INLINE sous un input
 * spécifique, `FormHelp` est un bloc indépendant (ex. « Le mot de passe
 * doit contenir 8 caractères » sous un form d'inscription).
 *
 * ⚠️ **Pas d'icône par défaut** — un hint n'est pas une alerte. Le
 *    style est muted-foreground, taille sm, pas de bordure. Si vous
 *    voulez une icône (info), passer `icon` explicitement.
 *
 * ⚠️ **`aria-live="polite"`** — un hint qui change dynamiquement
 *    (ex. checklist qui se met à jour) doit être annoncé sans
 *    interrompre. `polite` = queue après l'annonce courante.
 *
 * Dépend de :
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@hugeicons/react` + `@hugeicons/core-free-icons` (optionnel —
 *     uniquement si `icon` est fourni)
 *
 * Utilisé par :
 *   - `components/auth/login-form.tsx` (aide sur l'identifiant de connexion)
 *   - Tout formulaire nécessitant un hint indépendant d'un champ
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

import { useState, type PointerEvent, type ReactNode } from 'react';
import type { IconSvgElement } from '@hugeicons/react';

import { InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from '@workspace/ui/components/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerPortal,
  DrawerTitle,
  DrawerTrigger,
} from '@workspace/ui/components/drawer';
import { Button } from '@workspace/ui/components/button';
import { useIsMobile } from '@workspace/ui/hooks/use-mobile';
import { cn } from '@workspace/ui/lib/utils';
import { useTranslations } from 'next-intl';

export interface FormHelpProps {
  /** Contenu du hint (texte ou JSX, ex. checklist). */
  children: ReactNode;
  /** Icône optionnelle à gauche du texte. */
  icon?: IconSvgElement;
  /** Classe CSS additionnelle. */
  className?: string;
}

/**
 * Texte d'aide sous un champ ou une section.
 *
 * @example Hint simple
 *   ```tsx
 *   <FormHelp>Utilisez au moins 8 caractères.</FormHelp>
 *   ```
 *
 * @example Hint avec icône
 *   ```tsx
 *   import { InformationCircleIcon } from '@hugeicons/core-free-icons';
 *
 *   <FormHelp icon={InformationCircleIcon}>
 *     Votre mot de passe doit contenir une majuscule, une minuscule,
 *     un chiffre et un caractère spécial.
 *   </FormHelp>
 *   ```
 */
export function FormHelp({ children, icon, className }: FormHelpProps) {
  return (
    <p
      className={cn('text-muted-foreground flex items-start gap-1.5 text-xs', className)}
      aria-live="polite"
    >
      {icon && (
        <HugeiconsIcon icon={icon} className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{children}</span>
    </p>
  );
}

export interface FormHelpDialogProps {
  /** Titre accessible affiché dans le Dialog ou le Drawer. */
  title: string;
  /** Libellé traduit du bouton ouvrant l'aide. */
  triggerLabel: string;
  /** Contenu du panneau : texte ou contenu React riche. */
  children: ReactNode;
  /** Classe CSS additionnelle appliquée au bouton déclencheur. */
  className?: string;
}

/**
 * Aide contextuelle accessible, présentée dans un Dialog sur ordinateur
 * et dans un Drawer sur mobile. Le titre nomme le panneau, le déclencheur
 * est un bouton clavier-accessible et les primitives gèrent le focus,
 * l'échappement et le retour du focus à la fermeture.
 *
 * @example Aide textuelle
 *   ```tsx
 *   <FormHelpDialog
 *     title="Adresse e-mail"
 *     triggerLabel={t('help')}
 *   >
 *     Nous utiliserons cette adresse pour vous contacter.
 *   </FormHelpDialog>
 *   ```
 *
 * @example Aide riche avec instructions
 *   ```tsx
 *   <FormHelpDialog title="Mot de passe" triggerLabel={t('passwordHelp')}>
 *     <p>Choisissez un mot de passe unique.</p>
 *     <ul>
 *       <li>Au moins 12 caractères</li>
 *       <li>Une combinaison de lettres et de chiffres</li>
 *     </ul>
 *   </FormHelpDialog>
 *   ```
 */
export function FormHelpDialog({ title, triggerLabel, children, className }: FormHelpDialogProps) {
  const isMobile = useIsMobile();
  const [isOpen, setIsOpen] = useState(false);
  const contentClassName =
    'max-h-[min(80dvh,36rem)] overflow-y-auto p-4 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_h3]:text-foreground [&_h3]:font-medium [&_li]:ml-4 [&_li]:list-disc [&_p+p]:mt-2';
  const elevatedContentClassName = cn(contentClassName, 'z-[101000]');

  if (isMobile) {
    return (
      <Drawer open={isOpen} onOpenChange={setIsOpen}>
        <DrawerTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={triggerLabel}
              className={className}
            />
          }
        >
          <HugeiconsIcon icon={InformationCircleIcon} aria-hidden="true" />
        </DrawerTrigger>
        {isOpen && (
          <DrawerPortal>
            <FormHelpBackdrop onDismiss={() => setIsOpen(false)} />
          </DrawerPortal>
        )}
        <DrawerContent
          className={elevatedContentClassName}
          overlayClassName="hidden"
          viewportClassName="z-[100]"
        >
          <DrawerHeader className="shrink-0 px-4 pb-2 pt-4 text-left">
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription className="sr-only">{triggerLabel}</DrawerDescription>
          </DrawerHeader>
          <div className="text-muted-foreground space-y-3 px-4 pb-5 text-xs/relaxed leading-relaxed">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={triggerLabel}
            className={className}
          />
        }
      >
        <HugeiconsIcon icon={InformationCircleIcon} aria-hidden="true" />
      </DialogTrigger>
      {isOpen && (
        <DialogPortal>
          <FormHelpBackdrop onDismiss={() => setIsOpen(false)} />
        </DialogPortal>
      )}
      <DialogContent className={elevatedContentClassName} overlayClassName="hidden">
        <DialogHeader className="pr-6">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{triggerLabel}</DialogDescription>
        </DialogHeader>
        <div className="text-muted-foreground space-y-3 text-xs/relaxed leading-relaxed">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FormHelpBackdrop({ onDismiss }: { onDismiss: () => void }) {
  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onDismiss();
  };

  return (
    <div
      data-slot="form-help-backdrop"
      aria-hidden="true"
      className="fixed inset-0 z-[10000] bg-black/35 backdrop-blur-md"
      onPointerDown={handlePointerDown}
    />
  );
}

type FormHelpDialogTextProps = Omit<FormHelpDialogProps, 'children' | 'triggerLabel'> & {
  /** Libellé accessible du bouton; défaut : libellé d’aide commun. */
  triggerLabel?: string;
} & (
    | {
        /** Texte ou contenu placé dans un paragraphe. */
        description: ReactNode;
        /** Contenu riche optionnel affiché après le paragraphe. */
        children?: ReactNode;
      }
    | {
        description?: never;
        /** Texte placé dans un paragraphe. */
        children: ReactNode;
      }
  );

/**
 * Variante de `FormHelpDialog` pour les aides principalement textuelles.
 * Centralise le paragraphe et utilise le libellé d’aide partagé par défaut.
 *
 * @example Texte simple
 * ```tsx
 * <FormHelpDialogText title={title}>{description}</FormHelpDialogText>
 * ```
 *
 * @example Texte suivi d’un contenu complémentaire
 * ```tsx
 * <FormHelpDialogText title={title} description={description}>
 *   <Example />
 * </FormHelpDialogText>
 * ```
 */
export function FormHelpDialogText({
  title,
  triggerLabel,
  description,
  children,
  className,
}: FormHelpDialogTextProps) {
  const t = useTranslations('admin.reference.overlay');

  return (
    <FormHelpDialog
      title={title}
      triggerLabel={triggerLabel ?? t('help.open')}
      className={className}
    >
      {description !== undefined ? <p>{description}</p> : <p>{children}</p>}
      {description !== undefined && children}
    </FormHelpDialog>
  );
}

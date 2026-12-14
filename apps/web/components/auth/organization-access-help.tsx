'use client';

/**
 * Rôle : expliquer le fonctionnement d'un portail organisationnel et
 * présenter son identité visuelle dans une aide accessible et repliable.
 *
 * Dépend de :
 *   - `next/image` pour afficher la couverture publique de l'organisation ;
 *   - `framer-motion` pour animer les panneaux repliables ;
 *   - `next-intl` pour les libellés localisés ;
 *   - `OrganizationAuthLogo` pour le logo et son icône de remplacement ;
 *   - Base UI Dialog pour la fenêtre modale accessible.
 *
 * Utilisé par les formulaires de connexion et d'inscription org-scoped.
 */

import Image from 'next/image';
import { useId, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { PublicOrganizationLookup } from '@workspace/contracts';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@workspace/ui/components/dialog';
import { cn } from '@workspace/ui/lib/utils';

import { useOrganizationTheme } from '@/hooks/use-organization-theme';

import { OrganizationAuthLogo } from './organization-auth-logo';

/** Identifiants des panneaux d'aide, dans leur ordre d'affichage. */
const HELP_STEPS = ['purpose', 'identity', 'existingAccount', 'newAccount', 'privacy'] as const;

/** Clé typée d'un panneau d'aide org-scoped. */
type HelpStep = (typeof HELP_STEPS)[number];

/**
 * Propriétés de l'aide affichée sur les formulaires d'un portail organisationnel.
 */
export interface OrganizationAccessHelpProps {
  /** Identité et éléments de marque publics de l'organisation. */
  organization?: PublicOrganizationLookup;
  /** Slug utilisé lorsque la recherche publique de l'organisation échoue. */
  organizationSlug?: string;
}

/**
 * Explique les parcours d'accès d'un portail propre à une organisation.
 *
 * Les étapes sont repliées à l'ouverture afin de garder l'aide compacte ;
 * une seule section peut être développée à la fois.
 *
 * @param props Identité de l'organisation ou slug de secours.
 * @returns Un déclencheur et une fenêtre d'aide contextualisée.
 *
 * @example Formulaire de connexion org-scoped
 *   ```tsx
 *   <OrganizationAccessHelp organization={organization} />
 *   ```
 */
export function OrganizationAccessHelp({
  organization,
  organizationSlug,
}: OrganizationAccessHelpProps) {
  const [open, setOpen] = useState(false);
  const [expandedStep, setExpandedStep] = useState<HelpStep | null>(null);
  const instanceId = useId();
  const locale = useLocale();
  const prefersReducedMotion = useReducedMotion();
  const t = useTranslations('auth.organizationAccessHelp');
  const identityT = useTranslations('auth.organizationIdentity');
  const organizationName =
    organization?.displayName ?? organizationSlug ?? t('organizationFallback');
  const countryName =
    locale === 'en' || locale === 'sg' ? organization?.countryNameEn : organization?.countryNameFr;
  const location = [organization?.city, countryName].filter(Boolean).join(', ');
  const coverImage = organization?.loginBackgroundUrl ?? organization?.coverUrl;
  const organizationTheme = useOrganizationTheme(organization?.theme);

  const toggleStep = (step: HelpStep) => {
    setExpandedStep((current) => (current === step ? null : step));
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            className="text-primary focus-visible:ring-ring mx-auto block rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2"
          />
        }
      >
        {t('open')}
      </DialogTrigger>
      <DialogContent
        className={cn(
          organizationTheme.isCustom && 'organization-theme',
          'max-h-[88vh] gap-0 overflow-y-auto p-0 sm:max-w-2xl',
        )}
        style={organizationTheme.isCustom ? organizationTheme.style : undefined}
      >
        <div className="from-primary/15 via-background to-muted/70 bg-linear-to-br relative isolate overflow-hidden px-5 pb-5 pt-6 sm:px-7 sm:pb-6 sm:pt-7">
          {coverImage ? (
            <Image
              src={coverImage}
              alt=""
              fill
              unoptimized
              sizes="(max-width: 640px) 100vw, 672px"
              className="absolute inset-0 z-0 size-full object-cover"
            />
          ) : null}
          <div
            aria-hidden="true"
            className="bg-linear-to-br from-background/95 via-background/85 to-primary/20 absolute inset-0 z-10"
          />
          <DialogHeader className="relative z-20">
            <DialogTitle>{t('title', { organization: organizationName })}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>

          <div className="bg-background/80 relative z-20 mt-5 flex items-center gap-3 rounded-xl p-3 shadow-sm backdrop-blur-sm">
            <OrganizationAuthLogo src={organization?.logoUrl} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{organizationName}</p>
              {organization?.legalName && organization.legalName !== organizationName ? (
                <p className="text-muted-foreground truncate text-xs">
                  {identityT('legalName')}: {organization.legalName}
                </p>
              ) : null}
              <p className="text-muted-foreground truncate text-xs">
                {[organization?.sector, location].filter(Boolean).join(' · ') ||
                  organization?.loginHeroText ||
                  t('organizationFallback')}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 px-5 py-5 sm:px-7 sm:py-6">
          {HELP_STEPS.map((step, index) => {
            const expanded = expandedStep === step;
            const panelId = `${instanceId}-${step}`;
            const title = t(`steps.${step}.title`);

            return (
              <section
                key={step}
                className={cn(
                  'overflow-hidden rounded-xl transition-colors',
                  expanded
                    ? 'border-primary/25 bg-primary/[0.035]'
                    : 'border-border/70 bg-background/70',
                )}
              >
                <h3 id={`${panelId}-heading`}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    onClick={() => toggleStep(step)}
                    className="focus-visible:ring-ring flex w-full items-center gap-3 p-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset sm:p-4"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold',
                        expanded
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-semibold">{title}</span>
                    <HugeiconsIcon
                      icon={ArrowDown01Icon}
                      aria-hidden="true"
                      className={cn(
                        'text-muted-foreground size-4 shrink-0 transition-transform',
                        expanded && 'rotate-180',
                      )}
                    />
                  </button>
                </h3>
                <motion.div
                  id={panelId}
                  role="region"
                  aria-labelledby={`${panelId}-heading`}
                  aria-hidden={!expanded}
                  initial={false}
                  animate={{
                    height: expanded ? 'auto' : 0,
                    opacity: expanded ? 1 : 0,
                  }}
                  transition={{
                    height: { duration: prefersReducedMotion ? 0 : 0.24, ease: 'easeInOut' },
                    opacity: { duration: prefersReducedMotion ? 0 : 0.18 },
                  }}
                  className="overflow-hidden"
                >
                  <p className="text-muted-foreground border-border/60 sm:ps-15 border-t px-4 pb-4 pt-3 text-sm leading-6">
                    {t(`steps.${step}.description`, { organization: organizationName })}
                  </p>
                </motion.div>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

OrganizationAccessHelp.displayName = 'OrganizationAccessHelp';

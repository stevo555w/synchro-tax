'use client';

/**
 * Rôle : Présente l'état et l'historique d'un type de consentement dans
 * une carte réutilisable des pages de consultation.
 *
 * Dépend de :
 *   - `next-intl` (`useLocale`, `useTranslations`) pour la langue et les libellés;
 *   - `@workspace/contracts` pour le type des consentements administrés;
 *   - `DateDisplay` et `StatusBadge` pour les informations localisées;
 *   - les icônes Hugeicons et `Button` pour la présentation et la navigation.
 *
 * Utilisé par :
 *   - la page `/admin/users/[id]/consents`, qui ouvre le détail scoppé
 *     du compte choisi.
 */

import { useMemo } from 'react';
import { ArrowRight01Icon, File02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import type { ConsentStatusItemDto } from '@workspace/contracts';

import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { StatusBadge } from '@/components/common/status-badge';
import type { Locale } from '@/i18n/routing';

/** Élément de consentement conforme à la réponse backend OpenAPI. */
export type ConsentCardItem = ConsentStatusItemDto;

/** Propriétés de la carte de synthèse d'un consentement. */
export interface ConsentCardProps {
  /** État et historique d'un seul type de consentement. */
  item: ConsentCardItem;
  /** Ouvre le détail correspondant dans l'overlay de la page courante. */
  onViewDetails: () => void;
}

/**
 * Affiche une synthèse accessible et localisée du consentement.
 *
 * @param props Élément de l'API scoppée au compte et action de détail.
 * @returns Carte avec statut, versions, date, historique et action de détail.
 */
export function ConsentCard({ item, onViewDetails }: ConsentCardProps) {
  const t = useTranslations('auth.userAdministration.consents');
  const locale = useLocale() as Locale;
  const dateFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    [locale],
  );

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-sm border shadow-sm transition-shadow hover:shadow-md">
      <header className="bg-muted/20 flex items-start gap-3 border-b px-4 py-4">
        <span className="bg-primary/10 flex size-11 shrink-0 items-center justify-center rounded-xl">
          <HugeiconsIcon icon={File02Icon} className="text-primary size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold leading-5">{t(`types.${item.consent}`)}</h2>
        </div>
        <StatusBadge status={item.status} entity="user_consent" className="shrink-0" />
      </header>

      <div className="min-w-0 flex-1 p-4">
        <dl className="divide-y">
          <DetailField label={t('fields.currentVersion')} className="py-2 first:pt-0">
            <code className="bg-muted rounded px-2 py-1 font-mono text-xs">
              {item.currentVersion}
            </code>
          </DetailField>
          <DetailField label={t('fields.latestAcceptedVersion')} className="py-2">
            {item.latestAcceptedVersion ? (
              <code className="bg-muted rounded px-2 py-1 font-mono text-xs">
                {item.latestAcceptedVersion}
              </code>
            ) : (
              <span className="text-muted-foreground text-xs">{t('neverAccepted')}</span>
            )}
          </DetailField>
          <DetailField label={t('fields.latestAcceptedAt')} className="py-2 last:pb-0">
            {item.latestAcceptedAt ? (
              <DateDisplay
                value={item.latestAcceptedAt}
                variant="datetime"
                locale={locale}
                className="text-xs"
              />
            ) : (
              <span className="text-muted-foreground text-xs">{t('neverAccepted')}</span>
            )}
          </DetailField>
        </dl>

        <section className="mt-4 border-t pt-4">
          <h3 className="text-muted-foreground mb-2 text-xs font-semibold uppercase tracking-wide">
            {t('history.title')}
          </h3>
          {item.history.length === 0 ? (
            <p className="text-muted-foreground text-xs">{t('neverAccepted')}</p>
          ) : (
            <ol className="space-y-0" aria-label={t('history.title')}>
              {item.history.map((entry, index) => (
                <li
                  key={`${entry.documentVersion}-${entry.acceptedAt}`}
                  className="relative flex min-w-0 gap-3 py-2 first:pt-1 last:pb-1"
                >
                  <span
                    className="bg-primary/20 relative mt-1.5 size-2 shrink-0 rounded-full"
                    aria-hidden="true"
                  />
                  {index < item.history.length - 1 && (
                    <span
                      className="bg-border left-0.75 absolute bottom-0 top-4 w-px"
                      aria-hidden="true"
                    />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-x-3">
                    <span className="text-xs">
                      {t('history.version')}{' '}
                      <code className="font-mono font-medium">{entry.documentVersion}</code>
                    </span>
                    <time
                      className="text-muted-foreground text-xs"
                      dateTime={entry.acceptedAt}
                      dir="auto"
                    >
                      {dateFormatter.format(new Date(entry.acceptedAt))}
                    </time>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <footer className="bg-muted/20 flex justify-end border-t px-4 py-3">
        <Button type="button" variant="outline" className="h-10" onClick={onViewDetails}>
          {t('actions.viewDetails')}
          <HugeiconsIcon icon={ArrowRight01Icon} className="ml-1 size-4" aria-hidden />
        </Button>
      </footer>
    </article>
  );
}

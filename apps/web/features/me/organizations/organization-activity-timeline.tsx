/**
 * Rôle : frise des événements d'audit récents des organisations accessibles.
 * Le backend ne fournit que les événements autorisés par `audit.read`.
 *
 * **Composition** :
 *   - Titre + description en eyebrow.
 *   - `<ol>` des huit événements les plus récents, triés par date
 *     d'audit décroissante.
 *   - Marker double couche : halo `bg-primary/15` + dot
 *     `bg-primary size-1.5` — visuellement plus premium qu'un dot
 *     seul.
 *   - Ligne `bg-border/65` continue entre markers.
 *   - Timestamp relatif via `<DateDisplay variant="relative" />`
 *     (component commun).
 *
 * ⚠️ **Limite 8** — au-delà, la frise devient trop longue sur un
 *    dashboard non-scrollable. Pour voir l'historique complet, un
 *    lien "Voir tout" pointera vers une page dédiée `/me/activity`
 *    (V2).
 *
 * ⚠️ **Sans événement** — `recentEvents.length === 0` →
 *    `return null` (pas de frise vide, cohérent avec le pattern
 *    "rien à afficher → rien").

 * ⚠️ **Classement stable** — en cas d'égalité `occurredAt` (rare mais
 *    possible), l'ordre d'insertion est conservé (sort stable JS).
 *    Pas besoin de tie-breaker sur `id`.

 * ⚠️ **Container responsive** — sous la liste sur mobile, en colonne
 *    latérale avec une bordure verticale sur grand écran. Pas de fond,
 *    pas de shadow — s'inscrit dans le flux de la page.
 *
 * Dépend de :
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@workspace/contracts` (`MyOrganizationActivityEventDto`)
 *   - `@/i18n/routing` (`Locale`)
 *
 * Utilisé par :
 *   - `features/me/organizations/organization-dashboard.tsx`
 */

'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import type { MyOrganizationActivityEventDto } from '@workspace/contracts';
import type { Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTE
// ════════════════════════════════════════════════════════════════════════════

/** Nombre maximum d'événements affichés. */
const MAX_VISIBLE = 8;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

interface OrganizationActivityTimelineProps {
  /** Événements accessibles selon les permissions effectives du compte. */
  events: MyOrganizationActivityEventDto[];
}

export function OrganizationActivityTimeline({ events }: OrganizationActivityTimelineProps) {
  const locale = useLocale();
  const t = useTranslations('organizations.dashboard.activity');
  const actorLabel = (actorType: string) => {
    switch (actorType) {
      case 'user':
        return t('actorTypes.user');
      case 'system':
        return t('actorTypes.system');
      case 'support':
        return t('actorTypes.support');
      case 'app':
        return t('actorTypes.app');
      default:
        return actorType;
    }
  };

  const recentEvents = [...events]
    .sort(
      (first, second) =>
        new Date(second.occurredAt).getTime() - new Date(first.occurredAt).getTime(),
    )
    .slice(0, MAX_VISIBLE);

  if (recentEvents.length === 0) return null;

  return (
    <section
      aria-labelledby="organization-activity-title"
      className="border-border/50 mb-8 border-t px-0 pt-6 lg:mb-0 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0"
    >
      {/* ── En-tête ──────────────────────────────────────────────── */}
      <div className="mb-4">
        <div>
          <p className="text-primary text-[10px] font-semibold uppercase tracking-[0.16em]">
            {t('eyebrow')}
          </p>
          <h2
            id="organization-activity-title"
            className="mt-1 text-base font-semibold tracking-tight"
          >
            {t('title')}
          </h2>
        </div>
        <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{t('description')}</p>
      </div>

      {/* ── Frise ────────────────────────────────────────────────── */}
      <ol className="max-w-3xl">
        {recentEvents.map((event, index) => {
          const isLast = index === recentEvents.length - 1;
          return (
            <li
              key={`${event.id}-${event.organizationName}`}
              className="relative flex min-w-0 gap-3 py-3"
            >
              {/* Marker double couche (halo + dot) */}
              <div className="flex w-5 shrink-0 flex-col items-center" aria-hidden="true">
                <span className="relative mt-1 flex size-2.5 items-center justify-center">
                  <span className="bg-primary/15 ring-background absolute inset-0 rounded-full ring-4" />
                  <span className="bg-primary relative size-1.5 rounded-full" />
                </span>
                {!isLast && (
                  <span className="bg-border/65 inset-s-2 absolute bottom-0 top-6 w-px" />
                )}
              </div>

              {/* Contenu */}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{event.action.replace(/[._]/g, ' ')}</p>
                <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                  <span className="truncate">{event.organizationName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{actorLabel(event.actorType)}</span>
                  <span aria-hidden="true">·</span>
                  <DateDisplay
                    value={event.occurredAt}
                    variant="relative"
                    locale={locale as Locale}
                    className="tabular-nums"
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

OrganizationActivityTimeline.displayName = 'OrganizationActivityTimeline';

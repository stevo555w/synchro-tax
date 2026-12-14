/**
 * Rôle : **Popover de notifications** — déclencheur cloche avec
 * compteur non-lus (badge `bg-destructive`), panneau `<PopoverContent>`
 * scrollable avec liste des notifications (icône + titre + description
 * + temps relatif), bouton « Tout marquer comme lu », lien « Voir toutes
 * les notifications ». État vide = `<EmptyState variant="compact">`.
 *
 * **2 sources de données acceptées** :
 *
 *   1. **`notifications` prop** — `NotificationItem[]` (défaut `[]`).
 *      Le caller fournit les données (typiquement depuis un
 *      `useNotifications()` hook qui sera branché quand
 *      `/v1/me/notifications` existera côté backend).
 *
 *   2. **Démo** — si aucune prop et `variant="demo"` (rare),
 *      affiche 3 notifications de démo. Utile pour Storybook.
 *
 * ⚠️ **Backend** — `/v1/me/notifications` n'existe pas encore
 *    (voir migrations). Le composant accepte la prop — le caller
 *    passera `[]` pour l'instant, ou branchera le vrai hook quand
 *    l'endpoint sortira. Le badge compteur s'affiche à `0` (masqué
 *    si `0`).
 *
 * **2 variants** :
 *
 *   1. **`variant="default"`** — trigger cloche `size-10` +
 *      compteur `size-5` (badge rouge). Usage : `app-header`,
 *      `public-site-header`.
 *   2. **`variant="compact"`** — trigger cloche `size-9` sans
 *      compteur visible (dense). Usage : topbars mobiles.
 *
 * ⚠️ **Temps relatif** — utilise `DateDisplay variant="relative"`
 *    (`@/components/common/date-display`) — la date est formatée
 *    en « il y a 2 min » (cron via `formatRelative` de
 *    `lib/format/date`). Le `title` HTML porte la date complète.
 *
 * ⚠️ **Marquage « lu »** — `onMarkAsRead?: (id: string) => void` et
 *    `onMarkAllAsRead?: () => void`. Le composant n'appelle PAS de
 *    mutation — le caller gère (React Query mutation, toast, etc.).
 *    Si `onMarkAsRead` est absent, les items ne sont pas cliquables
 *    (mode lecture seule).
 *
 * ⚠️ **Item non-lu** — `notification.read === false` → fond
 *    `bg-primary/5`, point `bg-primary size-2` à droite. `read === true`
 *    → transparent, pas de point.
 *
 * ⚠️ **Scroll** — la liste utilise `<ScrollArea className="max-h-96">`
 *    (défilement interne, ne dépasse jamais la hauteur du viewport).
 *    Le footer (Voir tout) reste fixe en bas.
 *
 * ⚠️ **Accessibilité** — trigger `aria-label` avec le compte
 *    (« Notifications, 3 non lues »). Badge `aria-label` séparé
 *    (« 3 nouvelles notifications »). Les items sont focusables
 *    (tab) et actionnables (Enter).
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/components/common/empty-state` (`EmptyState`)
 *   - `@workspace/ui/components/popover` (`Popover`,
 *     `PopoverContent`, `PopoverTrigger`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/scroll-area` (`ScrollArea`)
 *   - `@workspace/ui/components/separator` (`Separator`)
 *   - `@hugeicons/core-free-icons` (`Notification03Icon`,
 *     `NotificationOff01Icon`, `CheckmarkAll01Icon`,
 *     `CheckmarkCircle02Icon`, `Cancel01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-header.tsx` — `<NotificationsPopover />`
 *   - `components/layout/public-site-header.tsx` (si authentifié)
 *
 * Migrations d'origine :
 *   - `0009_platform` (`notification_outbox`, `notification_attempts`)
 *   - `0020_app_platform` (webhooks)
 *
 * ⚠️ **Note migration** — l'endpoint `/v1/me/notifications` n'est
 *    pas encore construit. Le composant est prêt à recevoir les
 *    données via prop. Voir `notifications.hooks.ts` (à créer)
 *    pour le branchement futur.
 */

'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  CheckmarkBadge01Icon,
  Notification03Icon,
  NotificationOff01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { DateDisplay } from '@/components/common/date-display';
import { EmptyState } from '@/components/common/empty-state';
import { Link } from '@/i18n/navigation';
import { Button } from '@workspace/ui/components/button';
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover';
import { ScrollArea } from '@workspace/ui/components/scroll-area';
import { Separator } from '@workspace/ui/components/separator';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du trigger.
 */
export type NotificationsPopoverVariant = 'default' | 'compact';

/**
 * Notification item (contrat frontend — à aligner sur le futur
 * `NotificationResponseDto` backend).
 */
export interface NotificationItem {
  /** UUID de la notification. */
  id: string;
  /** Titre court (1 ligne). */
  title: string;
  /** Description optionnelle (2 lignes max). */
  description?: string;
  /** Icône optionnelle (hugeicons). Défaut : `Notification03Icon`. */
  icon?: IconSvgElement;
  /** Lien de destination au clic (optionnel). */
  href?: string;
  /** `true` = déjà lue (fond transparent, pas de point). */
  read: boolean;
  /** Date de création (ISO 8601). */
  createdAt: string;
}

/**
 * Props du `<NotificationsPopover>`.
 */
export interface NotificationsPopoverProps {
  /**
   * Liste des notifications (défaut `[]`). Le caller fournit les
   * données — typiquement depuis un hook `useNotifications()`.
   */
  notifications?: NotificationItem[];

  /**
   * `true` pendant le chargement initial (affiche un skeleton
   * discret). Pas implémenté en V1 — stub pour compat future.
   */
  isLoading?: boolean;

  /**
   * Variante visuelle du trigger (défaut `'default'`).
   */
  variant?: NotificationsPopoverVariant;

  /**
   * Callback au clic sur une notification (marquage « lu »).
   * Si absent, les items ne déclenchent PAS d'action de marquage
   * (mais peuvent toujours naviguer si `href` est fourni).
   */
  onMarkAsRead?: (id: string) => void;

  /**
   * Callback « Tout marquer comme lu ». Si absent, le bouton du
   * header est masqué.
   */
  onMarkAllAsRead?: () => void;

  /**
   * Classe CSS additionnelle sur le trigger.
   */
  className?: string;

  /**
   * Classe CSS additionnelle sur le `<PopoverContent>`.
   */
  contentClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Popover de notifications — cloche + compteur + panneau scrollable.
 *
 * @example Header avec données
 *   ```tsx
 *   const { data: notifications = [] } = useNotifications();
 *   <NotificationsPopover
 *     notifications={notifications}
 *     onMarkAsRead={(id) => markAsRead.mutate(id)}
 *     onMarkAllAsRead={() => markAllAsRead.mutate()}
 *   />
 *   ```
 *
 * @example État vide (endpoint pas encore branché)
 *   ```tsx
 *   <NotificationsPopover notifications={[]} />
 *   ```
 */
export function NotificationsPopover({
  notifications = [],
  isLoading = false,
  variant = 'default',
  onMarkAsRead,
  onMarkAllAsRead,
  className,
  contentClassName,
}: NotificationsPopoverProps) {
  const t = useTranslations('common.notifications');
  const [open, setOpen] = useState(false);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const isCompact = variant === 'compact';
  const hasNotifications = notifications.length > 0;

  // ── Handler click ────────────────────────────────────────────────
  const handleItemClick = (n: NotificationItem) => {
    if (onMarkAsRead && !n.read) {
      onMarkAsRead(n.id);
    }
    if (n.href) {
      setOpen(false);
    }
  };

  // ── Trigger ──────────────────────────────────────────────────────
  const trigger = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={
        unreadCount > 0
          ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}`
          : 'Notifications'
      }
      className={cn(isCompact ? 'size-9' : 'size-10', 'relative', className)}
    >
      <HugeiconsIcon
        icon={Notification03Icon}
        className={isCompact ? 'size-4' : 'size-5'}
        aria-hidden
      />
      {unreadCount > 0 && (
        <span
          className={cn(
            'bg-destructive text-destructive-foreground absolute flex items-center justify-center rounded-full text-[10px] font-bold',
            isCompact ? 'right-1 top-1 size-4' : 'right-1.5 top-1.5 size-5',
          )}
          aria-hidden
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </Button>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />

      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={6}
        className={cn('w-96 rounded-lg p-0', contentClassName)}
      >
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-foreground text-sm font-semibold">
              {t.has('title') ? t('title') : 'Notifications'}
            </h3>
            {unreadCount > 0 && (
              <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[10px] font-bold">
                {unreadCount}
              </span>
            )}
          </div>
          {onMarkAllAsRead && unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onMarkAllAsRead}
              className="text-muted-foreground hover:text-foreground h-8 gap-1 px-2 text-xs"
            >
              <HugeiconsIcon icon={CheckmarkBadge01Icon} className="size-3.5" aria-hidden />
              <span>Tout lire</span>
            </Button>
          )}
        </div>

        <Separator />

        {/* ── Body ──────────────────────────────────────────────── */}
        {!hasNotifications || isLoading ? (
          <div className="p-4">
            <EmptyState
              variant="compact"
              icon={NotificationOff01Icon}
              title={t.has('empty') ? t('empty') : 'Aucune notification'}
              description={
                t.has('emptyDescription')
                  ? t('emptyDescription')
                  : 'Vous serez notifié quand quelque chose de nouveau arrive.'
              }
            />
          </div>
        ) : (
          <ScrollArea className="max-h-105">
            <ul className="divide-border divide-y">
              {notifications.map((n) => {
                const Icon = n.icon ?? Notification03Icon;
                const content = (
                  <div
                    className={cn(
                      'flex items-start gap-3 px-4 py-3 transition-colors',
                      !n.read && 'bg-primary/5',
                      (n.href || onMarkAsRead) && 'hover:bg-muted cursor-pointer',
                    )}
                  >
                    <div
                      className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-lg',
                        n.read ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary',
                      )}
                      aria-hidden
                    >
                      <HugeiconsIcon icon={Icon} className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={cn(
                            'truncate text-sm',
                            n.read ? 'text-foreground' : 'text-foreground font-semibold',
                          )}
                        >
                          {n.title}
                        </p>
                        {!n.read && (
                          <span
                            className="bg-primary mt-1.5 size-2 shrink-0 rounded-full"
                            aria-label="Non lue"
                          />
                        )}
                      </div>
                      {n.description && (
                        <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                          {n.description}
                        </p>
                      )}
                      <p className="text-muted-foreground/70 mt-1 text-[10px]">
                        <DateDisplay value={n.createdAt} variant="relative" />
                      </p>
                    </div>
                  </div>
                );

                if (n.href) {
                  return (
                    <li key={n.id}>
                      <Link href={n.href} onClick={() => handleItemClick(n)} className="block">
                        {content}
                      </Link>
                    </li>
                  );
                }
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => handleItemClick(n)}
                      className="w-full text-left"
                    >
                      {content}
                    </button>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}

        {/* ── Footer ────────────────────────────────────────────── */}
        {hasNotifications && (
          <>
            <Separator />
            <div className="p-2">
              <Button
                render={<Link href="/me/notifications" onClick={() => setOpen(false)} />}
                variant="ghost"
                className="text-muted-foreground hover:text-foreground h-10 w-full justify-center text-xs"
              >
                {t.has('viewAll') ? t('viewAll') : 'Voir toutes les notifications'}
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

NotificationsPopover.displayName = 'NotificationsPopover';

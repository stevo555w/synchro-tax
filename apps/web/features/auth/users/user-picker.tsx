'use client';

/**
 * Sélecteur popover de comptes utilisé dans les en-têtes des ressources admin.
 *
 * Dépend de :
 *   - `@tanstack/react-query` pour la recherche paginée mise en cache
 *   - `platformUsersApi` pour charger uniquement les comptes visibles par l'admin
 *   - `@/i18n/navigation` pour préserver la locale pendant la navigation
 *   - composants Avatar, Button, Command et Popover du workspace
 *
 * Les recherches et pages restent côté API; le sélecteur ne filtre jamais
 * arbitrairement une seule page locale de résultats.
 */

import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronDownIcon, UserMultiple02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { useState } from 'react';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Button } from '@workspace/ui/components/button';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@workspace/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover';

import { usePlatformUser } from '@/features/auth/hooks/platform/use-users';
import { platformUsersApi } from '@/features/auth/users/api';
import { useRouter } from '@/i18n/navigation';
import { adminPaths, type AdminUserScopedResource } from '@/lib/constants/routes';
import { authKeys } from '@/lib/state/query-keys';

/** Ressource d'administration dont l'URL est mise à jour lors de la sélection. */
export type AdminUserScopeMode = AdminUserScopedResource;

/** Contrat public du sélecteur d'utilisateur d'en-tête. */
export interface AdminUserScopePickerProps {
  /** Compte dont la ressource scoppée est actuellement affichée. */
  userId: string;
  /** Ressource scoppée à ouvrir après la sélection. */
  mode: AdminUserScopeMode;
  /** Affiche uniquement l'icône sur mobile et le libellé complet dès `sm`. */
  compact?: boolean;
}

/**
 * Popover de sélection/re-sélection d'un compte dans l'en-tête.
 *
 * Affiche le compte courant et permet de basculer vers un autre en conservant
 * le contexte de la ressource scoppée actuellement consultée.
 *
 * @param props Compte courant, destination scoppée et présentation du bouton.
 * @returns Un bouton de hauteur 40 px ouvrant une liste cherchable et paginée.
 *
 * @example
 * ```tsx
 * <UserPicker userId={userId} mode="permissions" />
 * ```
 */
export function UserPicker({
  userId,
  mode,
  compact = false,
}: AdminUserScopePickerProps): JSX.Element {
  const t = useTranslations('auth.userAdministration');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selectedUser = usePlatformUser(userId);
  const users = useInfiniteQuery({
    queryKey: authKeys.users.list({ scopePicker: true, search }),
    queryFn: ({ pageParam }) =>
      platformUsersApi.list({
        limit: 50,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: open,
  });
  const items = users.data?.pages.flatMap((page) => page.items ?? []) ?? [];

  const selectUser = (id: string) => {
    setOpen(false);
    setSearch('');
    router.push(adminPaths.userResourceForUser(id, mode));
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setSearch('');
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size={compact ? 'sm' : 'default'}
            aria-label={t('picker.changeAccount')}
            className={
              compact
                ? 'h-10 w-auto min-w-48 shrink-0 justify-between gap-2 rounded-lg px-3'
                : 'h-10 w-full max-w-full justify-between gap-2 rounded-lg sm:w-auto sm:min-w-48'
            }
          />
        }
      >
        <HugeiconsIcon icon={UserMultiple02Icon} className="size-4 shrink-0" aria-hidden />
        <span className={compact ? 'inline truncate' : 'truncate'}>
          {selectedUser.data?.fullName ?? t('picker.selectedLoading')}
        </span>
        <HugeiconsIcon
          icon={ChevronDownIcon}
          className={compact ? 'block size-3 shrink-0 opacity-60' : 'size-3 shrink-0 opacity-60'}
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden p-0">
        <Command shouldFilter={false}>
          <CommandInput value={search} onValueChange={setSearch} placeholder={t('picker.search')} />
          <CommandList className="max-h-80">
            {users.isError ? (
              <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
                <p className="text-destructive text-sm">{t('picker.loadError')}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void users.refetch()}
                >
                  {t('picker.retry')}
                </Button>
              </div>
            ) : (
              <CommandEmpty>
                {users.isPending ? t('picker.loading') : t('picker.empty')}
              </CommandEmpty>
            )}
            {items.map((user) => {
              const initials =
                user.fullName
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join('')
                  .toUpperCase() || 'U';

              return (
                <CommandItem
                  key={user.id}
                  value={`${user.fullName} ${user.email ?? ''} ${user.phoneE164 ?? ''}`}
                  onSelect={() => selectUser(user.id)}
                  className="gap-2.5 px-3 py-2"
                >
                  <Avatar className="size-8 shrink-0">
                    <AvatarImage src={user.avatarUrl ?? undefined} alt="" />
                    <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
                  </Avatar>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{user.fullName}</span>
                    <span className="text-muted-foreground truncate text-xs">
                      {user.email ?? user.phoneE164 ?? t('picker.noContact')}
                    </span>
                  </span>
                </CommandItem>
              );
            })}
            {users.hasNextPage && (
              <CommandItem
                value="load-more"
                onSelect={() => void users.fetchNextPage()}
                disabled={users.isFetchingNextPage}
                className="justify-center text-xs"
              >
                {users.isFetchingNextPage ? t('picker.loading') : t('picker.loadMore')}
              </CommandItem>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

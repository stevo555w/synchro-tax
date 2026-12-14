'use client';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Skeleton } from '@workspace/ui/components/skeleton';

import { usePlatformUser } from '@/features/auth/hooks/platform/use-users';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

import { getTextInitials } from './column-factory';
import { ReferenceLink } from './reference-link';

export interface UserReferenceCellProps {
  userId: string | null | undefined;
  automatedLabel: string;
  unavailableLabel: string;
}

/** Resolves the name only when the current platform session can manage users. */
export function UserReferenceCell({
  userId,
  automatedLabel,
  unavailableLabel,
}: UserReferenceCellProps) {
  if (!userId) {
    return <span className="text-muted-foreground text-sm">{automatedLabel}</span>;
  }

  return <PlatformUserReference userId={userId} unavailableLabel={unavailableLabel} />;
}

function PlatformUserReference({
  userId,
  unavailableLabel,
}: {
  userId: string;
  unavailableLabel: string;
}) {
  const { session } = useAuth();

  if (!session?.platformPermissions.has(PERMISSION.PLATFORM_MANAGE_USERS)) {
    return <span className="text-muted-foreground text-sm">{unavailableLabel}</span>;
  }

  return <AuthorizedPlatformUserReference userId={userId} unavailableLabel={unavailableLabel} />;
}

function AuthorizedPlatformUserReference({
  userId,
  unavailableLabel,
}: {
  userId: string;
  unavailableLabel: string;
}) {
  const user = usePlatformUser(userId);
  const href = overlayPath(adminPaths.users, { mode: 'view', id: userId });

  if (user.isPending) {
    return (
      <div className="flex items-center gap-2">
        <Skeleton className="size-7 shrink-0 rounded-full" />
        <Skeleton className="h-4 w-28" />
      </div>
    );
  }

  if (user.isError || !user.data) {
    return (
      <ReferenceLink href={href} className="flex min-w-0 flex-col">
        <span className="text-destructive text-xs" title={user.isError ? user.error.message : ''}>
          {unavailableLabel}
        </span>
        <code
          className="text-muted-foreground max-w-40 truncate font-mono text-[10px]"
          title={userId}
        >
          {userId}
        </code>
      </ReferenceLink>
    );
  }

  return (
    <ReferenceLink href={href} className="flex min-w-0 items-center gap-2">
      <Avatar className="size-7 shrink-0 rounded-full">
        <AvatarImage src={user.data.avatarUrl ?? undefined} alt="" />
        <AvatarFallback className="text-[10px]">
          {getTextInitials(user.data.fullName)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 truncate text-sm" title={user.data.fullName}>
        {user.data.fullName}
      </span>
    </ReferenceLink>
  );
}

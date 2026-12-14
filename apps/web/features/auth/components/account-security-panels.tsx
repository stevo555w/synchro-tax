'use client';

import { Laptop, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';

import { Link } from '@/i18n/navigation';
import { getErrorMessage } from '@/lib/api/errors';
import { formatDateTime } from '@/lib/format/date';
import { useMfaFactors, useRevokeMfaFactor } from '@/features/auth/hooks/me/use-mfa-factors';
import {
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from '@/features/auth/hooks/me/use-sessions';
import { Button } from '@workspace/ui/components/button';
import { Spinner } from '@/components/common/loading';

export function AccountSessionsPanel() {
  const sessionsQuery = useSessions({ includeRevoked: 'true' });
  const revokeSession = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const sessions = sessionsQuery.data ?? [];
  const activeSessions = sessions.filter((session) => !session.revokedAt);
  const error = sessionsQuery.error ?? revokeSession.error ?? revokeOthers.error;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          {activeSessions.length} session{activeSessions.length === 1 ? '' : 's'} non révoquée
          {activeSessions.length === 1 ? '' : 's'}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={activeSessions.length === 0 || revokeOthers.isPending}
          aria-busy={revokeOthers.isPending || undefined}
          onClick={() => revokeOthers.mutate({})}
        >
          {revokeOthers.isPending && <Spinner size="sm" />}
          Révoquer les autres sessions
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {getErrorMessage(error)}
        </p>
      )}

      {sessionsQuery.isPending ? (
        <p className="text-muted-foreground text-sm">Chargement des sessions…</p>
      ) : sessionsQuery.isError ? null : sessions.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-5 text-sm">
          Aucune session n’est associée à ce compte.
        </p>
      ) : (
        <div className="space-y-3">
          {sessions.map((session) => {
            const isRevoked = Boolean(session.revokedAt);
            const Icon = session.userAgent?.toLowerCase().includes('mobile') ? Smartphone : Laptop;

            return (
              <article
                key={session.id}
                className="bg-card flex flex-wrap items-center gap-4 rounded-lg border p-4"
              >
                <span className="bg-primary/10 text-primary inline-flex size-10 shrink-0 items-center justify-center rounded-lg">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-medium">
                      {session.isCurrent ? 'Session actuelle' : 'Autre session'}
                    </h2>
                    {session.isCurrent && (
                      <span className="text-primary inline-flex items-center gap-1 text-xs">
                        <ShieldCheck className="size-3.5" aria-hidden="true" />
                        Cet appareil
                      </span>
                    )}
                    {isRevoked && <span className="text-muted-foreground text-xs">Révoquée</span>}
                  </div>
                  <p className="text-muted-foreground mt-1 truncate text-sm">
                    {session.userAgent || 'Appareil non identifié'}
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    Dernière activité : {formatDateTime(session.lastSeenAt)} · Expire le{' '}
                    {formatDateTime(session.expiresAt)}
                    {session.ipAddress ? ` · IP ${session.ipAddress}` : ''}
                  </p>
                </div>
                {!session.isCurrent && !isRevoked && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={revokeSession.isPending}
                    aria-busy={revokeSession.isPending || undefined}
                    onClick={() => revokeSession.mutate({ id: session.id })}
                  >
                    {revokeSession.isPending && <Spinner size="sm" />}
                    Révoquer
                  </Button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {sessionsQuery.isError && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => void sessionsQuery.refetch()}
          className="gap-2"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Réessayer
        </Button>
      )}
    </section>
  );
}

export function AccountMfaPanel() {
  const factorsQuery = useMfaFactors();
  const revokeFactor = useRevokeMfaFactor();
  const factors = factorsQuery.data ?? [];
  const activeFactors = factors.filter((factor) => !factor.revokedAt);
  const pendingFactor = activeFactors.some((factor) => !factor.confirmedAt);
  const error = factorsQuery.error ?? revokeFactor.error;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          {activeFactors.length} facteur{activeFactors.length === 1 ? '' : 's'} actif
          {activeFactors.length === 1 ? '' : 's'}
        </p>
        <Button
          disabled={factorsQuery.isError || pendingFactor}
          render={<Link href="/me/security/mfa" />}
        >
          Configurer un facteur
        </Button>
      </div>
      {pendingFactor && (
        <p className="text-muted-foreground text-sm">
          Supprimez le facteur en attente avant de commencer une nouvelle configuration.
        </p>
      )}

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {getErrorMessage(error)}
        </p>
      )}

      {factorsQuery.isPending ? (
        <p className="text-muted-foreground text-sm">Chargement des facteurs…</p>
      ) : factorsQuery.isError ? null : activeFactors.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-5 text-sm">
          Aucun facteur d’authentification n’est configuré.
        </p>
      ) : (
        <div className="space-y-3">
          {activeFactors.map((factor) => (
            <article
              key={factor.id}
              className="bg-card flex flex-wrap items-center gap-4 rounded-lg border p-4"
            >
              <span className="bg-primary/10 text-primary inline-flex size-10 shrink-0 items-center justify-center rounded-lg">
                <ShieldCheck className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-medium">{factor.label || 'Application d’authentification'}</h2>
                <p className="text-muted-foreground mt-1 text-sm">
                  {factor.confirmedAt
                    ? `Confirmé le ${formatDateTime(factor.confirmedAt)}`
                    : 'Configuration en attente de confirmation'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={revokeFactor.isPending}
                aria-busy={revokeFactor.isPending || undefined}
                onClick={() => revokeFactor.mutate({ factorId: factor.id })}
              >
                {revokeFactor.isPending && <Spinner size="sm" />}
                Supprimer
              </Button>
            </article>
          ))}
        </div>
      )}

      {factorsQuery.isError && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => void factorsQuery.refetch()}
          className="gap-2"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Réessayer
        </Button>
      )}
    </section>
  );
}

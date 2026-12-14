/**
 * Rôle : écouter l'utilisation d'un lien de vérification sur un autre
 * appareil, en interrogeant l'API avec les watchIds courts de la demande.
 *
 * Le watchId ne donne accès qu'à un booléen; les codes OTP, reset tokens,
 * contacts et identifiants de compte ne sont jamais synchronisés.
 */
'use client';

import { useEffect, useRef } from 'react';

import { authApi } from '@/features/auth/api/api';

const POLL_INTERVAL_MS = 2500;
const WATCH_TTL_MS = 10 * 60_000;
const EMPTY_WATCH_IDS: string[] = [];

export interface UseVerificationLinkWatchOptions {
  /** UUID opaque renvoyé avec la demande de code. */
  watchId?: string;
  /** Plusieurs UUID, notamment email et téléphone après inscription. */
  watchIds?: string[];
  /** Échéance du challenge; arrête le polling après son expiration. */
  expiresAt?: string;
  /** Active l'écoute seulement lorsque l'écran OTP correspondant est monté. */
  enabled?: boolean;
  /** Appelé une seule fois après validation du lien par l'API. */
  onVerified: () => void;
}

/**
 * Écoute les liens associés à une demande, y compris les challenges email
 * et téléphone créés ensemble lors d'une inscription.
 *
 * Le polling est sérialisé (aucune requête concurrente) et arrêté dès que
 * le composant est démonté, qu'un lien est détecté ou que le challenge
 * expire. Si l'API ne fournit pas d'échéance, le suivi s'arrête après 10 min.
 */
export function useVerificationLinkWatch({
  watchId,
  watchIds = EMPTY_WATCH_IDS,
  expiresAt,
  enabled = true,
  onVerified,
}: UseVerificationLinkWatchOptions): void {
  const onVerifiedRef = useRef(onVerified);
  const watchIdsKey = watchIds.join('|');

  useEffect(() => {
    onVerifiedRef.current = onVerified;
  }, [onVerified]);

  useEffect(() => {
    const ids = [
      ...new Set([watchId, ...watchIdsKey.split('|')].filter((id): id is string => Boolean(id))),
    ];
    if (!enabled || ids.length === 0) return;
    const parsedExpiry = expiresAt ? Date.parse(expiresAt) : Number.NaN;
    const expiresAtMs = Number.isFinite(parsedExpiry) ? parsedExpiry : Date.now() + WATCH_TTL_MS;

    let active = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let hasLoggedError = false;

    const poll = async () => {
      if (Date.now() >= expiresAtMs) return;
      try {
        for (const id of ids) {
          const status = await authApi.verificationLinkStatus({ watchId: id });
          if (status.verified) {
            hasLoggedError = false;
            if (!active) return;
            active = false;
            onVerifiedRef.current();
            return;
          }
        }
        hasLoggedError = false;
      } catch (error) {
        if (!hasLoggedError) {
          console.warn('[use-verification-link-watch] polling failed', error);
          hasLoggedError = true;
        }
      }

      if (active) timeout = setTimeout(poll, POLL_INTERVAL_MS);
    };

    void poll();

    return () => {
      active = false;
      if (timeout) clearTimeout(timeout);
    };
  }, [enabled, expiresAt, watchId, watchIdsKey]);
}

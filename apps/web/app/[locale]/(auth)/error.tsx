'use client';

/**
 * Error boundary du groupe d'authentification; conserve l'écran d'erreur
 * localisé commun aux parcours publics et authentifiés.
 */
import LocaleError, { type LocaleErrorProps } from '../error';

/** Affiche le fallback commun en cas d'erreur dans un parcours d'auth. */
export default function AuthError(props: LocaleErrorProps) {
  return <LocaleError {...props} />;
}

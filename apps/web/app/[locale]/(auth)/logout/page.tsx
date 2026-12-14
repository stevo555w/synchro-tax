import { LogoutRedirect } from '@/features/auth/flows/logout-redirect';

/**
 * Rôle : Écran de transition après une déconnexion déclenchée dans
 * l'application. L'état est transmis en mémoire, jamais dans l'URL.
 */
export default function LogoutPage() {
  return <LogoutRedirect />;
}

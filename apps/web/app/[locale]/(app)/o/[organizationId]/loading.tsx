/** Chargement centré et localisé des contenus de l'espace organisationnel. */
import { LoadingState } from '@/components/layout/loading-state';

export default function OrganizationLoading() {
  return <LoadingState variant="centered" className="min-h-full flex-1" />;
}

/**
 * Route de consultation des comptes d'un plan comptable système.
 *
 * Next.js fournit les paramètres dynamiques sous forme de promesse; le
 * serveur les résout avant de transmettre le seul UUID requis au composant
 * interactif de liste.
 */
import { LedgerAccountsList } from '@/features/ledger/accounts/list';

/** Paramètres asynchrones du segment dynamique `plans/[planId]/accounts`. */
interface PlanLedgerAccountsRouteProps {
  /** Promesse du paramètre d'URL documentée par l'App Router Next.js. */
  params: Promise<{ planId: string }>;
}

/**
 * Affiche la liste des comptes de référence filtrée par plan.
 *
 * @param props Paramètres asynchrones de la route.
 * @returns Page de consultation des comptes du plan sélectionné.
 */
export default async function PlanLedgerAccountsRoute({
  params,
}: PlanLedgerAccountsRouteProps): Promise<React.JSX.Element> {
  const { planId } = await params;
  return <LedgerAccountsList key={planId} scope="platform" planId={planId} />;
}

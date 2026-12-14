/**
 * Route de consultation des comptes globaux des plans comptables.
 *
 * La protection `platform.manage_references` est appliquée par le layout
 * adjacent; les contrôleurs API vérifient également la permission.
 */
import { LedgerAccountsList } from '@/features/ledger/accounts/list';

/** Affiche les comptes de tous les plans comptables système. */
export default function PlatformLedgerAccountsRoute(): React.JSX.Element {
  return <LedgerAccountsList scope="platform" />;
}

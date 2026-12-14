/**
 * Liste les comptes du plan comptable courant de l'organisation active.
 *
 * Le layout parent contrôle `accounting.read`; la feature partagée charge
 * le plan courant et transmet les queries organisationnelles à l'API Ledger.
 */
import { LedgerAccountsList } from '@/features/ledger/accounts/list';

/** Page organisationnelle des comptes du grand livre. */
export default function OrganizationLedgerAccountsRoute(): React.JSX.Element {
  return <LedgerAccountsList scope="organization" />;
}

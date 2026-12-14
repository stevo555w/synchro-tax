/**
 * Redirige une ancienne URL de détail vers l’overlay canonique Tax.
 *
 * @param props Paramètres asynchrones du segment, dont le locale et l’UUID.
 * @returns La fonction `redirect` termine le rendu vers la fiche partagée.
 */
import { redirect } from 'next/navigation';

import { adminPaths, overlayPath } from '@/lib/constants/routes';

/** Conserve les liens directs historiques tout en centralisant la fiche. */
export default async function TaxRuleDetailRoute({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  redirect(`/${locale}${overlayPath(adminPaths.taxRules, { mode: 'view', id })}`);
}

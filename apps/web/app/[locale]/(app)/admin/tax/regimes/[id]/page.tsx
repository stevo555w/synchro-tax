/**
 * Redirige l’ancienne URL détail vers la fiche de régime du registre Tax.
 *
 * @param props Paramètres asynchrones contenant la locale et l’UUID.
 * @returns Redirection localisée vers l’overlay de détail.
 */
import { redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

export default async function TaxRegimeLegacyDetailPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { id, locale } = await params;
  redirect({ href: overlayPath(adminPaths.taxRegimes, { mode: 'view', id }), locale });
}

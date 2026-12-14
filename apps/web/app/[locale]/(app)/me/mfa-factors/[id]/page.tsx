import type { MfaFactorsControllerListResponse } from '@workspace/contracts';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';
import { revokeOwnMfaFactor } from '../actions';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function MfaFactorDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  await requireSession(locale);
  const [t, factors] = await Promise.all([
    getTranslations('navigation.sidebar'),
    serverHttp.get<MfaFactorsControllerListResponse>('/v1/me/mfa/factors', {
      locale: locale as Locale,
      query: { includeRevoked: true },
    }),
  ]);
  const factor = factors.find((item) => item.id === id);
  if (!factor) notFound();

  const status = factor.revokedAt ? 'Révoqué' : factor.confirmedAt ? 'Actif' : 'À confirmer';
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-5 sm:p-8">
      <header>
        <Link
          className="text-primary text-sm underline-offset-4 hover:underline"
          href="/me/mfa-factors"
        >
          {t('mfaFactors')}
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">
          {factor.label || 'Facteur d’authentification'}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {factor.kind.toUpperCase()} · {status}
        </p>
      </header>
      <section className="bg-card space-y-3 rounded-xl border p-5">
        <p className="text-sm">Créé : {new Date(factor.createdAt).toLocaleString(locale)}</p>
        {factor.confirmedAt && (
          <p className="text-sm">
            Confirmé : {new Date(factor.confirmedAt).toLocaleString(locale)}
          </p>
        )}
        {factor.lastUsedAt && (
          <p className="text-sm">
            Dernière utilisation : {new Date(factor.lastUsedAt).toLocaleString(locale)}
          </p>
        )}
        {factor.revokedAt && (
          <p className="text-sm">Révoqué : {new Date(factor.revokedAt).toLocaleString(locale)}</p>
        )}
        {!factor.revokedAt && (
          <form action={revokeOwnMfaFactor}>
            <input type="hidden" name="factorId" value={factor.id} />
            <input type="hidden" name="locale" value={locale} />
            <button className="hover:bg-muted rounded-md border px-3 py-2 text-sm" type="submit">
              Révoquer ce facteur
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

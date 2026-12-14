import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import type { Locale } from '@/i18n/routing';
import { formatDate, formatDateTime } from '@/lib/format/date';
import { requireSession } from '@/lib/auth/session';

export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { user } = await requireSession(locale);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Compte personnel"
        title="Profil utilisateur"
        description="Informations de profil vérifiées depuis votre compte."
      />
      <section className="bg-card grid gap-5 rounded-lg border p-5 sm:grid-cols-2">
        <div>
          <p className="text-muted-foreground text-sm">Nom complet</p>
          <p className="mt-1 font-medium">{user.fullName}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">Adresse e-mail</p>
          <p className="mt-1 font-medium">{user.email ?? 'Non renseignée'}</p>
          <p className="text-muted-foreground mt-1 text-xs">
            {user.emailVerifiedAt ? 'Vérifiée' : 'Non vérifiée'}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">Téléphone</p>
          <p className="mt-1 font-medium">{user.phoneE164 ?? 'Non renseigné'}</p>
          <p className="text-muted-foreground mt-1 text-xs">
            {user.phoneVerifiedAt ? 'Vérifié' : 'Non vérifié'}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">Langue</p>
          <p className="mt-1 font-medium">{user.locale}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">Compte créé le</p>
          <p className="mt-1 font-medium">{formatDate(user.createdAt, locale as Locale)}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">Dernière connexion</p>
          <p className="mt-1 font-medium">
            {user.lastLoginAt ? formatDateTime(user.lastLoginAt, locale as Locale) : '—'}
          </p>
        </div>
      </section>
    </PageContainer>
  );
}

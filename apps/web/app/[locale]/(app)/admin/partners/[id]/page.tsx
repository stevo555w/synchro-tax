'use client';

import { use } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { useMyPlatformPermissions } from '@/features/auth/hooks/me/use-permissions';
import {
  appPartnersApi,
  type AppPartnerAdminApplication,
  type AppPartnerReviewDecision,
} from '@/features/app-partners/api';
import { adminPaths } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';

export default function AdminPartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const client = useQueryClient();
  const partner = useQuery({
    queryKey: ['platform', 'app-partners', id],
    queryFn: () => appPartnersApi.getAdmin(id),
  });
  const apps = useQuery({
    queryKey: ['platform', 'app-partners', id, 'apps'],
    queryFn: () => appPartnersApi.listAdminApps(id),
  });
  const invitationDelivery = useQuery({
    queryKey: ['platform', 'app-partners', id, 'invitation-delivery'],
    queryFn: () => appPartnersApi.invitationDelivery(id),
    enabled: Boolean(partner.data?.account_user_id) && partner.data?.status !== 'active',
    refetchInterval: (query) => (query.state.data?.status === 'queued' ? 3000 : false),
  });
  const permissions = useMyPlatformPermissions();
  const canReview =
    permissions.data?.permissions.includes(PERMISSION.PLATFORM_REVIEW_APPS) ?? false;
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['platform', 'app-partners'] }),
      client.invalidateQueries({ queryKey: ['platform', 'app-partners', id] }),
      client.invalidateQueries({ queryKey: ['platform', 'app-partners', id, 'apps'] }),
    ]);
  };
  const invite = useMutation({ mutationFn: () => appPartnersApi.invite(id), onSuccess: refresh });
  const activate = useMutation({
    mutationFn: () => appPartnersApi.activate(id),
    onSuccess: refresh,
  });
  const suspend = useMutation({ mutationFn: () => appPartnersApi.suspend(id), onSuccess: refresh });
  const review = useMutation({
    mutationFn: ({ appId, decision }: { appId: string; decision: AppPartnerReviewDecision }) =>
      appPartnersApi.reviewAdminApp(id, appId, decision),
    onSuccess: refresh,
  });

  if (partner.isPending)
    return (
      <PageContainer size="wide">
        <p className="text-muted-foreground rounded-xl border p-6 text-sm">
          Chargement de la fiche…
        </p>
      </PageContainer>
    );
  if (partner.isError)
    return (
      <PageContainer size="wide">
        <section className="border-destructive/30 rounded-xl border p-6" role="alert">
          <p>{errorMessage(partner.error)}</p>
          <button className="mt-3 underline" onClick={() => void partner.refetch()} type="button">
            Réessayer
          </button>
        </section>
      </PageContainer>
    );

  const canActivate = partner.data.status !== 'active';
  const pendingAction = invite.isPending || activate.isPending || suspend.isPending;

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Administration · App Platform"
        title={partner.data.company_name}
        description="Fiche éditeur, état du compte et applications rattachées."
        actions={
          <Link
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
            href={adminPaths.appPartners}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Annuaire
          </Link>
        }
      />

      <section className="bg-card rounded-xl border p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Profil éditeur</h2>
            <p className="mt-2 text-sm">
              {partner.data.contact_name} ·{' '}
              <a className="text-primary underline" href={`mailto:${partner.data.contact_email}`}>
                {partner.data.contact_email}
              </a>
            </p>
            {partner.data.website_url && (
              <a
                className="text-primary mt-1 inline-flex items-center gap-1 text-sm underline"
                href={partner.data.website_url}
                target="_blank"
                rel="noreferrer"
              >
                {partner.data.website_url}
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            )}
            <p className="text-muted-foreground mt-2 text-xs">
              Compte lié :{' '}
              {partner.data.account_email ??
                (partner.data.eligible_for_activation
                  ? 'Prêt pour activation'
                  : 'À créer ou confirmer')}{' '}
              · Créé le {formatDate(partner.data.created_at)}
            </p>
          </div>
          <span
            className={`rounded-full border px-3 py-1.5 text-sm ${partner.data.status === 'active' ? 'border-emerald-600/30 text-emerald-700 dark:text-emerald-300' : partner.data.status === 'pending' ? 'border-amber-500/40 text-amber-700 dark:text-amber-300' : 'border-destructive/40 text-destructive'}`}
          >
            {partnerStatus(partner.data.status)}
          </span>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
          {canActivate ? (
            <>
              <button
                className="rounded-md border px-3 py-2 text-sm disabled:opacity-50"
                disabled={pendingAction}
                onClick={() => invite.mutate()}
                type="button"
              >
                {partner.data.account_user_id
                  ? 'Renvoyer le lien sécurisé'
                  : 'Créer le compte et envoyer le lien'}
              </button>
              <button
                className="bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm disabled:opacity-50"
                disabled={pendingAction || !partner.data.eligible_for_activation}
                onClick={() => activate.mutate()}
                title={
                  partner.data.eligible_for_activation
                    ? undefined
                    : 'Le compte doit être actif, son e-mail confirmé et son mot de passe défini.'
                }
                type="button"
              >
                Activer le partenaire
              </button>
            </>
          ) : (
            <button
              className="border-destructive/40 text-destructive rounded-md border px-3 py-2 text-sm disabled:opacity-50"
              disabled={pendingAction}
              onClick={() => suspend.mutate()}
              type="button"
            >
              Suspendre le partenaire
            </button>
          )}
          {pendingAction && (
            <span className="text-muted-foreground self-center text-sm">Mise à jour…</span>
          )}
        </div>
        {(invite.isError || activate.isError || suspend.isError) && (
          <p className="text-destructive mt-3 text-sm" role="alert">
            {errorMessage(invite.error ?? activate.error ?? suspend.error)}
          </p>
        )}
        {(invite.isSuccess || invitationDelivery.data) && (
          <InvitationDeliveryNotice
            status={
              invitationDelivery.data?.status ??
              invite.data?.invitationDelivery.status ??
              'unavailable'
            }
            message={invitationDelivery.data?.message ?? invite.data?.invitationDelivery.message}
          />
        )}
        {invitationDelivery.isError && (
          <p className="text-destructive mt-3 text-sm" role="alert">
            Impossible de vérifier la livraison de l’invitation :{' '}
            {errorMessage(invitationDelivery.error)}
          </p>
        )}
        {activate.isSuccess && (
          <EmailDeliveryNotice
            delivery={activate.data.notification}
            sentText="Partenaire activé et email de confirmation transmis au fournisseur."
            failedText="Le partenaire est activé, mais l’email de confirmation n’a pas été livré. Vérifiez le service email. Référence : "
          />
        )}
      </section>

      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Applications éditeur</h2>
            <p className="text-muted-foreground text-sm">
              Les actions de revue modifient l’état de la fiche conformément aux transitions en
              base.
            </p>
          </div>
          {!canReview && (
            <p className="text-muted-foreground text-xs">
              Votre rôle permet la gestion des partenaires, mais pas la revue des applications.
            </p>
          )}
        </div>
        {apps.isPending ? (
          <p className="text-muted-foreground rounded-xl border p-5 text-sm">
            Chargement des applications…
          </p>
        ) : apps.isError ? (
          <section className="border-destructive/30 rounded-xl border p-5" role="alert">
            <p>{errorMessage(apps.error)}</p>
            <button className="mt-3 underline" onClick={() => void apps.refetch()} type="button">
              Réessayer
            </button>
          </section>
        ) : apps.data.length === 0 ? (
          <p className="text-muted-foreground rounded-xl border border-dashed p-7 text-center text-sm">
            Aucune application n’est rattachée à ce profil éditeur.
          </p>
        ) : (
          apps.data.map((app) => (
            <AdminAppReviewCard
              key={app.id}
              app={app}
              partnerActive={partner.data.status === 'active'}
              canReview={canReview}
              pending={review.isPending}
              onReview={(decision) => review.mutate({ appId: app.id, decision })}
            />
          ))
        )}
        {review.isError && (
          <p className="text-destructive text-sm" role="alert">
            {errorMessage(review.error)}
          </p>
        )}
        {review.isSuccess && (
          <EmailDeliveryNotice
            delivery={review.data.emailDelivery}
            sentText="Décision enregistrée et email de statut transmis au fournisseur."
            failedText="Décision enregistrée, mais l’email de statut n’a pas été livré. Vérifiez le service email. Référence : "
          />
        )}
      </section>
    </PageContainer>
  );
}

function AdminAppReviewCard({
  app,
  partnerActive,
  canReview,
  pending,
  onReview,
}: {
  app: AppPartnerAdminApplication;
  partnerActive: boolean;
  canReview: boolean;
  pending: boolean;
  onReview: (decision: AppPartnerReviewDecision) => void;
}) {
  const canPublish =
    partnerActive &&
    !!app.privacy_policy_url &&
    app.versions.some((version) => version.status === 'published');
  return (
    <article className="bg-card rounded-xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{app.name}</h3>
          <p className="text-muted-foreground mt-1 text-xs">
            {app.code} · {app.kind} · {app.visibility}
          </p>
        </div>
        <span className="rounded-full border px-2.5 py-1 text-xs">{appStatus(app.status)}</span>
      </div>
      <p className="text-muted-foreground mt-3 text-sm">{app.summary}</p>
      {app.description && <p className="mt-2 whitespace-pre-wrap text-sm">{app.description}</p>}
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <Info
          label="Politique de confidentialité"
          value={app.privacy_policy_url ?? 'Non renseignée'}
        />
        <Info
          label="Revue enregistrée"
          value={app.reviewed_at ? formatDate(app.reviewed_at) : 'Aucune'}
        />
      </dl>
      {app.versions.length > 0 && (
        <div className="mt-4 border-t pt-4">
          <p className="text-sm font-medium">Versions et portées demandées</p>
          <ul className="mt-2 space-y-2">
            {app.versions.map((version) => (
              <li key={version.id} className="text-muted-foreground text-xs">
                v{version.version} · {version.status} ·{' '}
                {version.requested_scopes.length
                  ? version.requested_scopes.join(', ')
                  : 'Aucune portée'}
              </li>
            ))}
          </ul>
        </div>
      )}
      {app.status === 'in_review' && canReview && (
        <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
          <button
            className="bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm disabled:opacity-50"
            disabled={pending || !canPublish}
            onClick={() => onReview('approve')}
            title={
              !partnerActive
                ? 'Le partenaire doit être actif.'
                : !app.privacy_policy_url
                  ? 'La fiche doit avoir une politique de confidentialité HTTPS.'
                  : !app.versions.some((version) => version.status === 'published')
                    ? 'Une version publiée est requise.'
                    : undefined
            }
            type="button"
          >
            Approuver et publier
          </button>
          <button
            className="rounded-md border px-3 py-2 text-sm disabled:opacity-50"
            disabled={pending || !partnerActive}
            onClick={() => onReview('return_to_draft')}
            type="button"
          >
            Renvoyer au brouillon
          </button>
        </div>
      )}
      {app.status === 'in_review' && !canReview && (
        <p className="text-muted-foreground mt-4 text-sm">
          Revue indisponible pour votre permission actuelle.
        </p>
      )}
      {app.status === 'in_review' && canReview && !partnerActive && (
        <p className="text-muted-foreground mt-3 text-xs">
          La revue est indisponible tant que le profil partenaire est suspendu ou en attente.
        </p>
      )}
      {app.status === 'in_review' && canReview && partnerActive && !canPublish && (
        <p className="text-muted-foreground mt-3 text-xs">
          La publication nécessite une politique HTTPS et au moins une version déjà publiée.
        </p>
      )}
      <p className="text-muted-foreground mt-3 text-xs">
        Le modèle ne stocke pas de statut « refusé » ni de commentaire de revue. Le renvoi à
        l’éditeur remet la fiche en brouillon.
      </p>
    </article>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-all font-medium">{value}</dd>
    </div>
  );
}
function InvitationDeliveryNotice({ status, message }: { status: string; message?: string }) {
  if (status === 'failed')
    return (
      <p className="text-destructive mt-3 text-sm" role="alert">
        {message ?? 'Échec de livraison de l’invitation. Vérifiez le service email et réessayez.'}
      </p>
    );
  if (status === 'queued')
    return (
      <p className="mt-3 text-sm text-amber-700" role="status">
        Invitation en attente d’envoi par le service email…
      </p>
    );
  if (status === 'sent')
    return (
      <p className="mt-3 text-sm text-emerald-700" role="status">
        Le fournisseur email a accepté l’invitation. Le contact doit encore confirmer son adresse.
      </p>
    );
  if (status === 'verified')
    return (
      <p className="mt-3 text-sm text-emerald-700" role="status">
        Adresse confirmée et mot de passe défini. Le partenaire peut être activé.
      </p>
    );
  if (status === 'not_started')
    return (
      <p className="text-muted-foreground mt-3 text-sm" role="status">
        Aucune invitation n’a encore été envoyée.
      </p>
    );
  return (
    <p className="text-muted-foreground mt-3 text-sm" role="status">
      État de livraison indisponible. Envoyez ou renvoyez l’invitation pour créer une demande de
      vérification.
    </p>
  );
}
function EmailDeliveryNotice({
  delivery,
  sentText,
  failedText,
}: {
  delivery: { status: 'sent' | 'failed' | 'skipped'; correlationId?: string };
  sentText: string;
  failedText: string;
}) {
  if (delivery.status === 'skipped') return null;
  if (delivery.status === 'failed')
    return (
      <p className="text-destructive mt-3 text-sm" role="alert">
        {failedText}
        {delivery.correlationId ?? 'indisponible'}
      </p>
    );
  return (
    <p className="mt-3 text-sm text-emerald-700" role="status">
      {sentText}
    </p>
  );
}
function partnerStatus(status: string): string {
  return status === 'active' ? 'Actif' : status === 'pending' ? 'En attente' : 'Suspendu';
}
function appStatus(status: string): string {
  return (
    (
      {
        draft: 'Brouillon',
        in_review: 'En revue',
        published: 'Publié',
        suspended: 'Suspendu',
        retired: 'Retiré',
      } as Record<string, string>
    )[status] ?? status
  );
}
function formatDate(value: string): string {
  return new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(value),
  );
}
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}

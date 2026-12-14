'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Globe2,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  UserRound,
} from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { getErrorCorrelationId, getErrorMessage } from '@/lib/api/errors';
import { appPartnersApi, type AppPartner } from '@/features/app-partners/api';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@workspace/ui/components/card';
import { Input } from '@workspace/ui/components/input';
import { toast } from '@workspace/ui/components/toast';

const queryKey = ['platform', 'app-partners'] as const;

export default function AppPartnersAdminPage() {
  const queryClient = useQueryClient();
  const partners = useQuery({ queryKey, queryFn: appPartnersApi.list });
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [partnerToDelete, setPartnerToDelete] = useState<AppPartner | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const create = useMutation({
    mutationFn: appPartnersApi.create,
    onSuccess: async () => {
      setCompanyName('');
      setContactName('');
      setContactEmail('');
      setWebsiteUrl('');
      toast.add({ type: 'success', description: 'Profil partenaire créé.' });
      await refresh();
    },
    onError: (error) =>
      toast.add({
        type: 'error',
        description: `Échec de la création du profil : ${errorMessage(error)}`,
      }),
  });
  const activate = useMutation({
    mutationFn: appPartnersApi.activate,
    onSuccess: async (result) => {
      const { notification } = result;
      if (notification.status === 'failed') {
        toast.add({
          type: 'error',
          description: `Partenaire activé, mais l’e-mail de confirmation n’a pas été livré. Référence : ${notification.correlationId ?? 'indisponible'}`,
        });
      } else {
        toast.add({
          type: 'success',
          description:
            notification.status === 'skipped'
              ? 'Partenaire activé.'
              : 'Partenaire activé et e-mail de confirmation transmis au fournisseur.',
        });
      }
      await refresh();
    },
    onError: (error) =>
      toast.add({
        type: 'error',
        description: `Échec de l’activation : ${errorMessage(error)}`,
      }),
  });
  const suspend = useMutation({
    mutationFn: appPartnersApi.suspend,
    onSuccess: async () => {
      toast.add({ type: 'success', description: 'Partenaire suspendu.' });
      await refresh();
    },
    onError: (error) =>
      toast.add({
        type: 'error',
        description: `Échec de la suspension : ${errorMessage(error)}`,
      }),
  });
  const deletePartner = useMutation({
    mutationFn: appPartnersApi.deletePending,
    onSuccess: async (result) => {
      toast.add({
        type: result.accountDeleted ? 'success' : 'info',
        description: result.accountDeleted
          ? 'Profil partenaire et compte d’invitation supprimés.'
          : partnerToDelete?.account_user_id
            ? 'Profil partenaire supprimé. Le compte utilisateur lié a été conservé.'
            : 'Profil partenaire supprimé.',
      });
      setPartnerToDelete(null);
      await refresh();
    },
    onError: (error) =>
      toast.add({
        type: 'error',
        description: `Échec de la suppression : ${errorMessage(error)}`,
      }),
  });
  const invite = useMutation({
    mutationFn: appPartnersApi.invite,
    onSuccess: async (result) => {
      const status = result.invitationDelivery.status;
      const description =
        result.invitationDelivery.message ??
        (status === 'queued'
          ? 'Invitation en attente d’envoi par le service email.'
          : status === 'sent'
            ? 'Le fournisseur email a accepté l’invitation. Le contact doit confirmer son adresse.'
            : status === 'verified'
              ? 'Adresse confirmée et mot de passe défini. Le partenaire peut être activé.'
              : 'Demande d’invitation traitée. Consultez la fiche pour vérifier son état.');
      toast.add({
        type: status === 'failed' ? 'error' : status === 'queued' ? 'info' : 'success',
        description,
      });
      await refresh();
    },
    onError: (error) =>
      toast.add({
        type: 'error',
        description: `Échec de l’envoi de l’invitation : ${errorMessage(error)}`,
      }),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate({
      companyName: companyName.trim(),
      contactName: contactName.trim(),
      contactEmail: contactEmail.trim().toLowerCase(),
      ...(websiteUrl.trim() ? { websiteUrl: websiteUrl.trim() } : {}),
    });
  };

  const totalCount = partners.data?.length ?? 0;
  const pendingCount = partners.data?.filter((partner) => partner.status === 'pending').length ?? 0;
  const activeCount = partners.data?.filter((partner) => partner.status === 'active').length ?? 0;

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Administration · App Platform"
        title="Partenaires éditeurs"
        description="Préparez les profils éditeurs. L’envoi crée ou associe le compte sans mot de passe ; l’éditeur confirme son adresse et définit lui-même son mot de passe depuis un lien sécurisé."
        actions={
          <Button
            disabled={partners.isFetching}
            onClick={() => void partners.refetch()}
            type="button"
            variant="outline"
          >
            <RefreshCw className={partners.isFetching ? 'animate-spin' : undefined} />
            Actualiser
          </Button>
        }
      />

      <section aria-label="Résumé des partenaires" className="mb-6 grid gap-3 sm:grid-cols-3">
        <MetricCard icon={<Building2 />} label="Profils enregistrés" value={totalCount} />
        <MetricCard icon={<Clock3 />} label="En attente" value={pendingCount} tone="amber" />
        <MetricCard icon={<CheckCircle2 />} label="Actifs" value={activeCount} tone="green" />
      </section>

      <Card className="border-border/70 mb-8 overflow-hidden shadow-sm">
        <CardHeader className="bg-muted/20 border-b p-5">
          <div className="flex items-start gap-3">
            <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
              <Plus className="size-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-lg">Ajouter un éditeur</CardTitle>
              <CardDescription className="mt-1 max-w-3xl">
                Ce profil est indépendant des dossiers fiscaux. L’éditeur recevra un lien sécurisé
                pour confirmer son adresse et définir son mot de passe.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-5">
          <form className="grid gap-5 md:grid-cols-2" onSubmit={submit}>
            <label className="grid gap-2 text-sm font-medium">
              Nom de l’entreprise <span className="sr-only">(obligatoire)</span>
              <Input
                autoComplete="organization"
                maxLength={160}
                minLength={2}
                onChange={(event) => setCompanyName(event.target.value)}
                placeholder="Ex. Société de services numériques"
                required
                value={companyName}
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              E-mail de contact
              <Input
                autoComplete="email"
                onChange={(event) => setContactEmail(event.target.value)}
                placeholder="contact@entreprise.com"
                required
                type="email"
                value={contactEmail}
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Nom du contact
              <Input
                autoComplete="name"
                maxLength={160}
                minLength={2}
                onChange={(event) => setContactName(event.target.value)}
                placeholder="Prénom et nom"
                required
                value={contactName}
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Site web{' '}
              <span className="text-muted-foreground font-normal">(facultatif, HTTPS)</span>
              <Input
                onChange={(event) => setWebsiteUrl(event.target.value)}
                placeholder="https://exemple.com"
                type="url"
                value={websiteUrl}
              />
            </label>
            <div className="flex flex-col-reverse gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between md:col-span-2">
              <p className="text-muted-foreground text-xs">
                Aucun mot de passe n’est créé ni transmis par l’administration.
              </p>
              <Button disabled={create.isPending} size="lg" type="submit">
                {create.isPending ? 'Enregistrement…' : 'Créer le profil en attente'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Éditeurs enregistrés</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Consultez les profils et gérez leur accès à la plateforme.
            </p>
          </div>
          {!partners.isPending && !partners.isError && (
            <Badge variant="outline">
              {totalCount} profil{totalCount === 1 ? '' : 's'}
            </Badge>
          )}
        </div>
        {partners.isError ? (
          <Card className="border-destructive/30">
            <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-destructive text-sm" role="alert">
                {errorMessage(partners.error)}
              </p>
              <Button onClick={() => void partners.refetch()} type="button" variant="outline">
                Réessayer
              </Button>
            </CardContent>
          </Card>
        ) : partners.isPending ? (
          <div
            className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
            aria-label="Chargement des partenaires"
          >
            {[0, 1, 2].map((item) => (
              <Card className="animate-pulse" key={item}>
                <CardContent className="space-y-4 p-5">
                  <div className="bg-muted h-5 w-2/3 rounded" />
                  <div className="bg-muted h-4 w-1/2 rounded" />
                  <div className="bg-muted h-16 rounded" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : partners.data.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center px-6 py-12 text-center">
              <div className="bg-muted text-muted-foreground mb-4 flex size-12 items-center justify-center rounded-full">
                <Building2 className="size-6" aria-hidden="true" />
              </div>
              <p className="font-medium">Aucun partenaire éditeur pour le moment</p>
              <p className="text-muted-foreground mt-1 max-w-md text-sm">
                Créez un profil avec le formulaire ci-dessus pour commencer l’invitation.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {partners.data.map((partner) => (
              <PartnerCard
                key={partner.id}
                partner={partner}
                onInvite={() => invite.mutate(partner.id)}
                onActivate={() => activate.mutate(partner.id)}
                onSuspend={() => suspend.mutate(partner.id)}
                onDelete={() => {
                  deletePartner.reset();
                  setPartnerToDelete(partner);
                }}
                canDelete={partner.can_delete === true}
                pending={
                  activate.isPending ||
                  suspend.isPending ||
                  invite.isPending ||
                  deletePartner.isPending
                }
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={partnerToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deletePartner.isPending) setPartnerToDelete(null);
        }}
        onConfirm={() => {
          if (partnerToDelete) deletePartner.mutate(partnerToDelete.id);
        }}
        isPending={deletePartner.isPending}
        title="Supprimer ce profil partenaire ?"
        description="Cette action est irréversible. Les profils ayant déjà une fiche application ne peuvent pas être supprimés."
        confirmLabel="Supprimer"
        variant="destructive"
      >
        {partnerToDelete && (
          <div className="space-y-2 text-sm">
            <p className="font-medium">
              {partnerToDelete.company_name} · {partnerToDelete.contact_email}
            </p>
            <p className="text-muted-foreground">
              Le compte lié sera supprimé seulement s’il a été créé par cette invitation et reste
              non vérifié, sans mot de passe. Sinon, il sera conservé.
            </p>
            {deletePartner.isError && (
              <p className="text-destructive" role="alert">
                {errorMessage(deletePartner.error)}
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}

function PartnerCard({
  partner,
  onInvite,
  onActivate,
  onSuspend,
  onDelete,
  canDelete,
  pending,
}: {
  partner: AppPartner;
  onInvite: () => void;
  onActivate: () => void;
  onSuspend: () => void;
  onDelete: () => void;
  canDelete: boolean;
  pending: boolean;
}) {
  const canActivate = partner.status === 'pending' || partner.status === 'suspended';
  const statusLabel =
    partner.status === 'pending'
      ? 'En attente'
      : partner.status === 'active'
        ? 'Actif'
        : 'Suspendu';
  const statusStyle =
    partner.status === 'pending'
      ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
      : partner.status === 'active'
        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        : 'border-destructive/30 bg-destructive/10 text-destructive';

  return (
    <Card className="border-border/70 flex h-full flex-col overflow-hidden shadow-sm transition-shadow hover:shadow-md">
      <CardHeader className="gap-3 px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
              <Building2 className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <CardTitle className="truncate text-base" title={partner.company_name}>
                {partner.company_name}
              </CardTitle>
              <CardDescription className="mt-1 flex items-center gap-1.5">
                <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{partner.contact_name}</span>
              </CardDescription>
            </div>
          </div>
          <Badge className={statusStyle} variant="outline">
            {statusLabel}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-3 px-4 pb-4">
        <div className="flex min-w-0 items-start gap-2 text-sm">
          <Mail className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="truncate" title={partner.contact_email}>
            {partner.contact_email}
          </span>
        </div>
        <div className="flex items-start gap-2 text-sm">
          <ShieldCheck
            className="text-muted-foreground mt-0.5 size-4 shrink-0"
            aria-hidden="true"
          />
          <span className="text-muted-foreground">
            {partner.account_email ??
              (partner.eligible_for_activation ? 'Compte prêt' : 'Compte à créer ou confirmer')}
          </span>
        </div>
        {partner.website_url && (
          <div className="flex min-w-0 items-start gap-2 text-sm">
            <Globe2 className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <a
              className="text-primary truncate hover:underline"
              href={partner.website_url}
              rel="noreferrer"
              target="_blank"
            >
              {partner.website_url}
            </a>
          </div>
        )}
        <div className="text-muted-foreground flex items-center gap-2 border-t pt-3 text-xs">
          <CalendarDays className="size-3.5" aria-hidden="true" />
          Créé le{' '}
          {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(
            new Date(partner.created_at),
          )}
        </div>
      </CardContent>
      <CardFooter className="bg-muted/10 flex flex-wrap gap-2 border-t px-4 py-3">
        <Button
          className="flex-1 sm:flex-none"
          render={<Link href={adminPaths.appPartnerDetail(partner.id)} />}
          size="sm"
          variant="outline"
        >
          Fiche <ArrowUpRight aria-hidden="true" />
        </Button>
        {canActivate ? (
          <>
            <Button disabled={pending} onClick={onInvite} size="sm" type="button" variant="outline">
              <Send aria-hidden="true" />
              {partner.account_user_id ? 'Renvoyer le lien' : 'Inviter'}
            </Button>
            <Button
              disabled={pending || !partner.eligible_for_activation}
              onClick={onActivate}
              size="sm"
              title={
                partner.eligible_for_activation
                  ? undefined
                  : 'Le compte doit être actif, son e-mail confirmé et son mot de passe défini.'
              }
              type="button"
            >
              Activer
            </Button>
          </>
        ) : (
          <Button
            disabled={pending}
            onClick={onSuspend}
            size="sm"
            type="button"
            variant="destructive"
          >
            Suspendre
          </Button>
        )}
        {canDelete && (
          <Button
            aria-label={`Supprimer le profil partenaire ${partner.company_name}`}
            className="ml-auto"
            disabled={pending}
            onClick={onDelete}
            size="icon"
            title="Supprimer le profil en attente"
            type="button"
            variant="destructive"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

function MetricCard({
  icon,
  label,
  value,
  tone = 'blue',
}: {
  icon: ReactNode;
  label: string;
  value: number;
  tone?: 'blue' | 'amber' | 'green';
}) {
  const iconStyle =
    tone === 'amber'
      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
      : tone === 'green'
        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        : 'bg-primary/10 text-primary';

  return (
    <Card className="border-border/70 shadow-sm">
      <CardContent className="flex items-center gap-4 p-4">
        <div className={`flex size-10 items-center justify-center rounded-xl ${iconStyle}`}>
          {icon}
        </div>
        <div>
          <p className="text-2xl font-semibold leading-none">{value}</p>
          <p className="text-muted-foreground mt-1.5 text-xs">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function errorMessage(error: unknown): string {
  const message = getErrorMessage(error);
  const correlationId = getErrorCorrelationId(error);
  return correlationId ? `${message} · Référence : ${correlationId}` : message;
}

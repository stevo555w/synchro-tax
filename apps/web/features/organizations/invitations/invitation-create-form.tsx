'use client';

import { useMemo, useState, type FormEvent } from 'react';
import type {
  InvitationsControllerCreateBody,
  InvitationsControllerCreateResponse,
} from '@workspace/contracts';
import { CopyButton } from '@/components/common/copy-button';
import { useSystemRoles } from '@/features/access/hooks';
import { useCreateOrganizationInvitation } from '@/features/organizations/hooks/use-organization-invitations';
import { useOrganizationRoles } from '@/features/organizations/hooks/use-organization-roles';
import { getErrorMessage, toApiError } from '@/lib/api/errors';

export function InvitationCreateForm({ organizationId }: { organizationId: string }) {
  const systemRoles = useSystemRoles();
  const organizationRoles = useOrganizationRoles(organizationId, { limit: 200 });
  const [kind, setKind] = useState<InvitationsControllerCreateBody['invitationKind']>('staff');
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [created, setCreated] = useState<InvitationsControllerCreateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const createInvitation = useCreateOrganizationInvitation({
    onSuccess: (response) => {
      setCreated(response);
      setError(null);
    },
  });

  const roles = useMemo(() => {
    const system = (systemRoles.data ?? []).filter((role) => role.scopeKind === 'organization');
    const custom = organizationRoles.data?.items ?? [];
    return [...system, ...custom].filter(
      (role, index, all) => all.findIndex((item) => item.id === role.id) === index,
    );
  }, [organizationRoles.data, systemRoles.data]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreated(null);
    setError(null);
    try {
      const body: InvitationsControllerCreateBody = {
        invitationKind: kind,
        inviteeEmail: email.trim().toLowerCase(),
        expiresInSeconds: 7 * 24 * 60 * 60,
        ...(kind === 'staff' ? { roleId } : {}),
      };
      await createInvitation.mutateAsync({ organizationId, body });
    } catch (cause) {
      setError(getErrorMessage(toApiError(cause)));
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="bg-card space-y-4 rounded-xl border p-5">
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">Type d’accès</span>
          <select
            className="bg-background w-full rounded-md border px-3 py-2.5"
            value={kind}
            onChange={(event) => setKind(event.target.value as typeof kind)}
          >
            <option value="staff">Membre du personnel</option>
            <option value="customer">Client</option>
            <option value="supplier">Fournisseur</option>
          </select>
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">Adresse e-mail</span>
          <input
            autoComplete="email"
            className="bg-background w-full rounded-md border px-3 py-2.5"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        {kind === 'staff' && (
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Rôle à attribuer</span>
            <select
              className="bg-background w-full rounded-md border px-3 py-2.5"
              required
              value={roleId}
              onChange={(event) => setRoleId(event.target.value)}
              disabled={systemRoles.isPending || organizationRoles.isPending || roles.length === 0}
            >
              <option value="">Sélectionner un rôle</option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.label} ({role.code})
                </option>
              ))}
            </select>
            {(systemRoles.isError || organizationRoles.isError) && (
              <span className="text-destructive text-xs">
                Impossible de charger les rôles. Actualisez la page et réessayez.
              </span>
            )}
            {!systemRoles.isPending && !organizationRoles.isPending && roles.length === 0 && (
              <span className="text-destructive text-xs">
                Aucun rôle organisationnel disponible.
              </span>
            )}
          </label>
        )}
        <p className="text-muted-foreground text-xs">
          Le lien d’invitation sera affiché une seule fois après sa création. Il expire dans 7
          jours.
        </p>
        {error && (
          <p
            role="alert"
            className="border-destructive/30 text-destructive rounded-md border p-3 text-sm"
          >
            {error}
          </p>
        )}
        <button
          className="bg-primary text-primary-foreground rounded-md px-4 py-2.5 text-sm font-medium disabled:opacity-50"
          type="submit"
          disabled={
            createInvitation.isPending || (kind === 'staff' && (!roleId || roles.length === 0))
          }
        >
          {createInvitation.isPending ? 'Création…' : 'Créer l’invitation'}
        </button>
      </form>
      {created && (
        <section
          className="space-y-3 rounded-xl border border-emerald-600/30 bg-emerald-600/5 p-5"
          aria-live="polite"
        >
          <h2 className="font-semibold">Invitation créée</h2>
          <p className="text-sm">
            Copiez ce lien et transmettez-le au destinataire. Le jeton ne sera plus récupérable
            après avoir quitté cette page.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              className="text-primary min-w-0 flex-1 break-all text-sm underline"
              href={created.previewUrl}
            >
              {created.previewUrl}
            </a>
            <CopyButton value={created.previewUrl} variant="default" label="Copier le lien" />
          </div>
        </section>
      )}
    </div>
  );
}

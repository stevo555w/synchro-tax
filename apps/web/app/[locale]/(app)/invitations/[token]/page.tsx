/**
 * Rôle : Page d'acceptation d'une invitation (staff, client ou fournisseur).
 *
 * Flow :
 *   1. GET /v1/invitations/:token/preview (public) → kind + org info
 *   2. Affiche le contexte (« Vous êtes invité comme client de X »)
 *   3. Si non authentifié → CTA vers /login?next=/invitations/<token>
 *   4. Si authentifié → bouton « Accepter » → POST /v1/invitations/:token/accept
 *
 * Migration d'origine : 0024
 */

'use client';

import { use, useEffect, useState } from 'react';
import type {
  InvitationsPublicControllerAcceptResponse,
  InvitationsPublicControllerPreviewResponse,
} from '@workspace/contracts';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { organizationPath } from '@/lib/utils/organization-path';
import { http } from '@/lib/api/client';
import { getErrorMessage, toApiError } from '@/lib/api/errors';

/** Paramètres de la route d'acceptation d'invitation. */
interface Props {
  /** Locale et jeton reçus depuis le segment de route. */
  params: Promise<{ locale: string; token: string }>;
}

/**
 * Présente une invitation et permet à son destinataire de l'accepter.
 *
 * @param props Paramètres de route contenant la locale et le jeton d'invitation.
 * @returns Le statut, le contexte de l'invitation et son action d'acceptation.
 */
export default function InvitationAcceptPage({ params }: Props) {
  const { locale, token } = use(params);
  const router = useRouter();
  const [preview, setPreview] = useState<InvitationsPublicControllerPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const result = await http.get<InvitationsPublicControllerPreviewResponse>(
          `/v1/invitations/${encodeURIComponent(token)}/preview`,
        );
        setPreview(result);
      } catch (err) {
        setError(getErrorMessage(toApiError(err)));
      }
    })();
  }, [token]);

  async function accept() {
    setAccepting(true);
    setError(null);
    try {
      const body = await http.post<InvitationsPublicControllerAcceptResponse>(
        `/v1/invitations/${encodeURIComponent(token)}/accept`,
      );
      router.push(
        `/${locale}${organizationPath({
          id: body.organizationId,
          kind: body.kind,
          slug: body.organizationSlug,
        })}`,
      );
    } catch (err) {
      const apiError = toApiError(err);
      if (apiError.status === 401) {
        router.push(`/${locale}/login?next=${encodeURIComponent(`/invitations/${token}`)}`);
        return;
      }
      setError(getErrorMessage(apiError));
    } finally {
      setAccepting(false);
    }
  }

  if (!preview && !error) return <p className="p-10">Chargement…</p>;
  if (error) return <p className="text-error p-10">{error}</p>;
  if (!preview) return <p className="p-10">Invitation introuvable.</p>;

  return (
    <div className="container mx-auto max-w-md px-4 py-16 text-center">
      {preview.organizationLogoUrl && (
        <Image
          src={preview.organizationLogoUrl}
          alt=""
          width={64}
          height={64}
          sizes="64px"
          className="mx-auto mb-4 size-16 object-contain"
          unoptimized
        />
      )}
      <h1 className="text-2xl font-bold">{preview.organizationName}</h1>
      <p className="text-muted-foreground mt-2">
        {preview.kind === 'staff'
          ? `Vous êtes invité comme ${preview.roleCode ?? 'membre'}`
          : preview.kind === 'customer'
            ? 'Vous êtes invité comme client'
            : 'Vous êtes invité comme fournisseur'}
      </p>
      <button
        onClick={accept}
        disabled={accepting}
        className="bg-primary text-primary-foreground mt-8 rounded-md px-6 py-2 disabled:opacity-50"
      >
        {accepting ? 'Acceptation…' : 'Accepter l’invitation'}
      </button>
    </div>
  );
}

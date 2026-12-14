'use client';
/* eslint-disable @next/next/no-img-element -- partner assets are public Supabase Storage URLs. */

import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { uploadAsset } from '@/features/organizations/api';
import {
  appPartnersApi,
  type AppPartnerApplicationDetail,
  type UpdatePartnerApplicationInput,
} from './api';

export function PartnerApplicationEditor({ app }: { app: AppPartnerApplicationDetail }) {
  const client = useQueryClient();
  const [code, setCode] = useState(app.code);
  const [name, setName] = useState(app.name);
  const [summary, setSummary] = useState(app.summary);
  const [description, setDescription] = useState(app.description ?? '');
  const [homepageUrl, setHomepageUrl] = useState(app.homepage_url ?? '');
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState(app.privacy_policy_url ?? '');
  const [supportUrl, setSupportUrl] = useState(app.support_url ?? '');
  const [logoUrl, setLogoUrl] = useState(app.logo_url ?? '');
  const [coverUrl, setCoverUrl] = useState(app.cover_url ?? '');
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const draftsOnly = app.status === 'draft';
  const body: UpdatePartnerApplicationInput = {
    code: code.trim().toLowerCase(),
    name: name.trim(),
    summary: summary.trim(),
    description: description.trim(),
    homepageUrl: homepageUrl.trim(),
    privacyPolicyUrl: privacyPolicyUrl.trim(),
    supportUrl: supportUrl.trim(),
    logoUrl,
    coverUrl,
  };

  const save = useMutation({
    mutationFn: () => appPartnersApi.updateMyApp(app.id, body),
    onSuccess: async () => {
      setFeedback({ text: 'Les informations de la fiche ont été enregistrées.', error: false });
      await client.invalidateQueries({ queryKey: ['me', 'app-partner', 'apps'] });
    },
    onError: (error) => setFeedback({ text: errorMessage(error), error: true }),
  });
  const submit = useMutation({
    mutationFn: async () => {
      await appPartnersApi.updateMyApp(app.id, body);
      return appPartnersApi.submitMyAppForReview(app.id);
    },
    onSuccess: async () => {
      setFeedback({
        text: 'Fiche soumise à l’équipe GUC. La décision sera envoyée par email.',
        error: false,
      });
      await Promise.all([
        client.invalidateQueries({ queryKey: ['me', 'app-partner', 'apps'] }),
        client.invalidateQueries({ queryKey: ['me', 'app-partner', 'app', app.id] }),
      ]);
    },
    onError: (error) => setFeedback({ text: errorMessage(error), error: true }),
  });

  const handleImage = async (file: File, target: 'logo' | 'cover') => {
    setUploading(true);
    setFeedback(null);
    try {
      const previousUrl = target === 'logo' ? logoUrl : coverUrl;
      const image = await uploadAsset(file, {
        ...(assetIdFromUrl(previousUrl) ? { uploadId: assetIdFromUrl(previousUrl) } : {}),
        onProgress: () => {},
        signal: new AbortController().signal,
      });
      if (target === 'logo') setLogoUrl(image.url);
      else setCoverUrl(image.url);
    } catch (error) {
      setFeedback({ text: errorMessage(error), error: true });
    } finally {
      setUploading(false);
    }
  };

  const onSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    save.mutate();
  };

  return (
    <section className="bg-card mb-8 rounded-xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Fiche SaaS</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {draftsOnly
              ? 'Vous pouvez corriger les informations avant la revue.'
              : 'Les informations de la fiche sont verrouillées pendant ou après la revue.'}
          </p>
        </div>
        <span className="rounded-full border px-3 py-1 text-xs">{statusLabel(app.status)}</span>
      </div>
      <form className="mt-5 grid gap-4 md:grid-cols-2" onSubmit={onSave}>
        <Field label="Nom">
          <input
            className={inputClass}
            disabled={!draftsOnly}
            maxLength={120}
            minLength={2}
            onChange={(e) => setName(e.target.value)}
            required
            value={name}
          />
        </Field>
        <Field label="Code public">
          <input
            className={inputClass}
            disabled={!draftsOnly}
            maxLength={60}
            minLength={3}
            onChange={(e) => setCode(toCode(e.target.value))}
            pattern="[a-z0-9_-]{3,60}"
            required
            value={code}
          />
        </Field>
        <Field label="Résumé" wide>
          <textarea
            className={`${inputClass} min-h-20 py-2`}
            disabled={!draftsOnly}
            maxLength={300}
            minLength={10}
            onChange={(e) => setSummary(e.target.value)}
            required
            value={summary}
          />
        </Field>
        <Field label="Description" wide>
          <textarea
            className={`${inputClass} min-h-28 py-2`}
            disabled={!draftsOnly}
            maxLength={10000}
            onChange={(e) => setDescription(e.target.value)}
            value={description}
          />
        </Field>
        <Field label="Site de l’application (HTTPS)">
          <input
            className={inputClass}
            disabled={!draftsOnly}
            onChange={(e) => setHomepageUrl(e.target.value)}
            required
            type="url"
            value={homepageUrl}
          />
        </Field>
        <Field label="Politique de confidentialité (HTTPS)">
          <input
            className={inputClass}
            disabled={!draftsOnly}
            onChange={(e) => setPrivacyPolicyUrl(e.target.value)}
            required
            type="url"
            value={privacyPolicyUrl}
          />
        </Field>
        <Field label="Support (facultatif)">
          <input
            className={inputClass}
            disabled={!draftsOnly}
            onChange={(e) => setSupportUrl(e.target.value)}
            type="url"
            value={supportUrl}
          />
        </Field>
        {draftsOnly && (
          <div className="md:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <ImageField
                label="Logo facultatif"
                url={logoUrl}
                disabled={uploading}
                onFile={(file) => void handleImage(file, 'logo')}
              />
              <ImageField
                label="Couverture facultative"
                url={coverUrl}
                disabled={uploading}
                onFile={(file) => void handleImage(file, 'cover')}
              />
            </div>
          </div>
        )}
        {feedback && (
          <p
            className={`text-sm md:col-span-2 ${feedback.error ? 'text-destructive' : 'text-emerald-700'}`}
            role={feedback.error ? 'alert' : 'status'}
          >
            {feedback.text}
          </p>
        )}
        {draftsOnly && (
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <button
              className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-50"
              disabled={save.isPending || submit.isPending || uploading}
              type="submit"
            >
              {save.isPending ? 'Enregistrement…' : 'Enregistrer les modifications'}
            </button>
            <button
              className="bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
              disabled={save.isPending || submit.isPending || uploading}
              onClick={(event) => {
                if (event.currentTarget.form?.reportValidity()) submit.mutate();
              }}
              type="button"
            >
              {submit.isPending ? 'Soumission…' : 'Enregistrer et soumettre à la revue'}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`grid gap-1.5 text-sm ${wide ? 'md:col-span-2' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function ImageField({
  label,
  url,
  disabled,
  onFile,
}: {
  label: string;
  url: string;
  disabled: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label className="grid gap-2 rounded-lg border p-3 text-sm">
      <span>{label}</span>
      <input
        accept="image/png,image/jpeg,image/webp"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.currentTarget.value = '';
        }}
        type="file"
      />
      {url && (
        <img alt="Aperçu" className="h-28 w-full rounded-md border object-contain" src={url} />
      )}
    </label>
  );
}

function statusLabel(status: string): string {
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
function toCode(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
function assetIdFromUrl(value: string): string | undefined {
  return /\/guc-organization-assets\/users\/[0-9a-f-]{36}\/organization-assets\/([0-9a-f-]{36})(?:\?.*)?$/i.exec(
    value,
  )?.[1];
}
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}
const inputClass = 'h-10 rounded-md border bg-background px-3 text-sm';

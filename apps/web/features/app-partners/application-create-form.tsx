'use client';
/* eslint-disable @next/next/no-img-element -- partner assets are public Supabase Storage URLs. */

import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { uploadAsset } from '@/features/organizations/api';
import { appPartnersApi, type CreatePartnerApplicationInput } from './api';

const applicationsKey = ['me', 'app-partner', 'apps'] as const;

export function PartnerApplicationCreateForm() {
  const client = useQueryClient();
  const catalogs = useQuery({
    queryKey: ['me', 'app-partner', 'integrations'],
    queryFn: appPartnersApi.getMyIntegrations,
  });
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [homepageUrl, setHomepageUrl] = useState('');
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState('');
  const [supportUrl, setSupportUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [embeddedUrl, setEmbeddedUrl] = useState('');
  const [redirectUrls, setRedirectUrls] = useState('');
  const [requestedScopes, setRequestedScopes] = useState<string[]>([]);
  const [webhookTopics, setWebhookTopics] = useState<string[]>([]);
  const [uploading, setUploading] = useState<'logo' | 'cover' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: appPartnersApi.createMyApp,
    onSuccess: async () => {
      setFormError(null);
      setName('');
      setCode('');
      setSummary('');
      setDescription('');
      setHomepageUrl('');
      setPrivacyPolicyUrl('');
      setSupportUrl('');
      setLogoUrl('');
      setCoverUrl('');
      setVersion('1.0.0');
      setEmbeddedUrl('');
      setRedirectUrls('');
      setRequestedScopes([]);
      setWebhookTopics([]);
      await client.invalidateQueries({ queryKey: applicationsKey });
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  const uploadImage = async (file: File, target: 'logo' | 'cover') => {
    setFormError(null);
    setUploading(target);
    try {
      const previousUrl = target === 'logo' ? logoUrl : coverUrl;
      const uploaded = await uploadAsset(file, {
        ...(assetIdFromUrl(previousUrl) ? { uploadId: assetIdFromUrl(previousUrl) } : {}),
        onProgress: () => {},
        signal: new AbortController().signal,
      });
      if (target === 'logo') setLogoUrl(uploaded.url);
      else setCoverUrl(uploaded.url);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setUploading(null);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const body: CreatePartnerApplicationInput = {
      code: code.trim().toLowerCase(),
      name: name.trim(),
      summary: summary.trim(),
      description: description.trim() || undefined,
      logoUrl: logoUrl || undefined,
      coverUrl: coverUrl || undefined,
      homepageUrl: homepageUrl.trim(),
      privacyPolicyUrl: privacyPolicyUrl.trim() || undefined,
      supportUrl: supportUrl.trim() || undefined,
      version: version.trim(),
      requestedScopes,
      webhookTopics,
      redirectUrls: redirectUrls
        .split(/\r?\n/)
        .map((url) => url.trim())
        .filter(Boolean),
      embeddedUrl: embeddedUrl.trim() || undefined,
    };
    create.mutate(body);
  };

  const busy = create.isPending || uploading !== null;

  return (
    <section className="bg-card mb-8 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">Créer une fiche SaaS</h2>
      <p className="text-muted-foreground mt-1 max-w-3xl text-sm">
        Décrivez l’application et son intégration. Le logo et la couverture sont facultatifs : vous
        pourrez soumettre la fiche à la revue GUC, puis l’admin pourra la publier dans le catalogue
        public.
      </p>
      <form className="mt-5 grid gap-4 md:grid-cols-2" onSubmit={submit}>
        <Field label="Nom de l’application">
          <input
            className={inputClass}
            maxLength={120}
            minLength={2}
            onChange={(e) => {
              const next = e.target.value;
              setName(next);
              if (!code) setCode(toCode(next));
            }}
            required
            value={name}
          />
        </Field>
        <Field label="Code public">
          <input
            className={inputClass}
            maxLength={60}
            minLength={3}
            onChange={(e) => setCode(toCode(e.target.value))}
            pattern="[a-z0-9_-]{3,60}"
            required
            value={code}
          />
        </Field>
        <Field label="Résumé du catalogue" wide>
          <textarea
            className={`${inputClass} min-h-20 py-2`}
            maxLength={300}
            minLength={10}
            onChange={(e) => setSummary(e.target.value)}
            required
            value={summary}
          />
        </Field>
        <Field label="Description complète" wide>
          <textarea
            className={`${inputClass} min-h-28 py-2`}
            maxLength={10000}
            onChange={(e) => setDescription(e.target.value)}
            value={description}
          />
        </Field>
        <Field label="Site de l’application (HTTPS)">
          <input
            className={inputClass}
            onChange={(e) => setHomepageUrl(e.target.value)}
            required
            type="url"
            value={homepageUrl}
          />
        </Field>
        <Field label="Politique de confidentialité (HTTPS)">
          <input
            className={inputClass}
            onChange={(e) => setPrivacyPolicyUrl(e.target.value)}
            required
            type="url"
            value={privacyPolicyUrl}
          />
        </Field>
        <Field label="Page de support (facultatif)">
          <input
            className={inputClass}
            onChange={(e) => setSupportUrl(e.target.value)}
            type="url"
            value={supportUrl}
          />
        </Field>
        <Field label="Version initiale">
          <input
            className={inputClass}
            onChange={(e) => setVersion(e.target.value)}
            pattern="[0-9]+\.[0-9]+\.[0-9]+"
            required
            value={version}
          />
        </Field>
        <Field label="URL intégrée (facultative, HTTPS)">
          <input
            className={inputClass}
            onChange={(e) => setEmbeddedUrl(e.target.value)}
            type="url"
            value={embeddedUrl}
          />
        </Field>
        <Field label="URLs de redirection OAuth (une par ligne)" wide>
          <textarea
            className={`${inputClass} min-h-20 py-2`}
            onChange={(e) => setRedirectUrls(e.target.value)}
            placeholder="https://votre-saas.ca/oauth/callback"
            value={redirectUrls}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2 md:col-span-2">
          <ImageField
            label="Logo (PNG, JPEG ou WebP, max. 5 Mo)"
            value={logoUrl}
            pending={uploading === 'logo'}
            onFile={(file) => void uploadImage(file, 'logo')}
          />
          <ImageField
            label="Image de couverture (facultative)"
            value={coverUrl}
            pending={uploading === 'cover'}
            onFile={(file) => void uploadImage(file, 'cover')}
          />
        </div>

        <div className="grid gap-4 md:col-span-2 md:grid-cols-2">
          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Permissions API demandées</legend>
            {catalogs.isPending ? (
              <p className="text-muted-foreground text-xs">Chargement des permissions…</p>
            ) : catalogs.isError ? (
              <p className="text-destructive text-xs">
                Catalogue de permissions indisponible : {errorMessage(catalogs.error)}
              </p>
            ) : catalogs.data.scope_catalog.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                Aucune permission API n’est configurée.
              </p>
            ) : (
              <div className="mt-1 max-h-44 space-y-2 overflow-y-auto">
                {catalogs.data.scope_catalog.map((scope) => (
                  <label key={scope.code} className="flex items-start gap-2 text-xs">
                    <input
                      checked={requestedScopes.includes(scope.code)}
                      onChange={() => setRequestedScopes(toggle(requestedScopes, scope.code))}
                      type="checkbox"
                    />
                    <span>
                      <strong>{scope.code}</strong>
                      <span className="text-muted-foreground block">
                        {scope.description}
                        {scope.is_sensitive ? ' · sensible' : ''}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Événements webhook demandés</legend>
            {catalogs.isPending ? (
              <p className="text-muted-foreground text-xs">Chargement des événements…</p>
            ) : catalogs.isError ? (
              <p className="text-destructive text-xs">Catalogue des webhooks indisponible.</p>
            ) : catalogs.data.webhook_topic_catalog.length === 0 ? (
              <p className="text-muted-foreground text-xs">Aucun webhook n’est configuré.</p>
            ) : (
              <div className="mt-1 max-h-44 space-y-2 overflow-y-auto">
                {catalogs.data.webhook_topic_catalog.map((topic) => (
                  <label key={topic.code} className="flex items-start gap-2 text-xs">
                    <input
                      checked={webhookTopics.includes(topic.code)}
                      onChange={() => setWebhookTopics(toggle(webhookTopics, topic.code))}
                      type="checkbox"
                    />
                    <span>
                      <strong>{topic.code}</strong>
                      <span className="text-muted-foreground block">
                        {topic.description} · {topic.payload_version}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        </div>

        {formError && (
          <p className="text-destructive text-sm md:col-span-2" role="alert">
            {formError}
          </p>
        )}
        {create.isSuccess && (
          <p className="text-sm text-emerald-700 md:col-span-2" role="status">
            La fiche « {create.data.name} » a été créée en brouillon. Vous pouvez maintenant la
            soumettre à la revue.
          </p>
        )}
        <div className="md:col-span-2">
          <button
            className="bg-primary text-primary-foreground rounded-md px-4 py-2.5 text-sm font-medium disabled:opacity-50"
            disabled={busy}
            type="submit"
          >
            {busy ? 'Enregistrement…' : 'Créer le brouillon SaaS'}
          </button>
        </div>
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
  value,
  pending,
  onFile,
}: {
  label: string;
  value: string;
  pending: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label className="grid gap-2 rounded-lg border p-3 text-sm">
      <span>{label}</span>
      <input
        accept="image/png,image/jpeg,image/webp"
        disabled={pending}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.currentTarget.value = '';
        }}
        type="file"
      />
      {pending && <span className="text-muted-foreground text-xs">Téléversement de l’image…</span>}
      {value && (
        <img
          alt="Aperçu de l’image"
          className="h-28 w-full rounded-md border object-contain"
          src={value}
        />
      )}
    </label>
  );
}

const inputClass = 'h-10 rounded-md border bg-background px-3 text-sm';
function toggle(values: string[], value: string): string[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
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

/**
 * Rôle : éditeur complet des préférences publiques et visuelles d'une
 * organisation. Le formulaire s'appuie sur le GET et le PATCH canoniques
 * du module organizations ; aucun contrat HTTP n'est redéfini ici.
 */

'use client';

import { useRef, useState } from 'react';
import { useParams } from 'next/navigation';

import type {
  OrganizationResponse,
  ThemeRequest,
  UpdateOrganizationBrandingRequest,
} from '@workspace/contracts';

import type { UploadedFile } from '@/components/form/file-uploader';
import { FormAlert } from '@/components/form/form-alert';
import { ImageInput } from '@/components/form/image-input';
import { FormSubmitButton } from '@/components/form/form-submit-button';
import { uploadAsset } from '@/features/organizations/api';
import {
  useDeleteOrganizationAsset,
  useOrganization,
  useUpdateOrganizationCustomization,
} from '@/features/organizations/hooks';
import { toApiError } from '@/lib/api/errors';

type OrganizationImageField = 'logoUrl' | 'coverUrl' | 'loginBackgroundUrl';

const FONT_FAMILIES = ['inter', 'manrope', 'geist', 'system-ui'] as const;
const BORDER_RADII = ['none', 'sm', 'md', 'lg', 'full'] as const;
const DEFAULT_THEME: ThemeRequest = {
  primaryColor: '#2563eb',
  secondaryColor: '#1e40af',
  accentColor: '#10b981',
  fontFamily: 'manrope',
  borderRadius: 'md',
};

function toCustomization(organization: OrganizationResponse): UpdateOrganizationBrandingRequest {
  return {
    slug: organization.slug,
    logoUrl: organization.logoUrl,
    coverUrl: organization.coverUrl,
    websiteUrl: organization.websiteUrl,
    contactEmail: organization.contactEmail,
    contactPhone: organization.contactPhone,
    shortDescription: organization.shortDescription,
    longDescription: organization.longDescription,
    loginHeroText: organization.loginHeroText,
    loginBackgroundUrl: organization.loginBackgroundUrl,
    theme: organization.theme,
  };
}

export default function OrganizationCustomizationPage() {
  const { organizationId } = useParams<{ organizationId: string }>();
  const organizationQuery = useOrganization(organizationId);
  const [form, setForm] = useState<UpdateOrganizationBrandingRequest | null>(null);
  const [uploadedImages, setUploadedImages] = useState<
    Partial<Record<OrganizationImageField, UploadedFile>>
  >({});
  const [uploadingImages, setUploadingImages] = useState<Record<OrganizationImageField, boolean>>({
    logoUrl: false,
    coverUrl: false,
    loginBackgroundUrl: false,
  });
  const imageDraftBeforeUpload = useRef<Partial<Record<OrganizationImageField, string | null>>>({});

  const deleteAsset = useDeleteOrganizationAsset();
  const save = useUpdateOrganizationCustomization({
    onSuccess: (organization) => {
      setForm(toCustomization(organization));
      setUploadedImages({});
    },
  });

  if (organizationQuery.isPending) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-10" role="status">
        Chargement des préférences…
      </div>
    );
  }

  if (organizationQuery.error || !organizationQuery.data) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-10">
        <FormAlert
          alert={
            organizationQuery.error
              ? toApiError(organizationQuery.error)
              : 'Organisation introuvable.'
          }
        />
      </div>
    );
  }
  const organization = organizationQuery.data;
  const currentForm = form ?? toCustomization(organization);

  const theme = currentForm.theme ?? {};
  const inputClass = 'mt-1 w-full rounded-md border p-2';
  const textFields = [
    ['slug', 'Slug public', 'text'],
    ['websiteUrl', 'Site web', 'url'],
    ['contactEmail', 'E-mail public', 'email'],
    ['contactPhone', 'Téléphone public (E.164)', 'tel'],
  ] as const;

  const imageFields: ReadonlyArray<{
    field: OrganizationImageField;
    label: string;
    aspect: 'square' | 'wide';
    variant?: 'avatar';
    objectFit?: 'cover' | 'contain';
  }> = [
    {
      field: 'logoUrl',
      label: 'Logo',
      aspect: 'square',
      variant: 'avatar',
      objectFit: 'contain',
    },
    { field: 'coverUrl', label: 'Image de couverture', aspect: 'wide' },
    { field: 'loginBackgroundUrl', label: 'Fond de la page de connexion', aspect: 'wide' },
  ];

  function setTextField(field: (typeof textFields)[number][0], value: string) {
    setForm((current) =>
      current
        ? { ...current, [field]: value === '' ? null : value }
        : { ...toCustomization(organization), [field]: value === '' ? null : value },
    );
  }

  function setImageField(field: OrganizationImageField, file: UploadedFile | null) {
    setUploadedImages((current) => ({ ...current, [field]: file ?? undefined }));
    setForm((current) => ({
      ...(current ?? toCustomization(organization)),
      [field]: file?.url ?? imageDraftBeforeUpload.current[field] ?? null,
    }));
  }

  function removeImagePreview(field: OrganizationImageField) {
    setForm((current) => ({
      ...(current ?? toCustomization(organization)),
      [field]: null,
    }));
  }

  function setThemeField<K extends keyof ThemeRequest>(key: K, value: ThemeRequest[K]) {
    setForm((current) =>
      current
        ? { ...current, theme: { ...(current.theme ?? {}), [key]: value } }
        : { ...currentForm, theme: { ...(currentForm.theme ?? {}), [key]: value } },
    );
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Object.values(uploadingImages).some(Boolean)) return;
    save.mutate({ id: organizationId, body: currentForm });
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-2 text-2xl font-bold">Personnalisation de l’organisation</h1>
      <p className="text-muted-foreground mb-6 text-sm">
        Les champs vides effacent leur valeur actuelle. Les images téléversées depuis le parcours de
        création sont hébergées sur Supabase Storage.
      </p>

      <form onSubmit={submit} className="space-y-5">
        {textFields.map(([field, label, type]) => (
          <label key={field} className="block">
            <span className="text-sm font-medium">{label}</span>
            <input
              type={type}
              value={currentForm[field] ?? ''}
              onChange={(event) => setTextField(field, event.target.value)}
              className={inputClass}
              placeholder={field.endsWith('Url') ? 'https://' : undefined}
            />
          </label>
        ))}

        <fieldset className="space-y-5" disabled={save.isPending}>
          <legend className="mb-3 text-sm font-medium">Images de l’organisation</legend>
          {imageFields.map(({ field, label, aspect, variant, objectFit }) => (
            <label key={field} className="block space-y-2">
              <span className="text-sm font-medium">{label}</span>
              <ImageInput
                id={`organization-${field}`}
                value={uploadedImages[field] ?? null}
                previewUrl={currentForm[field] ?? null}
                onChange={(file) => setImageField(field, file)}
                onRemovePreview={() => removeImagePreview(field)}
                upload={uploadAsset}
                onDelete={(file) => deleteAsset.mutateAsync(file.id)}
                onUploadStateChange={(isUploading) => {
                  if (isUploading) {
                    imageDraftBeforeUpload.current[field] = uploadedImages[field]
                      ? null
                      : (currentForm[field] ?? null);
                  }
                  setUploadingImages((current) => ({ ...current, [field]: isUploading }));
                }}
                labels={{
                  upload: 'Téléverser une image',
                  remove: 'Retirer l’image',
                  retry: 'Réessayer',
                  cancel: 'Annuler le téléversement',
                }}
                ariaLabel={label}
                variant={variant}
                aspect={aspect}
                objectFit={objectFit}
                accept="image/jpeg,image/png,image/webp"
                maxSizeMb={5}
                disabled={save.isPending}
              />
              <span className="text-muted-foreground block text-xs">
                PNG, JPEG ou WebP, 5 Mo maximum. URL hébergée sur Supabase Storage.
              </span>
            </label>
          ))}
        </fieldset>

        <label className="block">
          <span className="text-sm font-medium">Accroche marketplace</span>
          <input
            type="text"
            maxLength={200}
            value={currentForm.shortDescription ?? ''}
            onChange={(event) =>
              setForm({ ...currentForm, shortDescription: event.target.value || null })
            }
            className={inputClass}
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium">Description complète</span>
          <textarea
            maxLength={20_000}
            rows={6}
            value={currentForm.longDescription ?? ''}
            onChange={(event) =>
              setForm({ ...currentForm, longDescription: event.target.value || null })
            }
            className={inputClass}
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium">Texte d’accueil des pages de connexion</span>
          <input
            type="text"
            maxLength={300}
            value={currentForm.loginHeroText ?? ''}
            onChange={(event) =>
              setForm({ ...currentForm, loginHeroText: event.target.value || null })
            }
            className={inputClass}
          />
        </label>

        <fieldset className="space-y-4 rounded-md border p-4">
          <legend className="px-2 text-sm font-medium">Thème de l’organisation</legend>
          {(
            [
              ['primaryColor', 'Couleur principale'],
              ['secondaryColor', 'Couleur secondaire'],
              ['accentColor', 'Couleur d’accent'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-4">
              <span className="text-sm">{label}</span>
              <input
                type="color"
                value={theme[key] ?? DEFAULT_THEME[key]!}
                onChange={(event) => setThemeField(key, event.target.value)}
                aria-label={label}
                className="h-10 w-20"
              />
            </label>
          ))}

          <label className="block">
            <span className="text-sm font-medium">Police</span>
            <select
              value={theme.fontFamily ?? DEFAULT_THEME.fontFamily}
              onChange={(event) => {
                const value = FONT_FAMILIES.find((fontFamily) => fontFamily === event.target.value);
                if (value) setThemeField('fontFamily', value);
              }}
              className={inputClass}
            >
              {FONT_FAMILIES.map((fontFamily) => (
                <option key={fontFamily} value={fontFamily}>
                  {fontFamily}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Arrondi des éléments</span>
            <select
              value={theme.borderRadius ?? DEFAULT_THEME.borderRadius}
              onChange={(event) => {
                const value = BORDER_RADII.find(
                  (borderRadius) => borderRadius === event.target.value,
                );
                if (value) setThemeField('borderRadius', value);
              }}
              className={inputClass}
            >
              {BORDER_RADII.map((borderRadius) => (
                <option key={borderRadius} value={borderRadius}>
                  {borderRadius}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() =>
              setForm((current) => ({
                ...(current ?? toCustomization(organization)),
                theme: null,
              }))
            }
            className="text-sm underline"
          >
            Réinitialiser le thème
          </button>
        </fieldset>

        <div
          className="rounded-md border p-4"
          style={{
            borderColor: theme.primaryColor ?? DEFAULT_THEME.primaryColor,
            borderRadius: theme.borderRadius === 'full' ? 9999 : undefined,
          }}
        >
          <p
            className="font-semibold"
            style={{ color: theme.primaryColor ?? DEFAULT_THEME.primaryColor }}
          >
            Aperçu : {organizationQuery.data.tradeName || organizationQuery.data.legalName}
          </p>
          <p style={{ color: theme.secondaryColor ?? DEFAULT_THEME.secondaryColor }}>
            Vos préférences seront appliquées aux espaces publics compatibles.
          </p>
        </div>

        <FormAlert alert={save.error ? toApiError(save.error) : null} />
        <FormSubmitButton
          type="submit"
          isPending={save.isPending}
          disabled={Object.values(uploadingImages).some(Boolean)}
          pendingLabel="Enregistrement…"
          className="h-auto rounded-md px-4 py-2 text-sm"
        >
          Enregistrer les préférences
        </FormSubmitButton>
      </form>
    </div>
  );
}

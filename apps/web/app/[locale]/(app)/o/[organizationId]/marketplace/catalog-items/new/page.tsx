'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import type { CreateCatalogItemRequest } from '@workspace/contracts';
import { useCategories, useCreateCatalogItem } from '@/features/marketplace/hooks';

export default function Page() {
  const { locale, organizationId } = useParams<{ locale: string; organizationId: string }>();
  const router = useRouter();
  const categories = useCategories({ limit: 100 });
  const create = useCreateCatalogItem();
  const [error, setError] = useState<string | null>(null);
  const base = `/${locale}/o/${organizationId}/marketplace/catalog-items`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const body: CreateCatalogItemRequest = {
      kind: String(form.get('kind')) as CreateCatalogItemRequest['kind'],
      name: String(form.get('name')).trim(),
      unitPrice: String(form.get('unitPrice')).trim(),
      currency: String(form.get('currency')).trim().toUpperCase(),
      isFeatured: false,
      isActive: true,
    };
    const sku = String(form.get('sku') || '').trim();
    const unit = String(form.get('unit') || '').trim();
    const description = String(form.get('description') || '').trim();
    const categoryId = String(form.get('categoryId') || '').trim();
    if (sku) body.sku = sku;
    if (unit) body.unit = unit;
    if (description) body.description = description;
    if (categoryId) body.categoryId = categoryId;
    try {
      const item = await create.mutateAsync(body);
      router.push(`${base}/${item.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Création impossible.');
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6">
      <Link className="text-sm underline" href={base}>
        ← Catalogue
      </Link>
      <header>
        <h1 className="text-2xl font-semibold">Nouvel article</h1>
        <p className="text-muted-foreground mt-2">
          Les champs obligatoires suivent le contrat de création du catalogue.
        </p>
      </header>
      <form className="space-y-4 rounded-md border p-5" onSubmit={submit}>
        <label className="block text-sm">
          Nom *
          <input
            required
            minLength={1}
            maxLength={200}
            name="name"
            className="bg-background mt-1 w-full rounded-md border px-3 py-2"
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            Nature *
            <select name="kind" className="bg-background mt-1 w-full rounded-md border px-3 py-2">
              <option value="product">Produit</option>
              <option value="service">Service</option>
            </select>
          </label>
          <label className="block text-sm">
            Référence SKU
            <input
              name="sku"
              maxLength={40}
              className="bg-background mt-1 w-full rounded-md border px-3 py-2"
            />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            Prix unitaire *
            <input
              required
              name="unitPrice"
              inputMode="decimal"
              pattern="[0-9]+(\\.[0-9]{1,4})?"
              className="bg-background mt-1 w-full rounded-md border px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Devise ISO *
            <input
              required
              name="currency"
              defaultValue="XAF"
              minLength={3}
              maxLength={3}
              pattern="[A-Za-z]{3}"
              className="bg-background mt-1 w-full rounded-md border px-3 py-2"
            />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            Unité
            <input
              name="unit"
              maxLength={50}
              placeholder="pièce, heure…"
              className="bg-background mt-1 w-full rounded-md border px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Catégorie
            <select
              name="categoryId"
              className="bg-background mt-1 w-full rounded-md border px-3 py-2"
            >
              <option value="">Sans catégorie</option>
              {categories.data?.items.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm">
          Description
          <textarea
            name="description"
            maxLength={5000}
            rows={4}
            className="bg-background mt-1 w-full rounded-md border px-3 py-2"
          />
        </label>
        {(error || categories.isError) && (
          <p role="alert" className="text-destructive text-sm">
            {error || categories.error?.message}
          </p>
        )}
        <button
          type="submit"
          disabled={create.isPending || categories.isPending}
          className="bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {create.isPending ? 'Création…' : 'Créer l’article'}
        </button>
      </form>
    </main>
  );
}

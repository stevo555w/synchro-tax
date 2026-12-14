'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCatalogItem } from '@/features/marketplace/hooks';

export default function Page() {
  const { id, locale, organizationId } = useParams<{
    id: string;
    locale: string;
    organizationId: string;
  }>();
  const item = useCatalogItem(id);
  const base = `/${locale}/o/${organizationId}/marketplace/catalog-items`;
  if (item.isPending) return <main className="p-6">Chargement de l’article…</main>;
  if (item.isError)
    return (
      <main className="space-y-4 p-6">
        <p role="alert">
          {item.error instanceof Error ? item.error.message : 'Une erreur est survenue.'}
        </p>
        <Link href={base}>Retour au catalogue</Link>
      </main>
    );
  if (!item.data) return <main className="p-6">Article introuvable.</main>;
  const value = item.data;
  return (
    <main className="space-y-6 p-6">
      <Link className="text-sm underline" href={base}>
        ← Catalogue
      </Link>
      <header>
        <h1 className="text-2xl font-semibold">{value.name}</h1>
        <p className="text-muted-foreground mt-2">
          {value.kind === 'product' ? 'Produit' : 'Service'} ·{' '}
          {value.isActive ? 'Actif' : 'Inactif'}
        </p>
      </header>
      <dl className="grid gap-4 rounded-md border p-4 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground text-sm">Prix unitaire</dt>
          <dd>
            {value.unitPrice} {value.currency}
            {value.unit ? ` / ${value.unit}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Référence (SKU)</dt>
          <dd>{value.sku || '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Catégorie</dt>
          <dd>{value.categoryId || '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Type de produit</dt>
          <dd>{value.productTypeCode || '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Stock</dt>
          <dd>{typeof value.stockQuantity === 'number' ? value.stockQuantity : 'Non suivi'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">TVA par défaut</dt>
          <dd>{value.defaultTaxRatePercent ? `${value.defaultTaxRatePercent} %` : '—'}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground text-sm">Description</dt>
          <dd className="whitespace-pre-wrap">{value.description || '—'}</dd>
        </div>
      </dl>
    </main>
  );
}

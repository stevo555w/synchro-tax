'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCatalogItems } from '@/features/marketplace/hooks';
import { hasPermission } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

export function OrganizationCatalog() {
  const params = useParams<{ locale: string; organizationId: string }>();
  const { session } = useAuth();
  const canWrite = hasPermission(
    new Set(session?.organizationPermissions[params.organizationId] ?? []),
    PERMISSION.MARKETPLACE_WRITE,
  );
  const [search, setSearch] = useState('');
  const query = useCatalogItems({
    limit: 100,
    ...(search.trim() ? { search: search.trim() } : {}),
  });
  const base = `/${params.locale}/o/${params.organizationId}/marketplace/catalog-items`;

  return (
    <main className="space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Catalogue</h1>
          <p className="text-muted-foreground mt-2">Articles de cette organisation.</p>
        </div>
        {canWrite && (
          <Link className="rounded-md border px-4 py-2 text-sm font-medium" href={`${base}/new`}>
            Nouvel article
          </Link>
        )}
      </header>
      <label className="block max-w-md text-sm">
        Rechercher
        <input
          className="bg-background mt-1 w-full rounded-md border px-3 py-2"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Nom ou référence"
        />
      </label>
      {query.isPending ? (
        <p>Chargement du catalogue…</p>
      ) : query.isError ? (
        <p role="alert">{query.error.message}</p>
      ) : query.data?.items.length ? (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-3">Article</th>
                <th className="p-3">Type</th>
                <th className="p-3">Prix</th>
                <th className="p-3">État</th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((item) => (
                <tr key={item.id} className="border-b last:border-0">
                  <td className="p-3">
                    <Link
                      className="font-medium underline-offset-4 hover:underline"
                      href={`${base}/${item.id}`}
                    >
                      {item.name}
                    </Link>
                    <div className="text-muted-foreground">{item.sku || item.slug || item.id}</div>
                  </td>
                  <td className="p-3">{item.kind === 'product' ? 'Produit' : 'Service'}</td>
                  <td className="p-3">
                    {item.unitPrice} {item.currency}
                  </td>
                  <td className="p-3">{item.isActive ? 'Actif' : 'Inactif'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted-foreground rounded-md border p-4">
          Aucun article dans le catalogue.
        </p>
      )}
      {query.data?.nextCursor && (
        <p className="text-muted-foreground text-sm">
          D’autres résultats existent. La pagination suivante sera chargée dans une prochaine étape.
        </p>
      )}
    </main>
  );
}

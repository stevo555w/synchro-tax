'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import {
  useAvailableCategories,
  useCategories,
  useSelectGlobalCategory,
  useUnselectGlobalCategory,
} from '@/features/marketplace/hooks';
import { hasPermission } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

export function OrganizationCategories() {
  const params = useParams<{ locale: string; organizationId: string }>();
  const { session } = useAuth();
  const canWrite = hasPermission(
    new Set(session?.organizationPermissions[params.organizationId] ?? []),
    PERMISSION.MARKETPLACE_WRITE,
  );
  const { data, isPending, isError, error } = useCategories({ limit: 100 });
  const available = useAvailableCategories({ limit: 100 });
  const select = useSelectGlobalCategory();
  const unselect = useUnselectGlobalCategory();
  const [actionError, setActionError] = useState<string | null>(null);
  const base = `/${params.locale}/o/${params.organizationId}/marketplace/categories`;

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Opération impossible.');
    }
  }

  return (
    <main className="space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Catégories</h1>
        <p className="text-muted-foreground mt-2">
          Catégories sélectionnées pour cette organisation.
        </p>
      </header>
      {actionError && (
        <p role="alert" className="text-destructive text-sm">
          {actionError}
        </p>
      )}
      {isPending ? (
        <p>Chargement des catégories…</p>
      ) : isError ? (
        <p role="alert">{error.message}</p>
      ) : data?.items.length ? (
        <ul className="divide-y rounded-md border">
          {data.items.map((category) => (
            <li key={category.id} className="flex items-center justify-between gap-4 p-4">
              <div>
                <Link
                  className="font-medium underline-offset-4 hover:underline"
                  href={`${base}/${category.id}`}
                >
                  {category.name}
                </Link>
                <p className="text-muted-foreground text-sm">
                  {category.code}
                  {category.description ? ` · ${category.description}` : ''}
                </p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  className="text-destructive text-sm underline"
                  disabled={unselect.isPending}
                  onClick={() => void run(() => unselect.mutateAsync(category.id))}
                >
                  Retirer
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground rounded-md border p-4">
          Aucune catégorie sélectionnée.
        </p>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Catégories disponibles</h2>
        {available.isPending ? (
          <p>Chargement…</p>
        ) : available.isError ? (
          <p role="alert">{available.error.message}</p>
        ) : available.data?.items.length ? (
          <ul className="divide-y rounded-md border">
            {available.data.items.map((category) => (
              <li key={category.id} className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="font-medium">{category.name}</p>
                  <p className="text-muted-foreground text-sm">{category.code}</p>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    className="text-sm underline"
                    disabled={select.isPending}
                    onClick={() => void run(() => select.mutateAsync(category.id))}
                  >
                    Ajouter
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground rounded-md border p-4">
            Aucune catégorie globale disponible.
          </p>
        )}
      </section>
    </main>
  );
}

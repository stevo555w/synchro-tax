import { Link } from '@/i18n/navigation';
import { redirect } from 'next/navigation';
import { serverHttp } from '@/lib/api/server';
import type { DeclarationCase } from '@/features/declarations/types';

export default async function NewDeclarationCasePage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;

  async function createDraft(formData: FormData) {
    'use server';
    const input = {
      reference: String(formData.get('reference') ?? '')
        .trim()
        .toUpperCase(),
      obligation_id: String(formData.get('obligation_id') ?? '').trim(),
      calculation_id: String(formData.get('calculation_id') ?? '').trim() || null,
      fiscal_year_id: String(formData.get('fiscal_year_id') ?? '').trim() || null,
      is_sandbox: formData.get('is_sandbox') === 'on',
    };
    const created = await serverHttp.post<DeclarationCase>(
      `/v1/organizations/${organizationId}/declaration-cases`,
      input,
    );
    redirect(`/${locale}/o/${organizationId}/declarations/declaration-cases/${created.id}`);
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-8">
      <header>
        <Link
          className="text-sm underline"
          href={`/o/${organizationId}/declarations/declaration-cases`}
        >
          ← Retour aux déclarations
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">Nouveau brouillon</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Les champs de calcul peuvent être associés après création si le calcul fiscal est encore
          en cours.
        </p>
      </header>
      <form action={createDraft} className="space-y-5 rounded-lg border p-5">
        <Field label="Référence" name="reference" placeholder="TVA-2026-0001" required />
        <Field
          label="Identifiant de l’obligation"
          name="obligation_id"
          placeholder="UUID de l’obligation fiscale"
          required
        />
        <Field
          label="Identifiant du calcul (facultatif)"
          name="calculation_id"
          placeholder="UUID du calcul fiscal"
        />
        <Field
          label="Identifiant de l’exercice fiscal (facultatif)"
          name="fiscal_year_id"
          placeholder="UUID de l’exercice"
        />
        <label className="flex items-center gap-2 text-sm">
          <input className="size-4" name="is_sandbox" type="checkbox" /> Dossier de sandbox
        </label>
        <button className="bg-primary text-primary-foreground rounded-md px-4 py-2" type="submit">
          Créer le brouillon
        </button>
      </form>
    </main>
  );
}

function Field({
  label,
  name,
  placeholder,
  required = false,
}: {
  label: string;
  name: string;
  placeholder: string;
  required?: boolean;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <input
        className="bg-background w-full rounded-md border px-3 py-2"
        name={name}
        placeholder={placeholder}
        required={required}
      />
    </label>
  );
}

'use server';

import { redirect } from 'next/navigation';
import { serverHttp } from '@/lib/api/server';
import type { DeclarationCase } from '@/features/declarations/types';

async function post(
  locale: string,
  organizationId: string,
  id: string,
  action: string,
  body?: unknown,
) {
  await serverHttp.post<DeclarationCase>(
    `/v1/organizations/${organizationId}/declaration-cases/${id}/${action}`,
    body,
  );
  redirect(`/${locale}/o/${organizationId}/declarations/declaration-cases/${id}`);
}

export async function prepareDeclaration(
  locale: string,
  organizationId: string,
  id: string,
  formData: FormData,
) {
  await post(locale, organizationId, id, 'prepare', {
    calculation_id: String(formData.get('calculation_id') ?? ''),
  });
}

export async function updateDeclarationDraft(
  locale: string,
  organizationId: string,
  id: string,
  formData: FormData,
) {
  await serverHttp.patch<DeclarationCase>(
    `/v1/organizations/${organizationId}/declaration-cases/${id}`,
    {
      reference: String(formData.get('reference') ?? '')
        .trim()
        .toUpperCase(),
      calculation_id: String(formData.get('calculation_id') ?? '').trim() || null,
      fiscal_year_id: String(formData.get('fiscal_year_id') ?? '').trim() || null,
      is_sandbox: formData.get('is_sandbox') === 'on',
    },
  );
  redirect(`/${locale}/o/${organizationId}/declarations/declaration-cases/${id}`);
}

export async function requestDeclarationReview(
  locale: string,
  organizationId: string,
  id: string,
  formData: FormData,
) {
  await post(locale, organizationId, id, 'request-review', {
    note: String(formData.get('note') ?? '') || undefined,
  });
}

export async function approveDeclaration(
  locale: string,
  organizationId: string,
  id: string,
  formData: FormData,
) {
  await post(locale, organizationId, id, 'approve', {
    note: String(formData.get('note') ?? '') || undefined,
  });
}

export async function startDeclarationSubmission(
  locale: string,
  organizationId: string,
  id: string,
) {
  await post(locale, organizationId, id, 'submit');
}

export async function recordDeclarationSubmission(
  locale: string,
  organizationId: string,
  id: string,
  formData: FormData,
) {
  await post(locale, organizationId, id, 'record-submission', {
    external_reference: String(formData.get('external_reference') ?? '') || undefined,
  });
}

export async function confirmDeclaration(
  locale: string,
  organizationId: string,
  id: string,
  formData: FormData,
) {
  await post(locale, organizationId, id, 'confirm', {
    external_reference: String(formData.get('external_reference') ?? ''),
  });
}

export async function rejectDeclaration(
  locale: string,
  organizationId: string,
  id: string,
  formData: FormData,
) {
  await post(locale, organizationId, id, 'reject', {
    reason: String(formData.get('reason') ?? ''),
  });
}

export async function resolveDeclarationFlag(
  locale: string,
  organizationId: string,
  caseId: string,
  flagId: string,
  formData: FormData,
) {
  await serverHttp.post(
    `/v1/organizations/${organizationId}/declaration-review-flags/${flagId}/resolve`,
    {
      note: String(formData.get('note') ?? '').trim(),
    },
  );
  redirect(`/${locale}/o/${organizationId}/declarations/declaration-cases/${caseId}`);
}

export async function createDeclarationAmendment(
  locale: string,
  organizationId: string,
  sourceId: string,
  formData: FormData,
) {
  const amendment = await serverHttp.post<DeclarationCase>(
    `/v1/organizations/${organizationId}/declaration-cases/${sourceId}/amend`,
    {
      reference: String(formData.get('reference') ?? '')
        .trim()
        .toUpperCase(),
      amendment_reason: String(formData.get('amendment_reason') ?? '').trim(),
    },
  );
  redirect(`/${locale}/o/${organizationId}/declarations/declaration-cases/${amendment.id}`);
}

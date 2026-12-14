import { serverHttp } from '@/lib/api/server';
import type {
  CursorPage,
  DeclarationCase,
  DeclarationEvent,
  DeclarationReviewFlag,
} from '../types';

const organizationPath = (organizationId: string) => `/v1/organizations/${organizationId}`;

export function listDeclarationCases(
  organizationId: string,
  query: { limit?: number; cursor?: string; status?: string } = {},
) {
  return serverHttp.get<CursorPage<DeclarationCase>>(
    `${organizationPath(organizationId)}/declaration-cases`,
    { query },
  );
}

export function getDeclarationCase(organizationId: string, id: string) {
  return serverHttp.get<DeclarationCase>(
    `${organizationPath(organizationId)}/declaration-cases/${id}`,
  );
}

export function listDeclarationEvents(organizationId: string, caseId: string) {
  return serverHttp.get<DeclarationEvent[]>(
    `${organizationPath(organizationId)}/declaration-events`,
    { query: { caseId } },
  );
}

export function getDeclarationEvent(organizationId: string, id: string) {
  return serverHttp.get<DeclarationEvent>(
    `${organizationPath(organizationId)}/declaration-events/${id}`,
  );
}

export function listOrganizationDeclarationEvents(organizationId: string, limit = 100) {
  return serverHttp.get<DeclarationEvent[]>(
    `${organizationPath(organizationId)}/declaration-events`,
    { query: { limit } },
  );
}

export function listDeclarationReviewFlags(organizationId: string, caseId: string) {
  return serverHttp.get<DeclarationReviewFlag[]>(
    `${organizationPath(organizationId)}/declaration-review-flags`,
    { query: { caseId, openOnly: true } },
  );
}

export function listOrganizationDeclarationReviewFlags(organizationId: string, openOnly = false) {
  return serverHttp.get<DeclarationReviewFlag[]>(
    `${organizationPath(organizationId)}/declaration-review-flags`,
    { query: { openOnly, limit: 100 } },
  );
}

export function getDeclarationReviewFlag(organizationId: string, id: string) {
  return serverHttp.get<DeclarationReviewFlag>(
    `${organizationPath(organizationId)}/declaration-review-flags/${id}`,
  );
}

export function createDeclarationDraft(
  organizationId: string,
  input: {
    reference: string;
    obligation_id: string;
    calculation_id?: string | null;
    fiscal_year_id?: string | null;
    is_sandbox?: boolean;
  },
) {
  return serverHttp.post<DeclarationCase>(
    `${organizationPath(organizationId)}/declaration-cases`,
    input,
  );
}

import type {
  AccountingEntriesControllerFindByIdResponse,
  AccountingEntriesControllerListQuery,
  AccountingEntriesControllerListResponse,
} from '@workspace/contracts';
import { http } from '@/lib/api/client';

export const accountingEntriesApi = {
  list: (query: AccountingEntriesControllerListQuery = {}) =>
    http.get<AccountingEntriesControllerListResponse>('/v1/accounting/entries', { query }),
  get: (id: string) =>
    http.get<AccountingEntriesControllerFindByIdResponse>(`/v1/accounting/entries/${id}`),
};

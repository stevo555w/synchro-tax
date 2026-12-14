import { http, httpFetchRaw } from '@/lib/api/client';

export type DocumentRecord = {
  id: string;
  name: string;
  kind: string;
  mimeType: string;
  size: number;
  scanStatus: 'pending' | 'clean' | 'infected' | 'failed';
  createdAt: string;
  url: string;
};

export type UploadDocumentResponse = Pick<
  DocumentRecord,
  'id' | 'name' | 'size' | 'mimeType' | 'scanStatus' | 'url'
>;

export const documentsApi = {
  list: (organizationId: string, limit = '100') =>
    http.get<DocumentRecord[]>(`/v1/organizations/${organizationId}/documents`, {
      query: { limit },
    }),
  get: (organizationId: string, id: string) =>
    http.get<DocumentRecord>(`/v1/organizations/${organizationId}/documents/${id}`),
  upload: (organizationId: string, file: File, kind: string) => {
    const body = new FormData();
    body.append('file', file);
    body.append('kind', kind);
    return http.post<UploadDocumentResponse>(
      `/v1/organizations/${organizationId}/documents`,
      body,
      // A 10 MiB multipart upload can take longer than the client's 15 s
      // default on a slow connection. Keep the request alive while Multer
      // receives the file instead of aborting it mid-stream.
      { timeoutMs: 120_000 },
    );
  },
  download: async (organizationId: string, id: string) => {
    const response = await httpFetchRaw(
      `/v1/organizations/${organizationId}/documents/${id}/download`,
    );
    return response.blob();
  },
};

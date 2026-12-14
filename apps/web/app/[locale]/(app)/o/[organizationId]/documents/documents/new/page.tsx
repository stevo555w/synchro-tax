import { UploadDocumentForm } from '@/features/documents/upload-document-form';

export default async function NewDocumentPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <UploadDocumentForm organizationId={organizationId} />;
}

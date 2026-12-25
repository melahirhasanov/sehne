import { SigningEditor } from '@/components/admin/signing-editor';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('signing');
export default async function Page({ params }: PageProps<'/admin/tedbirler/[id]/imza'>) {
  const { id } = await params;
  return <SigningEditor key={id} id={id} />;
}

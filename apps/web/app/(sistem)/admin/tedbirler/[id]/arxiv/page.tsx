import { ArchiveEditor } from '@/components/admin/archive-editor';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('archive');
export default async function Page({ params }: PageProps<'/admin/tedbirler/[id]/arxiv'>) {
  const { id } = await params;
  return <ArchiveEditor key={id} id={id} />;
}

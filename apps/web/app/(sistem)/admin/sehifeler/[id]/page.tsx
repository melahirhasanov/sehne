import { PageEditor } from '@/components/admin/site';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('pageEditor');
export default async function Page({ params }: PageProps<'/admin/sehifeler/[id]'>) {
  const { id } = await params;
  return <PageEditor key={id} id={id} />;
}

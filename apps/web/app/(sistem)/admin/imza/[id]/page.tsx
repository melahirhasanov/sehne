import { Queue } from '@/components/admin/queue';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('queue');
export default async function Page({ params }: PageProps<'/admin/imza/[id]'>) {
  const { id } = await params;
  return <Queue key={id} id={id} />;
}

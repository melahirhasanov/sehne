import { RequestDetail } from '@/components/admin/requests';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('request');
export default async function Page({ params }: PageProps<'/admin/sorgular/[id]'>) {
  const { id } = await params;
  return <RequestDetail key={id} id={id} />;
}

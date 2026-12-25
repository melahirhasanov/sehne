import { Scanner } from '@/components/admin/checkin';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('scanner');
export default async function Page({ params }: PageProps<'/admin/giris/[id]'>) {
  const { id } = await params;
  return <Scanner key={id} id={id} />;
}

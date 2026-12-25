import { GuestEditor } from '@/components/admin/guests';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('guest');
export default async function Page({ params }: PageProps<'/admin/qonaqlar/[id]'>) {
  const { id } = await params;
  return <GuestEditor key={id} id={id} />;
}

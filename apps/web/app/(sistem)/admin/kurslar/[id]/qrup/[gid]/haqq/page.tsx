import { GroupFeePage } from '@/components/admin/finance';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('groupFee');
export default async function Page({ params }: PageProps<'/admin/kurslar/[id]/qrup/[gid]/haqq'>) {
  const { id, gid } = await params;
  return <GroupFeePage key={gid} courseId={id} id={gid} />;
}

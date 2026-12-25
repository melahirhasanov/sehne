import { GroupPage } from '@/components/admin/courses';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('group');
export default async function Page({ params }: PageProps<'/admin/kurslar/[id]/qrup/[gid]'>) {
  const { id, gid } = await params;
  return <GroupPage key={gid} courseId={id} id={gid} />;
}

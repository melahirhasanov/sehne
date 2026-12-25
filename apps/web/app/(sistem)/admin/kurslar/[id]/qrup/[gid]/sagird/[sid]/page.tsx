import { AdminReport } from '@/components/admin/courses';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('grades');
export default async function Page({ params }: PageProps<'/admin/kurslar/[id]/qrup/[gid]/sagird/[sid]'>) {
  const { id, gid, sid } = await params;
  return <AdminReport key={sid} courseId={id} id={gid} studentId={sid} />;
}

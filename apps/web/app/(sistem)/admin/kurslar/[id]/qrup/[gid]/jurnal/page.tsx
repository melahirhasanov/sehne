import { AdminJournal } from '@/components/admin/courses';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('journal');
export default async function Page({ params }: PageProps<'/admin/kurslar/[id]/qrup/[gid]/jurnal'>) {
  const { id, gid } = await params;
  return <AdminJournal key={gid} courseId={id} id={gid} />;
}

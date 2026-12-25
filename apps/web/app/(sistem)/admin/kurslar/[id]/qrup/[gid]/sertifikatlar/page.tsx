import { GroupCertificatesPage } from '@/components/admin/course-site';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('groupCertificates');
export default async function Page({ params }: PageProps<'/admin/kurslar/[id]/qrup/[gid]/sertifikatlar'>) {
  const { id, gid } = await params;
  return <GroupCertificatesPage key={gid} courseId={id} id={gid} />;
}

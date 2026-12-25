import { ChildReport } from '@/components/courses/student';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('grades');
export default async function Page({ params }: PageProps<'/valideyn/ovlad/[id]/qrup/[gid]'>) {
  const { id, gid } = await params;
  return <ChildReport key={gid} id={id} groupId={gid} />;
}

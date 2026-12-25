import { SubmissionPage } from '@/components/courses/works';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('work');
export default async function Page({ params }: PageProps<'/muellim/tapsiriq/[id]/sagird/[sid]'>) {
  const { id, sid } = await params;
  return <SubmissionPage key={sid} id={id} studentId={sid} />;
}

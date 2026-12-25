import { StudentReport } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('grades');
export default async function Page({ params }: PageProps<'/muellim/qrup/[id]/sagird/[sid]'>) {
  const { sid } = await params;
  return <StudentReport key={sid} studentId={sid} />;
}

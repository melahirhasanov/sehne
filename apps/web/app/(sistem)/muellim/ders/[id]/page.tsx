import { LessonPage } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('lesson');
export default async function Page({ params }: PageProps<'/muellim/ders/[id]'>) {
  const { id } = await params;
  return <LessonPage key={id} id={id} />;
}

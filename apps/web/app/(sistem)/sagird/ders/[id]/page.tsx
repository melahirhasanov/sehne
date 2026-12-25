import { StudentLessonPage } from '@/components/courses/lesson';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('lesson');
export default async function Page({ params }: PageProps<'/sagird/ders/[id]'>) {
  const { id } = await params;
  return <StudentLessonPage key={id} id={id} />;
}

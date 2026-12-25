import { TeacherLessons } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('lessons');
export default function Page() {
  return <TeacherLessons />;
}

import { TeacherHome } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('teacher');
export default function Page() {
  return <TeacherHome />;
}

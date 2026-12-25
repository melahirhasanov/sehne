import { TeacherStudents } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('students');
export default function Page() {
  return <TeacherStudents />;
}

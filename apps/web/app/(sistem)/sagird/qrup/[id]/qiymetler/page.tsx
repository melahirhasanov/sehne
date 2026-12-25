import { StudentGrades } from '@/components/courses/student';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('grades');
export default function Page() {
  return <StudentGrades />;
}

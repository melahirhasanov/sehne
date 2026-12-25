import { StudentLessons } from '@/components/courses/group';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('lessons');
export default function Page() {
  return <StudentLessons />;
}

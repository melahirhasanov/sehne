import { Courses } from '@/components/admin/courses';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('courses');
export default function Page() {
  return <Courses />;
}

import { StudentWorks } from '@/components/courses/student';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('works');
export default function Page() {
  return <StudentWorks />;
}

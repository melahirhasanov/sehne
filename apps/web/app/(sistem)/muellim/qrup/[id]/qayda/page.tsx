import { TeacherPolicy } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('policy');
export default function Page() {
  return <TeacherPolicy />;
}

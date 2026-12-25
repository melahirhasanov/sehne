import { TeacherWorks } from '@/components/courses/works';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('works');
export default function Page() {
  return <TeacherWorks />;
}

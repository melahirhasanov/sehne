import { TeacherJournal } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('journal');
export default function Page() {
  return <TeacherJournal />;
}

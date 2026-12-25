import { StudentAttemptPage } from '@/components/quiz/student-quiz';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('attempt');
export default async function Page({ params }: PageProps<'/sagird/cehd/[id]'>) {
  const { id } = await params;
  return <StudentAttemptPage key={id} id={id} />;
}

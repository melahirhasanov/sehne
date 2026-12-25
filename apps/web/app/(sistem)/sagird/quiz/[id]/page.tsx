import { StudentQuizPage } from '@/components/quiz/student-quiz';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('quiz');
export default async function Page({ params }: PageProps<'/sagird/quiz/[id]'>) {
  const { id } = await params;
  return <StudentQuizPage key={id} id={id} />;
}

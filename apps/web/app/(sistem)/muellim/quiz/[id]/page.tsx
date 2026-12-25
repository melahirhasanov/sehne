import { QuizPage } from '@/components/quiz/teacher-quiz';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('quiz');
export default async function Page({ params }: PageProps<'/muellim/quiz/[id]'>) {
  const { id } = await params;
  return <QuizPage key={id} id={id} />;
}

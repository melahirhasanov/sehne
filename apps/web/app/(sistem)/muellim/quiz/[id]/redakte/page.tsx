import { EditQuiz } from '@/components/quiz/quiz-form';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('quiz');
export default async function Page({ params }: PageProps<'/muellim/quiz/[id]/redakte'>) {
  const { id } = await params;
  return <EditQuiz key={id} id={id} />;
}

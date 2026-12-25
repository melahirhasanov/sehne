import { notFound } from 'next/navigation';
import { NewQuiz } from '@/components/quiz/quiz-form';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('quiz');
export default async function Page({ searchParams }: PageProps<'/muellim/quiz/yeni'>) {
  const { qrup } = await searchParams;
  if (typeof qrup !== 'string') notFound();
  return <NewQuiz groupId={qrup} />;
}

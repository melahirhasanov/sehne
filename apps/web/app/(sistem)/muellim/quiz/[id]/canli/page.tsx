import { LiveBoard } from '@/components/quiz/live';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('liveQuiz');
export default async function Page({ params }: PageProps<'/muellim/quiz/[id]/canli'>) {
  const { id } = await params;
  return <LiveBoard key={id} id={id} />;
}

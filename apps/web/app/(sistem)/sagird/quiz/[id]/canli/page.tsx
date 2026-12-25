import { LivePlay } from '@/components/quiz/live';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('liveQuiz');
export default async function Page({ params }: PageProps<'/sagird/quiz/[id]/canli'>) {
  const { id } = await params;
  return <LivePlay key={id} id={id} />;
}

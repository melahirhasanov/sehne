import { AttemptPage } from '@/components/quiz/teacher-quiz';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('attempt');
export default async function Page({ params }: PageProps<'/muellim/cehd/[id]'>) {
  const { id } = await params;
  return <AttemptPage key={id} id={id} />;
}

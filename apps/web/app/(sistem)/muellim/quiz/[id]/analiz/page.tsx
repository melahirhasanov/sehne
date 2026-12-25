import { AnalysisPage } from '@/components/quiz/teacher-quiz';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('quizAnalysis');
export default async function Page({ params }: PageProps<'/muellim/quiz/[id]/analiz'>) {
  const { id } = await params;
  return <AnalysisPage key={id} id={id} />;
}

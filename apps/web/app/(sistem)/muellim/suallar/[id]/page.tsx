import { BankQuestion } from '@/components/quiz/bank';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('question');
export default async function Page({ params }: PageProps<'/muellim/suallar/[id]'>) {
  const { id } = await params;
  return <BankQuestion key={id} id={id} />;
}

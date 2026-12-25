import { BankQuestion } from '@/components/quiz/bank';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('question');
export default function Page() {
  return <BankQuestion id={null} />;
}

import { BankList } from '@/components/quiz/bank';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('bank');
export default function Page() {
  return <BankList />;
}

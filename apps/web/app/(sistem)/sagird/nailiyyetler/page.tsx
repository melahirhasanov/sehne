import { ProgressPage } from '@/components/cabinet/progress';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('progress');
export default function Page() {
  return <ProgressPage />;
}

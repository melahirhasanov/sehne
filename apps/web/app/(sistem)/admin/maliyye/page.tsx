import { Finance } from '@/components/admin/finance';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('finance');
export default function Page() {
  return <Finance />;
}

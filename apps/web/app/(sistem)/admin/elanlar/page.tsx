import { Broadcasts } from '@/components/admin/broadcasts';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('broadcasts');
export default function Page() {
  return <Broadcasts />;
}

import { Promos } from '@/components/admin/promos';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('promos');
export default function Page() {
  return <Promos />;
}

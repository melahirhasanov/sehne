import { Types } from '@/components/admin/venues';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('types');
export default function Page() {
  return <Types />;
}

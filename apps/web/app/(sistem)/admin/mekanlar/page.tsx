import { Venues } from '@/components/admin/venues';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('venues');
export default function Page() {
  return <Venues />;
}

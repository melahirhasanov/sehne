import { Requests } from '@/components/admin/requests';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('requests');
export default function Page() {
  return <Requests />;
}

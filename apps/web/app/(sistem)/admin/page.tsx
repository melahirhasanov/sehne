import { AdminOverview } from '@/components/admin/overview';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('admin');
export default function Page() {
  return <AdminOverview />;
}

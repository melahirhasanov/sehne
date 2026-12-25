import { ReportsPage } from '@/components/admin/reports';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('reports');
export default function Page() {
  return <ReportsPage />;
}

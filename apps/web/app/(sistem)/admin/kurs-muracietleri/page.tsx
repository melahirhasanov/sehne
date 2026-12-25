import { Applications } from '@/components/admin/applications';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('applications');
export default function Page() {
  return <Applications />;
}

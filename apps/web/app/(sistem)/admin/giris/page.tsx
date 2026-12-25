import { CheckinList } from '@/components/admin/checkin';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('checkin');
export default function Page() {
  return <CheckinList />;
}

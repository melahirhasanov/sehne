import { Meetings } from '@/components/admin/meetings';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('meetings');
export default function Page() {
  return <Meetings />;
}

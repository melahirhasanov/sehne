import { Notices } from '@/components/cabinet/notices';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('notices');
export default function Page() {
  return <Notices />;
}

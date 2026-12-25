import { HomeEditor } from '@/components/admin/site';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('homeEditor');
export default function Page() {
  return <HomeEditor />;
}

import { Pages } from '@/components/admin/site';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('pages');
export default function Page() {
  return <Pages />;
}

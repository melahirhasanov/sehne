import { Trash } from '@/components/admin/trash';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('trash');
export default function Page() {
  return <Trash />;
}

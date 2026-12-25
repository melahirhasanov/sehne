import { WishesAdmin } from '@/components/admin/wishes';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('wishes');
export default function Page() {
  return <WishesAdmin />;
}

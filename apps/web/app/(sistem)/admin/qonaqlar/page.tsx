import { Guests } from '@/components/admin/guests';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('guests');
export default function Page() {
  return <Guests />;
}

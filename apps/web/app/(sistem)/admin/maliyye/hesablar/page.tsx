import { InvoicesAdmin } from '@/components/admin/finance';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('invoicesAdmin');
export default function Page() {
  return <InvoicesAdmin />;
}

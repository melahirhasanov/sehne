import { Invoices } from '@/components/cabinet/invoices';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('invoices');
export default function Page() {
  return <Invoices />;
}
